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
    const ph = createdRideIds.map(() => '?').join(',');
    await db.execute(`DELETE FROM ride_stops WHERE ride_id IN (${ph})`, createdRideIds);
    await db.execute(`DELETE FROM rides WHERE id IN (${ph})`, createdRideIds);
  }
  if (createdUserIds.length) {
    const ph = createdUserIds.map(() => '?').join(',');
    await db.execute(`DELETE FROM vehicles WHERE user_id IN (${ph})`, createdUserIds);
    await db.execute(`DELETE FROM driver_profiles WHERE user_id IN (${ph})`, createdUserIds);
    await db.execute(`DELETE FROM users WHERE id IN (${ph})`, createdUserIds);
  }
  await new Promise((resolve) => server.close(resolve));
  await db.end();
});

test('Geocode autocomplete, multi-route preview, cost-sharing caps, stopovers, and return ride publishing', async () => {
  const ac = await api('/geo/autocomplete?q=Lonav');
  assert.equal(ac.status, 200);
  assert.ok(ac.data.places.some((p) => p.name === 'Lonavala'));

  const preview = await api('/rides/route-preview', {
    method: 'POST',
    body: { origin: 'Pune', stopovers: ['Lonavala'], destination: 'Mumbai' },
  });
  assert.equal(preview.status, 200);
  assert.ok(preview.data.alternatives.length >= 1);
  const firstAlt = preview.data.alternatives[0];
  assert.ok(firstAlt.distanceKm > 80);
  assert.ok(firstAlt.polyline.length >= 3);
  assert.equal(firstAlt.stops.length, 3);
  assert.ok(firstAlt.pricing.minPrice < firstAlt.pricing.recommendedPrice);
  assert.ok(firstAlt.pricing.maxPrice > firstAlt.pricing.recommendedPrice);
  assert.ok(firstAlt.stops[1].priceFromStart > 0 && firstAlt.stops[1].priceFromStart < firstAlt.stops[2].priceFromStart);

  // Create and verify driver directly in DB for test
  const email = `m2driver_${Date.now()}@example.com`;
  const reg = await api('/auth/register', {
    method: 'POST',
    body: { name: 'M2 Driver', email, password: 'StrongPassword123!', role: 'driver' },
  });
  assert.equal(reg.status, 201);
  const driverId = reg.data.user.id;
  const token = reg.data.token;
  createdUserIds.push(driverId);

  await api('/drivers/profile', {
    method: 'POST',
    token,
    body: {
      phone: '+919800000001',
      licenseNumber: 'MH12M2TEST',
      vehicleMake: 'Honda',
      vehicleModel: 'City',
      vehiclePlate: 'MH12ZZ1111',
    },
  });
  await db.execute("UPDATE driver_profiles SET verification_status='verified' WHERE user_id=?", [driverId]);

  const dep = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
  const retDep = new Date(Date.now() + 72 * 3600 * 1000).toISOString();

  // Commercial price cap enforcement
  const overpriced = await api('/rides', {
    method: 'POST',
    token,
    body: {
      origin: 'Pune',
      stopovers: ['Lonavala'],
      destination: 'Mumbai',
      departureAt: dep,
      seatsTotal: 3,
      pricePerSeat: 9999,
    },
  });
  assert.equal(overpriced.status, 400);
  assert.match(overpriced.data.error, /Cost-sharing compliance/i);

  // Valid publish with stopovers + return ride
  const recPrice = firstAlt.pricing.recommendedPrice;
  const pub = await api('/rides', {
    method: 'POST',
    token,
    body: {
      origin: 'Pune',
      stopovers: ['Lonavala'],
      destination: 'Mumbai',
      departureAt: dep,
      seatsTotal: 3,
      pricePerSeat: recPrice,
      max2InBack: true,
      luggageSize: 'large',
      bookingMode: 'manual',
      ladiesOnly: true,
      publishReturnRide: true,
      returnDepartureAt: retDep,
      notes: 'Meet at Wakad flyover',
    },
  });
  assert.equal(pub.status, 201);
  assert.ok(pub.data.id);
  assert.ok(pub.data.returnRideId);
  createdRideIds.push(pub.data.id, pub.data.returnRideId);

  const detail = await api(`/rides/${pub.data.id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.data.ride.stops.length, 3);
  assert.equal(detail.data.ride.stops[0].city_name, 'Pune');
  assert.equal(detail.data.ride.stops[1].city_name, 'Lonavala');
  assert.equal(detail.data.ride.stops[2].city_name, 'Mumbai');
  assert.equal(Boolean(detail.data.ride.max_2_in_back), true);
  assert.equal(detail.data.ride.booking_mode, 'manual');
  assert.equal(Boolean(detail.data.ride.ladies_only), true);

  const retDetail = await api(`/rides/${pub.data.returnRideId}`);
  assert.equal(retDetail.status, 200);
  assert.equal(retDetail.data.ride.origin, 'Mumbai');
  assert.equal(retDetail.data.ride.destination, 'Pune');
  assert.equal(retDetail.data.ride.stops[1].city_name, 'Lonavala');
});
