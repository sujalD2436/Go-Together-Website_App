const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../config/database');
const { USER_AUTH_COLS } = require('../middleware/auth');
const { OAuth2Client } = require('google-auth-library');
const { sendOtpEmail } = require('../adapters/emailAdapter');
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

async function requestOtp({ email, purpose = 'login' }) {
  if (!emailOk(email)) throw httpError('Valid email address is required');
  if (!['login', 'verify'].includes(purpose)) throw httpError('Purpose must be login or verify');
  const to = email.trim().toLowerCase();

  const [recent] = await db.execute(
    "SELECT 1 FROM otp_codes WHERE identifier = ? AND channel = 'email' AND created_at > NOW() - INTERVAL 60 SECOND", [to]);
  if (recent.length) throw httpError('Wait a minute before requesting another code', 429);

  const code = String(crypto.randomInt(100000, 1000000));
  const [ins] = await db.execute(
    `INSERT INTO otp_codes (identifier, channel, purpose, code_hash, expires_at)
     VALUES (?, 'email', ?, ?, ?)`,
    [to, purpose, await bcrypt.hash(code, 10), toMysqlDatetime(new Date(Date.now() + 10 * 60 * 1000))]);
  try {
    await sendOtpEmail(to, code);
  } catch (e) {
        console.error(e.message);
    await db.execute('DELETE FROM otp_codes WHERE id = ?', [ins.insertId]);
    throw httpError('Could not send the email. Try again later.', 502);
  }
  return { message: `Verification code sent to ${to}` };
}

async function consumeOtp({ identifier, purpose, code }) {
  const [rows] = await db.execute(
    `SELECT id, code_hash FROM otp_codes
     WHERE identifier = ? AND channel = 'email' AND purpose = ? AND consumed_at IS NULL AND expires_at > UTC_TIMESTAMP()
     ORDER BY id DESC LIMIT 1`, [identifier, purpose]);
  if (!rows.length) throw httpError('Verification code expired or not found');
  const [tried] = await db.execute('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ? AND attempts < 5', [rows[0].id]);
  if (!tried.affectedRows) throw httpError('Too many failed attempts; request a new code', 429);
  if (!(await bcrypt.compare(String(code || '').trim(), rows[0].code_hash))) throw httpError('Invalid verification code', 401);
  const [used] = await db.execute('UPDATE otp_codes SET consumed_at = UTC_TIMESTAMP() WHERE id = ? AND consumed_at IS NULL', [rows[0].id]);
  if (!used.affectedRows) throw httpError('Code already used', 401);
}

async function loginWithEmailOtp({ email, code, name, role = 'passenger' }) {
  if (!emailOk(email) || !str(code, 12)) throw httpError('Valid email and OTP code are required');
  const to = email.trim().toLowerCase();
  await consumeOtp({ identifier: to, purpose: 'login', code });

  const [existing] = await db.execute(`SELECT ${USER_AUTH_COLS} FROM users WHERE email = ?`, [to]);
  let user = existing[0];
  if (user) {
    if (user.status !== 'active') throw httpError('Account suspended', 403);
    // An unverified password may have been set by someone else using this email.
    if (!user.email_verified) {
      await db.execute('UPDATE users SET email_verified = TRUE, password_hash = NULL WHERE id = ?', [user.id]);
      user.email_verified = 1;
    }
  } else {
    const [res] = await db.execute('INSERT INTO users (name, email, role, email_verified) VALUES (?, ?, ?, TRUE)',
      [str(name, 120) ? name.trim() : to.split('@')[0].slice(0, 120), to, role === 'driver' ? 'driver' : 'passenger']);
    user = await fetchUserById(res.insertId);
  }
  return { token: tokenFor(user), user: sanitizeUser(user) };
}

async function verifyContactForUser(userId, { identifier, code }) {
  if (!emailOk(identifier) || !str(code, 12)) throw httpError('Email and code are required');
  const to = identifier.trim().toLowerCase();
  await consumeOtp({ identifier: to, purpose: 'verify', code });
  try {
    await db.execute('UPDATE users SET email = ?, email_verified = TRUE WHERE id = ?', [to, userId]);
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw httpError('That email is already linked to another account', 409);
    throw e;
  }
  return { message: 'Email verified', user: sanitizeUser(await fetchUserById(userId)) };
}

async function loginWithGoogle(idToken) {
  if (!process.env.GOOGLE_CLIENT_ID) throw httpError('Google sign-in is not set up', 503);
  const ticket = await new OAuth2Client().verifyIdToken({ idToken, audience: process.env.GOOGLE_CLIENT_ID })
    .catch(() => { throw httpError('Google sign-in failed', 401); });
  const g = ticket.getPayload();
  if (!g.email_verified) throw httpError('Google email is not verified', 401);
  const email = g.email.toLowerCase();

  const [rows] = await db.execute(`SELECT ${USER_AUTH_COLS} FROM users WHERE email = ?`, [email]);
  let user = rows[0];
  if (!user) {
    const [r] = await db.execute('INSERT INTO users (name, email, role, email_verified) VALUES (?, ?, ?, TRUE)',
      [(g.name || email.split('@')[0]).slice(0, 120), email, 'passenger']);
    user = await fetchUserById(r.insertId);
  } else if (user.status !== 'active') {
    throw httpError('Account suspended', 403);
  } else if (!user.email_verified) {
    await db.execute('UPDATE users SET email_verified = TRUE, password_hash = NULL WHERE id = ?', [user.id]);
    user.email_verified = 1;
  }
  return { token: tokenFor(user), user: sanitizeUser(user) };
}

module.exports = {
  loginWithGoogle,
  sanitizeUser,
  registerEmail,
  loginEmail,
  requestOtp,
  loginWithEmailOtp,
  verifyContactForUser,
};
