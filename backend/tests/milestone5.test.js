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
    await db.execute(`DELETE FROM trip_messages WHERE ride_id IN (${rph})`, createdRideIds);
    await db.execute(`DELETE FROM ride_questions WHERE ride_id IN (${rph})`, createdRideIds);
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

test('Pre-booking Q&A contact masking, post-booking chat access control, presets, and live location sharing', async () => {
  const ts = Date.now();
  const dReg = await api('/auth/register', { method: 'POST', body: { name: 'M5 Driver', email: `m5d_${ts}@ex.com`, password: 'StrongPassword123!', role: 'driver' } });
  const pReg = await api('/auth/register', { method: 'POST', body: { name: 'M5 Pax', email: `m5p_${ts}@ex.com`, password: 'StrongPassword123!', role: 'passenger' } });
  const sReg = await api('/auth/register', { method: 'POST', body: { name: 'M5 Stranger', email: `m5s_${ts}@ex.com`, password: 'StrongPassword123!', role: 'passenger' } });
  createdUserIds.push(dReg.data.user.id, pReg.data.user.id, sReg.data.user.id);

  await api('/drivers/profile', {
    method: 'POST',
    token: dReg.data.token,
    body: { phone: '+919800000005', licenseNumber: 'MH12M5', vehicleMake: 'Skoda', vehicleModel: 'Slavia', vehiclePlate: 'MH12M50001' },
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

  // Pre-booking Q&A with phone & email bypass attempt
  const qRes = await api(`/rides/${rideId}/questions`, {
    method: 'POST',
    token: pReg.data.token,
    body: { questionText: 'Can you carry 1 cabin bag? Call me at +91 9876543210 or mail test@bypass.com' },
  });
  assert.equal(qRes.status, 201);
  assert.doesNotMatch(qRes.data.question.question_text, /9876543210|test@bypass\.com/);
  assert.match(qRes.data.question.question_text, /\[phone hidden until booking\]/);
  assert.match(qRes.data.question.question_text, /\[email hidden until booking\]/);

  const aRes = await api(`/rides/${rideId}/questions/${qRes.data.question.id}/answer`, {
    method: 'POST',
    token: dReg.data.token,
    body: { answerText: 'Yes, cabin bag fits! Reach me at https://wa.me/12345' },
  });
  assert.equal(aRes.status, 200);
  assert.match(aRes.data.question.answer_text, /\[link hidden\]/);

  // Unbooked stranger cannot access trip chat
  const blocked = await api(`/rides/${rideId}/chat`, { token: sReg.data.token });
  assert.equal(blocked.status, 403);

  // Passenger books seat
  const book = await api('/bookings', {
    method: 'POST',
    token: pReg.data.token,
    body: { rideId, seats: 1, paymentMethod: 'cash' },
  });
  assert.equal(book.status, 201);

  // Passenger sends preset message
  const msg1 = await api(`/rides/${rideId}/chat`, {
    method: 'POST',
    token: pReg.data.token,
    body: { messageType: 'preset', content: "I'm at the pickup spot" },
  });
  assert.equal(msg1.status, 201);

  // Driver shares live location pin
  const msg2 = await api(`/rides/${rideId}/chat`, {
    method: 'POST',
    token: dReg.data.token,
    body: { messageType: 'location', content: 'At Wakad bridge', lat: 18.5987, lng: 73.7612 },
  });
  assert.equal(msg2.status, 201);

  const chat = await api(`/rides/${rideId}/chat`, { token: pReg.data.token });
  assert.equal(chat.status, 200);
  assert.equal(chat.data.messages.length, 2);

  const [[rideRow]] = await db.execute('SELECT current_lat, current_lng FROM rides WHERE id = ?', [rideId]);
  assert.ok(Math.abs(Number(rideRow.current_lat) - 18.5987) < 0.001);
});
