const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../config/database');
const { USER_AUTH_COLS } = require('../middleware/auth');
const { sendOtp } = require('../adapters/smsAdapter');
const { verifyOAuthPayload } = require('../adapters/oauthAdapter');
const { emailOk, phoneOk, normalizePhone, str, tokenFor, toMysqlDatetime } = require('../utils/helpers');

function httpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function sanitizeUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone || null,
    role: u.role,
    avatar_url: u.avatar_url || null,
    bio: u.bio || null,
    gender: u.gender || 'prefer_not_to_say',
    email_verified: Boolean(u.email_verified),
    phone_verified: Boolean(u.phone_verified),
    gov_id_status: u.gov_id_status || 'none',
    chattiness: u.chattiness || 'blabla',
    pref_music: u.pref_music || 'depends',
    pref_smoking: u.pref_smoking || 'no',
    pref_pets: u.pref_pets || 'no',
    completed_rides_count: Number(u.completed_rides_count || 0),
    reliability_score: Number(u.reliability_score ?? 100),
    rating_avg: Number(u.rating_avg || 0),
    rating_count: Number(u.rating_count || 0),
    wallet_balance: Number(u.wallet_balance || 0),
    created_at: u.created_at,
  };
}

async function fetchUserById(id) {
  const [rows] = await db.execute(`SELECT ${USER_AUTH_COLS} FROM users WHERE id = ?`, [id]);
  return rows[0] || null;
}

async function registerEmail({ name, email, password, role = 'passenger', phone }) {
  if (!str(name, 120) || !emailOk(email) || typeof password !== 'string' || password.length < 10 || password.length > 100) {
    throw httpError('Name, valid email, and password of at least 10 characters are required', 400);
  }
  if (!['passenger', 'driver'].includes(role)) {
    throw httpError('Role must be passenger or driver', 400);
  }
  const cleanPhone = phone ? normalizePhone(phone) : null;
  if (phone && !phoneOk(cleanPhone)) {
    throw httpError('Invalid phone number format', 400);
  }

  const hash = await bcrypt.hash(password, 12);
  try {
    const [result] = await db.execute(
      'INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?)',
      [name.trim(), email.trim().toLowerCase(), cleanPhone, hash, role]
    );
    const user = await fetchUserById(result.insertId);
    return { token: tokenFor(user), user: sanitizeUser(user) };
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') {
      throw httpError('Email or phone number is already registered', 409);
    }
    throw e;
  }
}

async function loginEmail({ email, password }) {
  if (!emailOk(email) || typeof password !== 'string') {
    throw httpError('Email and password required', 400);
  }
  const [rows] = await db.execute(
    `SELECT ${USER_AUTH_COLS}, password_hash FROM users WHERE email = ?`,
    [email.trim().toLowerCase()]
  );
  if (!rows.length || !rows[0].password_hash || !(await bcrypt.compare(password, rows[0].password_hash))) {
    throw httpError('Invalid email or password', 401);
  }
  if (rows[0].status !== 'active') throw httpError('Account suspended', 403);
  const user = rows[0];
  return { token: tokenFor(user), user: sanitizeUser(user) };
}

async function requestOtp({ identifier, channel = 'phone', purpose = 'login' }) {
  if (!['phone', 'email'].includes(channel)) throw httpError('Channel must be phone or email', 400);
  if (!['login', 'verify'].includes(purpose)) throw httpError('Purpose must be login or verify', 400);

  let normalized = '';
  if (channel === 'phone') {
    normalized = normalizePhone(identifier);
    if (!phoneOk(normalized)) throw httpError('Valid phone number is required', 400);
  } else {
    if (!emailOk(identifier)) throw httpError('Valid email address is required', 400);
    normalized = identifier.trim().toLowerCase();
  }

  const code = String(crypto.randomInt(100000, 999999));
  const codeHash = await bcrypt.hash(code, 10);
  const expiresAt = toMysqlDatetime(new Date(Date.now() + 10 * 60 * 1000));

  await db.execute(
    `INSERT INTO otp_codes (identifier, channel, purpose, code_hash, debug_code, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [normalized, channel, purpose, codeHash, process.env.NODE_ENV !== 'production' ? code : null, expiresAt]
  );

  const delivery = await sendOtp({ identifier: normalized, channel, code, purpose });
  return {
    message: `Verification code sent to ${normalized}`,
    identifier: normalized,
    channel,
    expiresInSeconds: 600,
    ...(delivery.debugCode ? { devOtp: delivery.debugCode } : {}),
  };
}

async function consumeOtp({ identifier, channel, purpose, code }) {
  const [rows] = await db.execute(
    `SELECT * FROM otp_codes
     WHERE identifier = ? AND channel = ? AND purpose = ? AND consumed_at IS NULL AND expires_at > UTC_TIMESTAMP()
     ORDER BY id DESC LIMIT 1`,
    [identifier, channel, purpose]
  );
  if (!rows.length) throw httpError('Verification code expired or not found', 400);
  const record = rows[0];
  if (record.attempts >= 5) throw httpError('Too many failed attempts; request a new code', 429);

  const valid = await bcrypt.compare(String(code || '').trim(), record.code_hash);
  if (!valid) {
    await db.execute('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?', [record.id]);
    throw httpError('Invalid verification code', 401);
  }
  await db.execute('UPDATE otp_codes SET consumed_at = UTC_TIMESTAMP() WHERE id = ?', [record.id]);
}

async function loginWithPhoneOtp({ phone, code, name, role = 'passenger' }) {
  const normalized = normalizePhone(phone);
  if (!phoneOk(normalized) || !str(code, 12)) {
    throw httpError('Valid phone number and OTP code are required', 400);
  }
  await consumeOtp({ identifier: normalized, channel: 'phone', purpose: 'login', code });

  const [existing] = await db.execute(`SELECT ${USER_AUTH_COLS} FROM users WHERE phone = ?`, [normalized]);
  let user;
  if (existing.length) {
    user = existing[0];
    if (user.status !== 'active') throw httpError('Account suspended', 403);
    if (!user.phone_verified) {
      await db.execute('UPDATE users SET phone_verified = TRUE WHERE id = ?', [user.id]);
      user.phone_verified = 1;
    }
  } else {
    const memberName = str(name, 120) ? name.trim() : `Traveller ${normalized.slice(-4)}`;
    const safeRole = ['passenger', 'driver'].includes(role) ? role : 'passenger';
    const [res] = await db.execute(
      `INSERT INTO users (name, phone, role, phone_verified) VALUES (?, ?, ?, TRUE)`,
      [memberName, normalized, safeRole]
    );
    user = await fetchUserById(res.insertId);
  }

  return { token: tokenFor(user), user: sanitizeUser(user) };
}

async function verifyContactForUser(userId, { channel, identifier, code }) {
  if (!['phone', 'email'].includes(channel) || !str(code, 12)) {
    throw httpError('Channel (phone/email) and code are required', 400);
  }
  const normalized = channel === 'phone' ? normalizePhone(identifier) : String(identifier || '').trim().toLowerCase();
  if (channel === 'phone' && !phoneOk(normalized)) throw httpError('Invalid phone number', 400);
  if (channel === 'email' && !emailOk(normalized)) throw httpError('Invalid email address', 400);

  await consumeOtp({ identifier: normalized, channel, purpose: 'verify', code });

  try {
    if (channel === 'phone') {
      await db.execute('UPDATE users SET phone = ?, phone_verified = TRUE WHERE id = ?', [normalized, userId]);
    } else {
      await db.execute('UPDATE users SET email = ?, email_verified = TRUE WHERE id = ?', [normalized, userId]);
    }
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw httpError(`That ${channel} is already linked to another account`, 409);
    throw e;
  }

  const user = await fetchUserById(userId);
  return { message: `${channel === 'phone' ? 'Phone' : 'Email'} verified`, user: sanitizeUser(user) };
}

async function loginWithOAuth({ provider, idToken, email, name, role = 'passenger' }) {
  const identity = await verifyOAuthPayload({ provider, idToken, email, name });

  let [rows] = await db.execute(
    `SELECT ${USER_AUTH_COLS} FROM users WHERE (oauth_provider = ? AND oauth_subject = ?) OR email = ? LIMIT 1`,
    [identity.provider, identity.subject, identity.email]
  );

  let user;
  if (rows.length) {
    user = rows[0];
    if (user.status !== 'active') throw httpError('Account suspended', 403);
    await db.execute(
      `UPDATE users SET oauth_provider = COALESCE(oauth_provider, ?), oauth_subject = COALESCE(oauth_subject, ?),
       email_verified = GREATEST(email_verified, ?), avatar_url = COALESCE(avatar_url, ?) WHERE id = ?`,
      [identity.provider, identity.subject, identity.emailVerified ? 1 : 0, identity.avatarUrl, user.id]
    );
    user = await fetchUserById(user.id);
  } else {
    const safeRole = ['passenger', 'driver'].includes(role) ? role : 'passenger';
    const [res] = await db.execute(
      `INSERT INTO users (name, email, role, avatar_url, email_verified, oauth_provider, oauth_subject)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [identity.name, identity.email, safeRole, identity.avatarUrl, identity.emailVerified ? 1 : 0, identity.provider, identity.subject]
    );
    user = await fetchUserById(res.insertId);
  }

  return { token: tokenFor(user), user: sanitizeUser(user), sandbox: identity.sandbox };
}

module.exports = {
  sanitizeUser,
  registerEmail,
  loginEmail,
  requestOtp,
  loginWithPhoneOtp,
  verifyContactForUser,
  loginWithOAuth,
};
