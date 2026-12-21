const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { randomBytes } = require('node:crypto');
const app = require('../src/server');
const db = require('../src/config/database');

let server;
let baseUrl;
const createdUserIds = [];
const createdRideIds = [];
let createdPromoCode;

async function api(path, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const resp = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await resp.json().catch(() => ({}));
  return { status: resp.status, data };
}

test.before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}/api`;
      resolve();
    });
  });
});

test.after(async () => {
  if (createdPromoCode) await db.execute('DELETE FROM promo_codes WHERE code = ?', [createdPromoCode]);
  if (createdRideIds.length) {
    const rph = createdRideIds.map(() => '?').join(',');
    await db.execute(`DELETE FROM transactions WHERE ride_id IN (${rph})`, createdRideIds);
    await db.execute(`DELETE FROM bookings WHERE ride_id IN (${rph})`, createdRideIds);
    await db.execute(`DELETE FROM ride_stops WHERE ride_id IN (${rph})`, createdRideIds);
    await db.execute(`DELETE FROM rides WHERE id IN (${rph})`, createdRideIds);
  }
  if (createdUserIds.length) {
    const uph = createdUserIds.map(() => '?').join(',');
    await db.execute(`DELETE FROM payout_requests WHERE driver_id IN (${uph})`, createdUserIds);
    await db.execute(`DELETE FROM transactions WHERE user_id IN (${uph})`, createdUserIds);
    await db.execute(`DELETE FROM notifications WHERE user_id IN (${uph})`, createdUserIds);
    await db.execute(`DELETE FROM vehicles WHERE user_id IN (${uph})`, createdUserIds);
    await db.execute(`DELETE FROM driver_profiles WHERE user_id IN (${uph})`, createdUserIds);
    await db.execute(`DELETE FROM users WHERE id IN (${uph})`, createdUserIds);
  }
  await new Promise((resolve) => server.close(resolve));
  await db.end();
});

test('Checkout quote, promo code, wallet escrow hold, 4-digit PIN release, ride completion, payout, and receipt', async () => {
  const ts = Date.now();
  const promoCode = `M6_${randomBytes(8).toString('hex').toUpperCase()}`;
  await db.execute(
    'INSERT INTO promo_codes (code, discount_type, discount_value, max_discount, min_order, usage_limit, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [promoCode, 'percent', 10, 100, 0, 500, true]
  );
  createdPromoCode = promoCode;
  const dReg = await api('/auth/register', { method: 'POST', body: { name: 'M6 Driver', email: `m6d_${ts}@ex.com`, password: 'StrongPassword123!', role: 'driver' } });
  const pReg = await api('/auth/register', { method: 'POST', body: { name: 'M6 Pax', email: `m6p_${ts}@ex.com`, password: 'StrongPassword123!', role: 'passenger' } });
  createdUserIds.push(dReg.data.user.id, pReg.data.user.id);

  await api('/drivers/profile', {
    method: 'POST',
    token: dReg.data.token,
    body: { phone: '+919800000006', licenseNumber: 'MH12M6', vehicleMake: 'Toyota', vehicleModel: 'Hyryder', vehiclePlate: 'MH12M60001' },
  });
  await db.execute("UPDATE driver_profiles SET verification_status='verified' WHERE user_id=?", [dReg.data.user.id]);

  const preview = await api('/rides/route-preview', { method: 'POST', body: { origin: 'Pune', destination: 'Mumbai' } });
  const rec = preview.data.alternatives[0].pricing.recommendedPrice;
  const pub = await api('/rides', {
    method: 'POST',
    token: dReg.data.token,
    body: { origin: 'Pune', destination: 'Mumbai', departureAt: new Date(Date.now() + 48 * 3600 * 1000).toISOString(), seatsTotal: 3, pricePerSeat: rec },
  });
  const rideId = pub.data.id;
  createdRideIds.push(rideId);

  // Quote with the test's own promo code
  const quoteRes = await api('/payments/quote', {
    method: 'POST',
    token: pReg.data.token,
    body: { rideId, seats: 1, paymentMethod: 'wallet', promoCode },
  });
  assert.equal(quoteRes.status, 200);
  assert.equal(quoteRes.data.quote.promoValid, true);
  assert.ok(quoteRes.data.quote.serviceFee >= 15);
  assert.ok(quoteRes.data.quote.discountAmount > 0);

  // Top up wallet & book
  const topup = await api('/payments/wallet/topup', {
    method: 'POST',
    token: pReg.data.token,
    body: { amount: 2000 },
  });
  assert.equal(topup.status, 200);
  assert.equal(topup.data.walletBalance, 2000);

  const book = await api('/bookings', {
    method: 'POST',
    token: pReg.data.token,
    body: { rideId, seats: 1, paymentMethod: 'wallet', promoCode },
  });
  assert.equal(book.status, 201);
  assert.equal(book.data.paymentStatus, 'escrow_held');
  assert.ok(book.data.rideStartPin);

  // Driver checks pending escrow
  const dWalletBefore = await api('/payments/wallet', { token: dReg.data.token });
  assert.equal(dWalletBefore.data.pendingEscrow, rec);
  assert.equal(dWalletBefore.data.walletBalance, 0);

  // Wrong PIN rejected
  const badPin = await api(`/bookings/${book.data.bookingId}/verify-pin`, {
    method: 'POST',
    token: dReg.data.token,
    body: { pin: '0000' === book.data.rideStartPin ? '9999' : '0000' },
  });
  assert.equal(badPin.status, 401);

  // Correct PIN verifies & releases escrow to driver wallet
  const goodPin = await api(`/bookings/${book.data.bookingId}/verify-pin`, {
    method: 'POST',
    token: dReg.data.token,
    body: { pin: book.data.rideStartPin },
  });
  assert.equal(goodPin.status, 200);
  assert.equal(goodPin.data.escrowReleased, rec);

  // Complete ride
  const complete = await api(`/rides/${rideId}/complete`, { method: 'POST', token: dReg.data.token });
  assert.equal(complete.status, 200);
  assert.equal(complete.data.completedBookings, 1);

  // Driver payout withdrawal
  const payout = await api('/payments/payouts', {
    method: 'POST',
    token: dReg.data.token,
    body: { amount: rec, payoutMethod: 'upi', accountHint: 'driver@upi' },
  });
  assert.equal(payout.status, 201);
  assert.equal(payout.data.walletBalance, 0);

  // Receipt
  const receipt = await api(`/payments/receipts/${book.data.bookingId}`, { token: pReg.data.token });
  assert.equal(receipt.status, 200);
  assert.equal(receipt.data.receipt.promoCode, promoCode);
  assert.equal(receipt.data.receipt.bookingStatus, 'completed');
  assert.equal(receipt.data.receipt.paymentStatus, 'released');
});
