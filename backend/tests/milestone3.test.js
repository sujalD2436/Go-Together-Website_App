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
  if (createdUserIds.length) {
    const uph = createdUserIds.map(() => '?').join(',');
    await db.execute(`DELETE FROM notifications WHERE user_id IN (${uph})`, createdUserIds);
    await db.execute(`DELETE FROM ride_alerts WHERE user_id IN (${uph})`, createdUserIds);
  }
  if (createdRideIds.length) {
    const rph = createdRideIds.map(() => '?').join(',');
    await db.execute(`DELETE FROM ride_stops WHERE ride_id IN (${rph})`, createdRideIds);
    await db.execute(`DELETE FROM rides WHERE id IN (${rph})`, createdRideIds);
  }
  if (createdUserIds.length) {
    const uph = createdUserIds.map(() => '?').join(',');
    await db.execute(`DELETE FROM vehicles WHERE user_id IN (${uph})`, createdUserIds);
    await db.execute(`DELETE FROM driver_profiles WHERE user_id IN (${uph})`, createdUserIds);
    await db.execute(`DELETE FROM users WHERE id IN (${uph})`, createdUserIds);
  }
  await new Promise((resolve) => server.close(resolve));
  await db.end();
});

test('Stopover sub-route search matching, sorting, filters, and Ride Alerts notifications', async () => {
  const dReg = await api('/auth/register', {
    method: 'POST',
    body: { name: 'M3 Driver', email: `m3drv_${Date.now()}@example.com`, password: 'StrongPassword123!', role: 'driver' },
  });
  const pReg = await api('/auth/register', {
    method: 'POST',
    body: { name: 'M3 Passenger', email: `m3pax_${Date.now()}@example.com`, password: 'StrongPassword123!', role: 'passenger' },
  });
  createdUserIds.push(dReg.data.user.id, pReg.data.user.id);

  await api('/drivers/profile', {
    method: 'POST',
    token: dReg.data.token,
    body: { phone: '+919800000003', licenseNumber: 'MH12M3', vehicleMake: 'Kia', vehicleModel: 'Seltos', vehiclePlate: 'MH12M30001' },
  });
  await db.execute("UPDATE driver_profiles SET verification_status='verified' WHERE user_id=?", [dReg.data.user.id]);
  await db.execute("UPDATE users SET gov_id_status='verified', pref_pets='yes' WHERE id=?", [dReg.data.user.id]);

  // Passenger sets Ride Alert for Lonavala -> Mumbai BEFORE driver publishes
  const alertRes = await api('/alerts', {
    method: 'POST',
    token: pReg.data.token,
    body: { origin: 'Lonavala', destination: 'Mumbai', seats: 1, maxPrice: 600 },
  });
  assert.equal(alertRes.status, 201);

  const preview = await api('/rides/route-preview', {
    method: 'POST',
    body: { origin: 'Pune', stopovers: ['Lonavala'], destination: 'Mumbai' },
  });
  const rec = preview.data.alternatives[0].pricing.recommendedPrice;
  const dep = new Date(Date.now() + 72 * 3600 * 1000).toISOString();

  const pub = await api('/rides', {
    method: 'POST',
    token: dReg.data.token,
    body: {
      origin: 'Pune',
      stopovers: ['Lonavala'],
      destination: 'Mumbai',
      departureAt: dep,
      seatsTotal: 3,
      pricePerSeat: rec,
      max2InBack: true,
      bookingMode: 'instant',
      ladiesOnly: false,
    },
  });
  assert.equal(pub.status, 201);
  createdRideIds.push(pub.data.id);

  // Small delay for async alert notification hook
  await new Promise((r) => setTimeout(r, 250));

  // Verify passenger received ride alert notification
  const notifs = await api('/notifications', { token: pReg.data.token });
  assert.equal(notifs.status, 200);
  assert.ok(notifs.data.notifications.some((n) => n.type === 'ride_alert_match' && n.link_id === pub.data.id));

  // Search sub-route Lonavala -> Mumbai with filters
  const searchSub = await api(
    `/rides/search?origin=Lonavala&destination=Mumbai&seats=1&verifiedOnly=true&instantOnly=true&max2InBack=true&petsAllowed=true&sortBy=lowest_price`
  );
  assert.equal(searchSub.status, 200);
  const found = searchSub.data.rides.find((r) => r.id === pub.data.id);
  assert.ok(found, 'Sub-route Lonavala -> Mumbai should match Pune -> Lonavala -> Mumbai ride');
  assert.equal(found.is_stopover_match, true);
  assert.equal(found.pickup_stop_order, 1);
  assert.equal(found.dropoff_stop_order, 2);
  assert.ok(found.price_per_seat < rec, 'Sub-route price should be proportionally lower than full route price');

  // Filter out with ladiesOnly=true
  const searchLadies = await api(`/rides/search?origin=Lonavala&destination=Mumbai&ladiesOnly=true`);
  assert.equal(searchLadies.data.rides.some((r) => r.id === pub.data.id), false);
});
