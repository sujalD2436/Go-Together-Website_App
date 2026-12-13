const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../src/server');
const db = require('../src/config/database');

let server;
let baseUrl;
const createdUserIds = [];
const createdRideIds = [];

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
  if (createdRideIds.length) {
    const rph = createdRideIds.map(() => '?').join(',');
    await db.execute(`DELETE FROM transactions WHERE ride_id IN (${rph})`, createdRideIds);
    await db.execute(`DELETE FROM bookings WHERE ride_id IN (${rph})`, createdRideIds);
    await db.execute(`DELETE FROM ride_stops WHERE ride_id IN (${rph})`, createdRideIds);
    await db.execute(`DELETE FROM rides WHERE id IN (${rph})`, createdRideIds);
  }
  if (createdUserIds.length) {
    const uph = createdUserIds.map(() => '?').join(',');
    await db.execute(`DELETE FROM notifications WHERE user_id IN (${uph})`, createdUserIds);
    await db.execute(`DELETE FROM vehicles WHERE user_id IN (${uph})`, createdUserIds);
    await db.execute(`DELETE FROM driver_profiles WHERE user_id IN (${uph})`, createdUserIds);
    await db.execute(`DELETE FROM users WHERE id IN (${uph})`, createdUserIds);
  }
  await new Promise((resolve) => server.close(resolve));
  await db.end();
});

test('Segment-aware seat locking, atomic concurrency, manual approval, and time-tiered cancellation', async () => {
  const ts = Date.now();
  const dReg = await api('/auth/register', { method: 'POST', body: { name: 'M4 Driver', email: `m4d_${ts}@ex.com`, password: 'StrongPassword123!', role: 'driver' } });
  const p1Reg = await api('/auth/register', { method: 'POST', body: { name: 'M4 Pax 1', email: `m4p1_${ts}@ex.com`, password: 'StrongPassword123!', role: 'passenger' } });
  const p2Reg = await api('/auth/register', { method: 'POST', body: { name: 'M4 Pax 2', email: `m4p2_${ts}@ex.com`, password: 'StrongPassword123!', role: 'passenger' } });
  const p3Reg = await api('/auth/register', { method: 'POST', body: { name: 'M4 Pax 3', email: `m4p3_${ts}@ex.com`, password: 'StrongPassword123!', role: 'passenger' } });

  createdUserIds.push(dReg.data.user.id, p1Reg.data.user.id, p2Reg.data.user.id, p3Reg.data.user.id);

  await api('/drivers/profile', {
    method: 'POST',
    token: dReg.data.token,
    body: { phone: '+919800000004', licenseNumber: 'MH12M4', vehicleMake: 'VW', vehicleModel: 'Virtus', vehiclePlate: 'MH12M40001' },
  });
  await db.execute("UPDATE driver_profiles SET verification_status='verified' WHERE user_id=?", [dReg.data.user.id]);

  const preview = await api('/rides/route-preview', { method: 'POST', body: { origin: 'Pune', stopovers: ['Lonavala'], destination: 'Mumbai' } });
  const recPrice = preview.data.alternatives[0].pricing.recommendedPrice;
  const dep = new Date(Date.now() + 72 * 3600 * 1000).toISOString();

  // Ride 1: Instant booking, 2 seats total, Pune(0) -> Lonavala(1) -> Mumbai(2)
  const pub = await api('/rides', {
    method: 'POST',
    token: dReg.data.token,
    body: { origin: 'Pune', stopovers: ['Lonavala'], destination: 'Mumbai', departureAt: dep, seatsTotal: 2, pricePerSeat: recPrice, bookingMode: 'instant' },
  });
  assert.equal(pub.status, 201);
  const rideId = pub.data.id;
  createdRideIds.push(rideId);

  // Book 1 seat Pune -> Lonavala (0 -> 1)
  const b1 = await api('/bookings', {
    method: 'POST',
    token: p1Reg.data.token,
    body: { rideId, seats: 1, pickupStopOrder: 0, dropoffStopOrder: 1, paymentMethod: 'card' },
  });
  assert.equal(b1.status, 201);
  assert.equal(b1.data.status, 'confirmed');
  assert.ok(b1.data.rideStartPin && b1.data.rideStartPin.length === 4);

  // Check segment availability: Lonavala -> Mumbai (1 -> 2) should still have 2 seats!
  const detBC = await api(`/rides/${rideId}?pickupOrder=1&dropoffOrder=2`);
  assert.equal(detBC.data.ride.segment_seats_available, 2);
  const detAB = await api(`/rides/${rideId}?pickupOrder=0&dropoffOrder=1`);
  assert.equal(detAB.data.ride.segment_seats_available, 1);

  // Book 1 seat Pune -> Mumbai (0 -> 2)
  const b2 = await api('/bookings', {
    method: 'POST',
    token: p2Reg.data.token,
    body: { rideId, seats: 1, pickupStopOrder: 0, dropoffStopOrder: 2, paymentMethod: 'upi' },
  });
  assert.equal(b2.status, 201);

  // Now Pune -> Lonavala has 0 seats left; trying to book 0->1 must return 409
  const bFailAB = await api('/bookings', {
    method: 'POST',
    token: p3Reg.data.token,
    body: { rideId, seats: 1, pickupStopOrder: 0, dropoffStopOrder: 1, paymentMethod: 'card' },
  });
  assert.equal(bFailAB.status, 409);

  // Concurrent race for the last 1 seat on Lonavala -> Mumbai (1 -> 2)
  const [race1, race2] = await Promise.all([
    api('/bookings', { method: 'POST', token: p1Reg.data.token, body: { rideId, seats: 1, pickupStopOrder: 1, dropoffStopOrder: 2, paymentMethod: 'cash' } }),
    api('/bookings', { method: 'POST', token: p3Reg.data.token, body: { rideId, seats: 1, pickupStopOrder: 1, dropoffStopOrder: 2, paymentMethod: 'cash' } }),
  ]);
  const statuses = [race1.status, race2.status].sort();
  assert.deepEqual(statuses, [201, 409], 'Atomic transaction must let exactly one booking claim the last seat');

  // >24h passenger cancellation on b1 -> 100% refund
  const cancelB1 = await api(`/bookings/${b1.data.bookingId}/cancel`, {
    method: 'POST',
    token: p1Reg.data.token,
    body: { reason: 'Change of plans' },
  });
  assert.equal(cancelB1.status, 200);
  assert.equal(cancelB1.data.refundAmount, b1.data.totalPrice);

  // Ride 2: Manual approval + <24h cancellation + Driver cancel reliability penalty
  const soonDep = new Date(Date.now() + 8 * 3600 * 1000).toISOString();
  const pub2 = await api('/rides', {
    method: 'POST',
    token: dReg.data.token,
    body: { origin: 'Pune', destination: 'Mumbai', departureAt: soonDep, seatsTotal: 2, pricePerSeat: recPrice, bookingMode: 'manual' },
  });
  assert.equal(pub2.status, 201);
  createdRideIds.push(pub2.data.id);

  const reqBook = await api('/bookings', {
    method: 'POST',
    token: p2Reg.data.token,
    body: { rideId: pub2.data.id, seats: 1, paymentMethod: 'card' },
  });
  assert.equal(reqBook.status, 201);
  assert.equal(reqBook.data.status, 'pending_approval');

  const approve = await api(`/bookings/${reqBook.data.bookingId}/respond`, {
    method: 'POST',
    token: dReg.data.token,
    body: { action: 'accept' },
  });
  assert.equal(approve.status, 200);
  assert.equal(approve.data.status, 'confirmed');
  assert.ok(approve.data.pin);

  // Passenger cancels <24h -> 50% seat refund
  const cancelSoon = await api(`/bookings/${reqBook.data.bookingId}/cancel`, {
    method: 'POST',
    token: p2Reg.data.token,
    body: {},
  });
  assert.equal(cancelSoon.status, 200);
  assert.equal(cancelSoon.data.refundAmount, Math.round(reqBook.data.subtotal * 0.5));

  // Driver cancels ride with active booking -> reliability penalty
  const reqBook2 = await api('/bookings', {
    method: 'POST',
    token: p3Reg.data.token,
    body: { rideId: pub2.data.id, seats: 1, paymentMethod: 'card' },
  });
  await api(`/bookings/${reqBook2.data.bookingId}/respond`, { method: 'POST', token: dReg.data.token, body: { action: 'accept' } });
  const drvCancel = await api(`/rides/${pub2.data.id}/cancel`, {
    method: 'POST',
    token: dReg.data.token,
    body: { reason: 'Vehicle breakdown' },
  });
  assert.equal(drvCancel.status, 200);
  assert.equal(drvCancel.data.affectedBookings, 1);

  const [[drvUser]] = await db.execute('SELECT driver_cancellation_count, reliability_score FROM users WHERE id = ?', [dReg.data.user.id]);
  assert.equal(drvUser.driver_cancellation_count, 1);
  assert.ok(Number(drvUser.reliability_score) < 100);
});
