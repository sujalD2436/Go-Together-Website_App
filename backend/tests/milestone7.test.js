const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../src/server');
const db = require('../src/config/database');
const jwt = require('jsonwebtoken');

let server;
let baseUrl;
const createdUserIds = [];
const createdRideIds = [];
const createdPromoCodes = [];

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
  if (createdPromoCodes.length) {
    const pph = createdPromoCodes.map(() => '?').join(',');
    await db.execute(`DELETE FROM promo_codes WHERE code IN (${pph})`, createdPromoCodes);
  }
  if (createdRideIds.length) {
    const rph = createdRideIds.map(() => '?').join(',');
    await db.execute(`DELETE FROM reviews WHERE ride_id IN (${rph})`, createdRideIds);
    await db.execute(`DELETE FROM reports WHERE ride_id IN (${rph})`, createdRideIds);
    await db.execute(`DELETE FROM transactions WHERE ride_id IN (${rph})`, createdRideIds);
    await db.execute(`DELETE FROM bookings WHERE ride_id IN (${rph})`, createdRideIds);
    await db.execute(`DELETE FROM ride_stops WHERE ride_id IN (${rph})`, createdRideIds);
    await db.execute(`DELETE FROM rides WHERE id IN (${rph})`, createdRideIds);
  }
  if (createdUserIds.length) {
    const uph = createdUserIds.map(() => '?').join(',');
    await db.execute(`DELETE FROM admin_audit_logs WHERE admin_id IN (${uph}) OR entity_id IN (${uph})`, [...createdUserIds, ...createdUserIds]);
    await db.execute(`DELETE FROM notifications WHERE user_id IN (${uph})`, createdUserIds);
    await db.execute(`DELETE FROM vehicles WHERE user_id IN (${uph})`, createdUserIds);
    await db.execute(`DELETE FROM driver_profiles WHERE user_id IN (${uph})`, createdUserIds);
    await db.execute(`DELETE FROM users WHERE id IN (${uph})`, createdUserIds);
  }
  await new Promise((resolve) => server.close(resolve));
  await db.end();
});

test('Two-way blind ratings (dual submit + 14-day auto-reveal), live trip sharing, safety reports, and admin moderation', async () => {
  const ts = Date.now();
  const dReg = await api('/auth/register', { method: 'POST', body: { name: 'M7 Driver', email: `m7d_${ts}@ex.com`, password: 'StrongPassword123!', role: 'driver' } });
  const pReg = await api('/auth/register', { method: 'POST', body: { name: 'M7 Pax', email: `m7p_${ts}@ex.com`, password: 'StrongPassword123!', role: 'passenger' } });
  const p2Reg = await api('/auth/register', { method: 'POST', body: { name: 'M7 Pax2', email: `m7p2_${ts}@ex.com`, password: 'StrongPassword123!', role: 'passenger' } });

  // Create test admin directly
  const [admRes] = await db.execute("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, 'x', 'admin')", ['M7 Admin', `m7adm_${ts}@ex.com`]);
  const adminId = admRes.insertId;
  const adminToken = jwt.sign({ sub: adminId, role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '1h' });

  createdUserIds.push(dReg.data.user.id, pReg.data.user.id, p2Reg.data.user.id, adminId);

  await api('/drivers/profile', {
    method: 'POST',
    token: dReg.data.token,
    body: { phone: '+919800000007', licenseNumber: 'MH12M7', vehicleMake: 'MG', vehicleModel: 'Astor', vehiclePlate: 'MH12M70001' },
  });
  const driverQueue = await api('/admin/drivers?status=pending', { token: adminToken });
  const queuedDriver = driverQueue.data.drivers.find((driver) => Number(driver.user_id) === Number(dReg.data.user.id));
  assert.ok(queuedDriver, 'Pending driver profiles should appear in the moderation queue');
  const driverVerify = await api(`/admin/drivers/${queuedDriver.id}/verify`, {
    method: 'POST', token: adminToken, body: { status: 'verified', reviewNotes: 'M7 verification test' },
  });
  assert.equal(driverVerify.status, 200);

  await db.execute(
    "UPDATE users SET gov_id_status='pending', gov_id_type='Test ID', gov_id_number_masked='****0007', gov_id_doc_url='https://example.test/id.pdf' WHERE id=?",
    [pReg.data.user.id]
  );
  const govIdQueue = await api('/admin/gov-ids?status=pending', { token: adminToken });
  assert.ok(govIdQueue.data.users.some((member) => Number(member.id) === Number(pReg.data.user.id)));
  const govIdVerify = await api(`/admin/gov-ids/${pReg.data.user.id}/verify`, {
    method: 'POST', token: adminToken, body: { status: 'verified', reviewNotes: 'M7 verification test' },
  });
  assert.equal(govIdVerify.status, 200);

  const preview = await api('/rides/route-preview', { method: 'POST', body: { origin: 'Pune', destination: 'Mumbai' } });
  const rec = preview.data.alternatives[0].pricing.recommendedPrice;
  const pub = await api('/rides', {
    method: 'POST',
    token: dReg.data.token,
    body: { origin: 'Pune', destination: 'Mumbai', departureAt: new Date(Date.now() + 48 * 3600 * 1000).toISOString(), seatsTotal: 3, pricePerSeat: rec },
  });
  const rideId = pub.data.id;
  createdRideIds.push(rideId);

  // Bearer tracking secrets stay out of public ride search/detail responses.
  const publicRide = await api(`/rides/${rideId}`);
  assert.equal(publicRide.status, 200);
  assert.equal(publicRide.data.ride.live_share_token, undefined);
  assert.equal(publicRide.data.ride.current_lat, undefined);

  // Live Trip Sharing link (unauthenticated public view)
  const trackBefore = await api(`/safety/track/${pub.data.liveShareToken}`);
  assert.equal(trackBefore.status, 200);
  assert.equal(trackBefore.data.trip.origin, 'Pune');
  assert.equal(trackBefore.data.trip.vehicle_plate, 'MH12M70001');

  // 2 passengers book
  const b1 = await api('/bookings', { method: 'POST', token: pReg.data.token, body: { rideId, seats: 1, paymentMethod: 'cash' } });
  const b2 = await api('/bookings', { method: 'POST', token: p2Reg.data.token, body: { rideId, seats: 1, paymentMethod: 'cash' } });
  assert.equal(b1.status, 201);
  assert.equal(b2.status, 201);

  // Driver shares live coordinates only while the ride is active.
  const started = await api(`/rides/${rideId}/start`, { method: 'POST', token: dReg.data.token });
  assert.equal(started.status, 200);
  const locUpd = await api(`/safety/track/${rideId}/location`, {
    method: 'POST', token: dReg.data.token, body: { lat: 18.7557, lng: 73.4091 },
  });
  assert.equal(locUpd.status, 200);
  const badLoc = await api(`/safety/track/${rideId}/location`, {
    method: 'POST', token: dReg.data.token, body: { lat: 140, lng: 73.4 },
  });
  assert.equal(badLoc.status, 400);
  const publicRideAfterLocation = await api(`/rides/${rideId}`);
  assert.equal(publicRideAfterLocation.data.ride.live_share_token, undefined);
  assert.equal(publicRideAfterLocation.data.ride.current_lat, undefined);
  const publicTrackingAfterLocation = await api(`/safety/track/${pub.data.liveShareToken}`);
  assert.equal(Number(publicTrackingAfterLocation.data.trip.current_lat), 18.7557);
  assert.equal(Number(publicTrackingAfterLocation.data.trip.current_lng), 73.4091);

  // Complete ride
  const comp = await api(`/rides/${rideId}/complete`, { method: 'POST', token: dReg.data.token });
  assert.equal(comp.status, 200);
  const closedLocation = await api(`/safety/track/${rideId}/location`, {
    method: 'POST', token: dReg.data.token, body: { lat: 18.8, lng: 73.5 },
  });
  assert.equal(closedLocation.status, 409, 'Location writes should stop after ride completion');

  // Passenger 1 reviews Driver -> stays BLIND until Driver reviews back!
  const rev1 = await api('/reviews', {
    method: 'POST',
    token: pReg.data.token,
    body: { bookingId: b1.data.bookingId, rating: 5, drivingSkill: 5, comment: 'Smooth highway driving!' },
  });
  assert.equal(rev1.status, 201);
  assert.equal(rev1.data.isPublished, false);
  assert.equal(rev1.data.label, 'Outstanding');

  const dPubBefore = await api(`/profile/${dReg.data.user.id}`);
  assert.equal(dPubBefore.data.member.rating_count, 0, 'Blind review must remain hidden until counterpart submits or 14 days elapse');

  // Driver reviews Passenger 1 -> BOTH immediately reveal!
  const rev2 = await api('/reviews', {
    method: 'POST',
    token: dReg.data.token,
    body: { bookingId: b1.data.bookingId, rating: 4, comment: 'Punctual and polite' },
  });
  assert.equal(rev2.status, 201);
  assert.equal(rev2.data.isPublished, true);

  const dPubAfter = await api(`/profile/${dReg.data.user.id}`);
  assert.equal(dPubAfter.data.member.rating_count, 1);
  assert.equal(dPubAfter.data.member.rating_avg, 5);
  assert.equal(dPubAfter.data.member.driving_skill_avg, 5);
  assert.equal(dPubAfter.data.member.experience.level, 'Intermediate', 'Completed rides should update the member experience level');

  // Passenger 2 reviews Driver, simulate 14-day window expiration
  const rev3 = await api('/reviews', {
    method: 'POST',
    token: p2Reg.data.token,
    body: { bookingId: b2.data.bookingId, rating: 3, drivingSkill: 4, comment: 'Good ride' },
  });
  assert.equal(rev3.data.isPublished, false);
  await db.execute('UPDATE reviews SET reveal_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 HOUR) WHERE id = ?', [rev3.data.id]);

  const expiredProfile = await api(`/profile/${dReg.data.user.id}`);
  assert.equal(expiredProfile.status, 200);
  assert.equal(expiredProfile.data.member.rating_count, 2, 'Public profile reads must reveal reviews at the 14-day deadline');
  assert.equal(expiredProfile.data.member.reviews.length, 2);

  // Safety Report & Admin Moderation
  const rep = await api('/safety/reports', {
    method: 'POST',
    token: pReg.data.token,
    body: { reportedUserId: p2Reg.data.user.id, rideId, category: 'no_show', description: 'Late at pickup point' },
  });
  assert.equal(rep.status, 201);
  const badRep = await api('/safety/reports', {
    method: 'POST', token: pReg.data.token,
    body: { reportedUserId: 999999999, category: 'other', description: 'Invalid target' },
  });
  assert.equal(badRep.status, 404);

  const adminOv = await api('/admin/overview', { token: adminToken });
  assert.equal(adminOv.status, 200);
  assert.ok(adminOv.data.openReports >= 1);

  const adminReps = await api('/admin/reports?status=open', { token: adminToken });
  assert.ok(adminReps.data.reports.some((r) => r.id === rep.data.reportId));

  const resRep = await api(`/admin/reports/${rep.data.reportId}/resolve`, {
    method: 'POST',
    token: adminToken,
    body: { status: 'resolved', adminNotes: 'Warned user', suspendReportedUser: false },
  });
  assert.equal(resRep.status, 200);

  // Admin creates promo code
  const promoCode = `M7PROMO${String(ts).slice(-4)}`;
  createdPromoCodes.push(promoCode);
  const pCreate = await api('/admin/promos', {
    method: 'POST',
    token: adminToken,
    body: { code: promoCode, discountType: 'fixed', discountValue: 75, minOrder: 200 },
  });
  assert.equal(pCreate.status, 201);
  const promoStatus = await api(`/admin/promos/${pCreate.data.id}/status`, {
    method: 'POST', token: adminToken, body: { isActive: false },
  });
  assert.equal(promoStatus.status, 200);
});
