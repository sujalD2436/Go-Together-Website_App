const db = require('../config/database');
const { USER_AUTH_COLS } = require('../middleware/auth');
const { computeExperience } = require('./experienceService');
const { sanitizeUser } = require('./authService');
const { revealExpiredReviews } = require('./reviewService');
const { str, optStr, phoneOk, normalizePhone } = require('../utils/helpers');

function httpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

const VALID_CHATTINESS = ['bla', 'blabla', 'blablabla'];
const VALID_PREFS = ['yes', 'depends', 'no'];
const VALID_GENDERS = ['male', 'female', 'other', 'prefer_not_to_say'];
const VALID_VEHICLE_TYPES = ['hatchback', 'sedan', 'suv', 'mpv', 'ev', 'luxury', 'motorcycle', 'scooter'];

async function getMyFullProfile(userId) {
  const [users] = await db.execute(`SELECT ${USER_AUTH_COLS}, gov_id_type, gov_id_number_masked, gov_id_review_notes,
    bio, avatar_url, gender, chattiness, pref_music, pref_smoking, pref_pets FROM users WHERE id = ?`, [userId]);
  if (!users.length) throw httpError('User not found', 404);
  const u = users[0];

  const [driverRows] = await db.execute(
    `SELECT id, phone, license_number, license_expiry, license_doc_url, vehicle_make, vehicle_model, vehicle_plate,
            (SELECT v.vehicle_type FROM vehicles v WHERE v.user_id = driver_profiles.user_id
             AND v.license_plate = driver_profiles.vehicle_plate LIMIT 1) AS vehicle_type,
            document_notes, verification_status, review_notes, reviewed_at, created_at
     FROM driver_profiles WHERE user_id = ?`,
    [userId]
  );
  const driverProfile = driverRows[0] || null;
  const vehicles = await listVehicles(userId);
  const experience = computeExperience(u, driverProfile);

  return {
    user: {
      ...sanitizeUser(u),
      bio: u.bio, avatar_url: u.avatar_url, gender: u.gender, chattiness: u.chattiness,
      pref_music: u.pref_music, pref_smoking: u.pref_smoking, pref_pets: u.pref_pets,
      date_of_birth: u.date_of_birth || null,
      gov_id_type: u.gov_id_type || null,
      gov_id_number_masked: u.gov_id_number_masked || null,
      gov_id_review_notes: u.gov_id_review_notes || null,
    },
    experience,
    driverProfile,
    vehicles,
  };
}

async function getPublicProfile(userId) {
  // Reveal reviews at the 14-day deadline even when neither member opens their
  // review inbox. This keeps public ratings accurate on the first profile read.
  await revealExpiredReviews();
  const [users] = await db.execute(
    `SELECT id, name, avatar_url, bio, gender, email_verified, phone_verified, gov_id_status,
            chattiness, pref_music, pref_smoking, pref_pets, completed_rides_count,
            driver_cancellation_count, reliability_score, rating_avg, rating_count, driving_skill_avg, created_at
     FROM users WHERE id = ? AND status = 'active'`,
    [userId]
  );
  if (!users.length) throw httpError('Member not found', 404);
  const u = users[0];

  const [driverRows] = await db.execute(
    `SELECT verification_status, vehicle_make, vehicle_model FROM driver_profiles WHERE user_id = ?`,
    [userId]
  );
  const driverProfile = driverRows[0] || null;
  const vehicles = await listVehicles(userId);
  const experience = computeExperience(u, driverProfile);

  const [reviews] = await db.execute(
    `SELECT r.id, r.rating, r.driving_skill, r.comment, r.reviewer_role, r.published_at, r.created_at,
            u.id AS reviewer_id, u.name AS reviewer_name, u.avatar_url AS reviewer_avatar
     FROM reviews r JOIN users u ON u.id = r.reviewer_id
     WHERE r.reviewee_id = ? AND r.is_published = TRUE
     ORDER BY COALESCE(r.published_at, r.created_at) DESC LIMIT 20`,
    [userId]
  );

  return {
    member: {
      id: u.id,
      name: u.name,
      avatar_url: u.avatar_url,
      bio: u.bio,
      gender: u.gender,
      member_since: u.created_at,
      chattiness: u.chattiness,
      pref_music: u.pref_music,
      pref_smoking: u.pref_smoking,
      pref_pets: u.pref_pets,
      completed_rides_count: Number(u.completed_rides_count || 0),
      reliability_score: Number(u.reliability_score ?? 100),
      rating_avg: Number(u.rating_avg || 0),
      rating_count: Number(u.rating_count || 0),
      driving_skill_avg: Number(u.driving_skill_avg || 0),
      experience,
      vehicles,
      reviews,
    },
  };
}

async function updateMyProfile(userId, payload) {
  const {
    name,
    bio,
    avatarUrl,
    gender,
    dateOfBirth,
    chattiness,
    prefMusic,
    prefSmoking,
    prefPets,
    phone,
  } = payload || {};

  const updates = [];
  const params = [];

  if (name !== undefined) {
    if (!str(name, 120)) throw httpError('Name must be 1–120 characters');
    updates.push('name = ?');
    params.push(name.trim());
  }
  if (bio !== undefined) {
    updates.push('bio = ?');
    params.push(optStr(bio, 500));
  }
  if (avatarUrl !== undefined) {
    updates.push('avatar_url = ?');
    params.push(optStr(avatarUrl, 500));
  }
  if (gender !== undefined) {
    if (!VALID_GENDERS.includes(gender)) throw httpError('Invalid gender option');
    updates.push('gender = ?');
    params.push(gender);
  }
  if (dateOfBirth !== undefined) {
    if (dateOfBirth && !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) throw httpError('Date of birth must be YYYY-MM-DD');
    updates.push('date_of_birth = ?');
    params.push(dateOfBirth || null);
  }
  if (chattiness !== undefined) {
    if (!VALID_CHATTINESS.includes(chattiness)) throw httpError('Chattiness must be bla, blabla, or blablabla');
    updates.push('chattiness = ?');
    params.push(chattiness);
  }
  if (prefMusic !== undefined) {
    if (!VALID_PREFS.includes(prefMusic)) throw httpError('Music preference must be yes, depends, or no');
    updates.push('pref_music = ?');
    params.push(prefMusic);
  }
  if (prefSmoking !== undefined) {
    if (!VALID_PREFS.includes(prefSmoking)) throw httpError('Smoking preference must be yes, depends, or no');
    updates.push('pref_smoking = ?');
    params.push(prefSmoking);
  }
  if (prefPets !== undefined) {
    if (!VALID_PREFS.includes(prefPets)) throw httpError('Pets preference must be yes, depends, or no');
    updates.push('pref_pets = ?');
    params.push(prefPets);
  }
  if (phone !== undefined) {
    const clean = phone ? normalizePhone(phone) : null;
    if (clean && !phoneOk(clean)) throw httpError('Invalid phone number');
    updates.push('phone = ?, phone_verified = FALSE');
    params.push(clean);
  }

  if (!updates.length) throw httpError('No valid fields to update');
  params.push(userId);
  try {
    await db.execute(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw httpError('Phone number already used by another account', 409);
    throw e;
  }
  return getMyFullProfile(userId);
}

async function submitGovId(userId, { govIdType, govIdNumber, docUrl }) {
  if (!str(govIdType, 50) || !str(govIdNumber, 40)) {
    throw httpError('ID type and ID number are required');
  }
  const cleanNum = govIdNumber.trim().replace(/\s+/g, '');
  const masked =
    cleanNum.length <= 4
      ? '****'
      : `${'*'.repeat(Math.max(4, cleanNum.length - 4))}${cleanNum.slice(-4)}`;

  await db.execute(
    `UPDATE users SET gov_id_status = 'pending', gov_id_type = ?, gov_id_number_masked = ?,
     gov_id_doc_url = ?, gov_id_review_notes = NULL WHERE id = ?`,
    [govIdType.trim(), masked, optStr(docUrl, 500), userId]
  );

  return {
    message: 'Government ID submitted for verification review',
    govIdStatus: 'pending',
    govIdNumberMasked: masked,
  };
}

async function getDriverProfile(userId) {
  const [rows] = await db.execute(
    `SELECT id, phone, license_number, license_expiry, license_doc_url, vehicle_make, vehicle_model, vehicle_plate,
            document_notes, verification_status, review_notes, reviewed_at, created_at,
            (SELECT vehicle_type FROM vehicles WHERE user_id = driver_profiles.user_id AND license_plate = driver_profiles.vehicle_plate LIMIT 1) AS vehicle_type
     FROM driver_profiles WHERE user_id = ?`,
    [userId]
  );
  if (!rows.length) return null;
  const { listMedia } = require('./vehicleMediaService');
  return { ...rows[0], media: await listMedia(db, userId) };
}

async function saveDriverProfile(userId, payload) {
  const { parseMedia, replaceMedia } = require('./vehicleMediaService');
  const media = parseMedia(payload?.media);
  const {
    phone,
    licenseNumber,
    licenseExpiry,
    licenseDocUrl,
    vehicleMake,
    vehicleModel,
    vehiclePlate,
    vehicleType = 'sedan',
    documentNotes,
  } = payload || {};

  if (phone && !str(phone, 30)) throw httpError('Invalid phone');
  if (!VALID_VEHICLE_TYPES.includes(vehicleType)) throw httpError('Invalid vehicle type');
  if (!str(licenseNumber, 100)) throw httpError('Driving licence number is required');
  if (licenseExpiry && !/^\d{4}-\d{2}-\d{2}$/.test(licenseExpiry)) {
    throw httpError('Licence expiry must be YYYY-MM-DD');
  }

  await db.withTransaction(async conn => {
    await conn.execute(
    `INSERT INTO driver_profiles
       (user_id, phone, license_number, license_expiry, license_doc_url, vehicle_make, vehicle_model, vehicle_plate, document_notes, verification_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
     ON DUPLICATE KEY UPDATE
       phone = VALUES(phone),
       license_number = VALUES(license_number),
       license_expiry = VALUES(license_expiry),
       license_doc_url = VALUES(license_doc_url),
       vehicle_make = VALUES(vehicle_make),
       vehicle_model = VALUES(vehicle_model),
       vehicle_plate = VALUES(vehicle_plate),
       document_notes = VALUES(document_notes),
       verification_status = 'pending',
       review_notes = NULL,
       reviewed_by = NULL,
       reviewed_at = NULL`,
    [
      userId,
      optStr(phone, 30),
      licenseNumber.trim(),
      licenseExpiry || null,
      optStr(licenseDocUrl, 500),
      optStr(vehicleMake, 100),
      optStr(vehicleModel, 100),
      optStr(vehiclePlate, 40),
      optStr(documentNotes, 1000),
    ]
    );
    await replaceMedia(conn, userId, media);
  });

  // Also ensure a garage vehicle entry exists if vehicle info was supplied and user has no vehicles yet
  if (str(vehicleMake, 100) && str(vehicleModel, 100) && str(vehiclePlate, 40)) {
    const existing = await listVehicles(userId);
    const matching = existing.find(v => v.license_plate === vehiclePlate.trim().toUpperCase());
    const twoWheeler = ['motorcycle', 'scooter'].includes(vehicleType);
    if (matching) {
      await updateVehicle(userId, matching.id, { vehicleType, seatsCapacity: twoWheeler ? 1 : Math.max(2, matching.seats_capacity) });
    } else {
      await createVehicle(userId, {
        make: vehicleMake,
        model: vehicleModel,
        licensePlate: vehiclePlate,
        color: 'Silver',
        vehicleType,
        seatsCapacity: twoWheeler ? 1 : 4,
        comfortFeatures: ['AC'],
        isDefault: true,
      });
    }
  }

  return { message: 'Driver profile & licence submitted for review', profile: await getDriverProfile(userId) };
}

function parseFeatures(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try { return JSON.parse(raw); } catch { return []; }
  }
  return [];
}

async function listVehicles(userId) {
  const [rows] = await db.execute(
    `SELECT id, user_id, make, model, year, color, license_plate, vehicle_type, seats_capacity,
            comfort_features, is_default, created_at
     FROM vehicles WHERE user_id = ? ORDER BY is_default DESC, id DESC`,
    [userId]
  );
  return rows.map((v) => ({
    ...v,
    comfort_features: parseFeatures(v.comfort_features),
    is_default: Boolean(v.is_default),
  }));
}

async function createVehicle(userId, payload) {
  const {
    make,
    model,
    year = null,
    color = 'Silver',
    licensePlate,
    vehicleType = 'sedan',
    seatsCapacity = 4,
    comfortFeatures = [],
    isDefault = false,
  } = payload || {};

  if (!str(make, 100) || !str(model, 100) || !str(licensePlate, 40)) {
    throw httpError('Vehicle make, model, and license plate are required');
  }
  if (!VALID_VEHICLE_TYPES.includes(vehicleType)) {
    throw httpError('Invalid vehicle type');
  }
  const seats = Number(seatsCapacity);
  if (['motorcycle', 'scooter'].includes(vehicleType) && seats !== 1) throw httpError('Two-wheelers have one passenger seat');
  if (!Number.isInteger(seats) || seats < 1 || seats > 8) {
    throw httpError('Seats capacity must be between 1 and 8');
  }
  const features = Array.isArray(comfortFeatures) ? comfortFeatures.map((x) => String(x).slice(0, 40)).slice(0, 10) : [];

  return db.withTransaction(async (conn) => {
    const [[{ cnt }]] = await conn.execute('SELECT COUNT(*) AS cnt FROM vehicles WHERE user_id = ?', [userId]);
    const shouldBeDefault = Boolean(isDefault) || cnt === 0;
    if (shouldBeDefault) {
      await conn.execute('UPDATE vehicles SET is_default = FALSE WHERE user_id = ?', [userId]);
    }
    const [res] = await conn.execute(
      `INSERT INTO vehicles (user_id, make, model, year, color, license_plate, vehicle_type, seats_capacity, comfort_features, is_default)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        make.trim(),
        model.trim(),
        year ? Number(year) : null,
        str(color, 50) ? color.trim() : 'Silver',
        licensePlate.trim().toUpperCase(),
        vehicleType,
        seats,
        JSON.stringify(features),
        shouldBeDefault ? 1 : 0,
      ]
    );
    const [rows] = await conn.execute('SELECT * FROM vehicles WHERE id = ?', [res.insertId]);
    const v = rows[0];
    return { ...v, comfort_features: parseFeatures(v.comfort_features), is_default: Boolean(v.is_default) };
  });
}

async function updateVehicle(userId, vehicleId, payload) {
  const [existing] = await db.execute('SELECT * FROM vehicles WHERE id = ? AND user_id = ?', [vehicleId, userId]);
  if (!existing.length) throw httpError('Vehicle not found', 404);
  const current = existing[0];

  const make = payload.make !== undefined ? payload.make : current.make;
  const model = payload.model !== undefined ? payload.model : current.model;
  const year = payload.year !== undefined ? (payload.year ? Number(payload.year) : null) : current.year;
  const color = payload.color !== undefined ? payload.color : current.color;
  const licensePlate = payload.licensePlate !== undefined ? payload.licensePlate : current.license_plate;
  const vehicleType = payload.vehicleType !== undefined ? payload.vehicleType : current.vehicle_type;
  const seatsCapacity = payload.seatsCapacity !== undefined ? Number(payload.seatsCapacity) : current.seats_capacity;
  const comfortFeatures = payload.comfortFeatures !== undefined ? payload.comfortFeatures : parseFeatures(current.comfort_features);
  const isDefault = payload.isDefault !== undefined ? Boolean(payload.isDefault) : Boolean(current.is_default);

  if (!str(make, 100) || !str(model, 100) || !str(licensePlate, 40)) {
    throw httpError('Vehicle make, model, and license plate are required');
  }
  if (!VALID_VEHICLE_TYPES.includes(vehicleType)) throw httpError('Invalid vehicle type');
  if (!Number.isInteger(seatsCapacity) || seatsCapacity < 1 || seatsCapacity > 8 ||
      (['motorcycle', 'scooter'].includes(vehicleType) && seatsCapacity !== 1)) {
    throw httpError('Invalid passenger capacity for this vehicle');
  }

  return db.withTransaction(async (conn) => {
    if (isDefault) {
      await conn.execute('UPDATE vehicles SET is_default = FALSE WHERE user_id = ?', [userId]);
    }
    await conn.execute(
      `UPDATE vehicles SET make = ?, model = ?, year = ?, color = ?, license_plate = ?, vehicle_type = ?,
       seats_capacity = ?, comfort_features = ?, is_default = ? WHERE id = ? AND user_id = ?`,
      [
        make.trim(),
        model.trim(),
        year,
        String(color || 'Silver').trim().slice(0, 50),
        licensePlate.trim().toUpperCase(),
        vehicleType,
        seatsCapacity,
        JSON.stringify(Array.isArray(comfortFeatures) ? comfortFeatures : []),
        isDefault ? 1 : 0,
        vehicleId,
        userId,
      ]
    );
    const [rows] = await conn.execute('SELECT * FROM vehicles WHERE id = ?', [vehicleId]);
    const v = rows[0];
    return { ...v, comfort_features: parseFeatures(v.comfort_features), is_default: Boolean(v.is_default) };
  });
}

async function deleteVehicle(userId, vehicleId) {
  const [res] = await db.execute('DELETE FROM vehicles WHERE id = ? AND user_id = ?', [vehicleId, userId]);
  if (!res.affectedRows) throw httpError('Vehicle not found', 404);
  return { message: 'Vehicle removed' };
}

module.exports = {
  getMyFullProfile,
  getPublicProfile,
  updateMyProfile,
  submitGovId,
  getDriverProfile,
  saveDriverProfile,
  listVehicles,
  createVehicle,
  updateVehicle,
  deleteVehicle,
};
