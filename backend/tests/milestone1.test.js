const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../src/server');
const db = require('../src/config/database');
const { computeExperience } = require('../src/services/experienceService');

let server;
let baseUrl;
const createdUserIds = [];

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
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}/api`;
      resolve();
    });
  });
});

test.after(async () => {
  if (createdUserIds.length) {
    const placeholders = createdUserIds.map(() => '?').join(',');
    await db.execute(`DELETE FROM vehicles WHERE user_id IN (${placeholders})`, createdUserIds);
    await db.execute(`DELETE FROM driver_profiles WHERE user_id IN (${placeholders})`, createdUserIds);
    await db.execute(`DELETE FROM admin_audit_logs WHERE entity_type='user' AND entity_id IN (${placeholders})`, createdUserIds);
    await db.execute(`DELETE FROM users WHERE id IN (${placeholders})`, createdUserIds);
  }
  await db.execute(`DELETE FROM otp_codes WHERE identifier LIKE '+9199999%' OR identifier LIKE 'm1test%'`);
  await new Promise((resolve) => server.close(resolve));
  await db.end();
});

test('Experience level dynamic calculation', () => {
  const newcomer = computeExperience({ completed_rides_count: 0, email_verified: 0, phone_verified: 0, gov_id_status: 'none' });
  assert.equal(newcomer.level, 'Newcomer');

  const intermediate = computeExperience({ completed_rides_count: 2, email_verified: 1, phone_verified: 0, gov_id_status: 'none' });
  assert.equal(intermediate.level, 'Intermediate');

  const experienced = computeExperience({ completed_rides_count: 6, rating_avg: 4.3, rating_count: 3, email_verified: 1, phone_verified: 0, gov_id_status: 'none' });
  assert.equal(experienced.level, 'Experienced');

  const ambassador = computeExperience({ completed_rides_count: 18, rating_avg: 4.9, rating_count: 10, email_verified: 1, phone_verified: 1, gov_id_status: 'verified' });
  assert.equal(ambassador.level, 'Ambassador');
  assert.equal(ambassador.progressPct, 100);
});

test('Phone OTP login, OAuth, Profile preferences, Gov ID, Driver License & Vehicle Garage CRUD', async () => {
  const phone = `+9199999${String(Date.now()).slice(-5)}`;
  const reqOtp = await api('/auth/otp/request', {
    method: 'POST',
    body: { identifier: phone, channel: 'phone', purpose: 'login' },
  });
  assert.equal(reqOtp.status, 200);
  assert.ok(reqOtp.data.devOtp);

  const otpLogin = await api('/auth/otp/login', {
    method: 'POST',
    body: { phone, code: reqOtp.data.devOtp, name: 'OTP Test Rider', role: 'driver' },
  });
  assert.equal(otpLogin.status, 201 >= otpLogin.status ? otpLogin.status : 200);
  assert.ok(otpLogin.data.token);
  assert.equal(otpLogin.data.user.phone_verified, true);
  const userId = otpLogin.data.user.id;
  const token = otpLogin.data.token;
  createdUserIds.push(userId);

  // Update profile & travel preferences
  const upd = await api('/profile/me', {
    method: 'PUT',
    token,
    body: {
      bio: 'Friendly weekend traveller between Pune and Mumbai.',
      chattiness: 'blablabla',
      prefMusic: 'yes',
      prefSmoking: 'no',
      prefPets: 'depends',
      gender: 'female',
      dateOfBirth: '1996-05-14',
    },
  });
  assert.equal(upd.status, 200);
  assert.equal(upd.data.user.chattiness, 'blablabla');
  assert.equal(upd.data.user.pref_music, 'yes');
  assert.equal(upd.data.user.pref_pets, 'depends');

  // Submit Gov ID
  const gov = await api('/profile/gov-id', {
    method: 'POST',
    token,
    body: { govIdType: 'Aadhaar', govIdNumber: '123456789012', docUrl: 'https://example.com/id.png' },
  });
  assert.equal(gov.status, 201);
  assert.equal(gov.data.govIdStatus, 'pending');
  assert.equal(gov.data.govIdNumberMasked, '********9012');

  // Driver profile + License
  const drv = await api('/drivers/profile', {
    method: 'POST',
    token,
    body: {
      phone,
      licenseNumber: 'MH12-20260001',
      licenseExpiry: '2030-12-31',
      vehicleMake: 'Hyundai',
      vehicleModel: 'Creta',
      vehiclePlate: 'MH12AB1234',
    },
  });
  assert.equal(drv.status, 201);
  assert.equal(drv.data.profile.license_number, 'MH12-20260001');

  // Vehicle garage should have auto-created default vehicle + allow adding another
  const vList1 = await api('/vehicles', { token });
  assert.equal(vList1.status, 200);
  assert.equal(vList1.data.vehicles.length, 1);

  const vCreate = await api('/vehicles', {
    method: 'POST',
    token,
    body: {
      make: 'Tata',
      model: 'Nexon EV',
      year: 2025,
      color: 'Teal',
      licensePlate: 'MH12EV9999',
      vehicleType: 'ev',
      seatsCapacity: 4,
      comfortFeatures: ['AC', 'Sunroof', 'Fast USB-C'],
      isDefault: true,
    },
  });
  assert.equal(vCreate.status, 201);
  assert.equal(vCreate.data.vehicle.is_default, true);
  assert.deepEqual(vCreate.data.vehicle.comfort_features, ['AC', 'Sunroof', 'Fast USB-C']);

  // Public profile check
  const pub = await api(`/profile/${userId}`);
  assert.equal(pub.status, 200);
  assert.equal(pub.data.member.chattiness, 'blablabla');
  assert.equal(pub.data.member.vehicles.length, 2);
  assert.equal(pub.data.member.experience.badges.phoneVerified, true);

  // OAuth login sandbox
  const oauthEmail = `m1test_${Date.now()}@gmail.com`;
  const oauth = await api('/auth/oauth', {
    method: 'POST',
    body: { provider: 'google', email: oauthEmail, name: 'Google OAuth Tester' },
  });
  assert.equal(oauth.status, 200);
  assert.ok(oauth.data.token);
  assert.equal(oauth.data.user.email_verified, true);
  createdUserIds.push(oauth.data.user.id);
});
