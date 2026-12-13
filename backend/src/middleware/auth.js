const jwt = require('jsonwebtoken');
const db = require('../config/database');

const USER_AUTH_COLS = `id, name, email, phone, role, status, avatar_url, bio, gender, date_of_birth,
  email_verified, phone_verified, gov_id_status, chattiness, pref_music, pref_smoking, pref_pets,
  completed_rides_count, driver_cancellation_count, reliability_score, rating_avg, rating_count,
  driving_skill_avg, wallet_balance, created_at`;

async function resolveUserFromToken(token) {
  if (!token) return null;
  const payload = jwt.verify(token, process.env.JWT_SECRET);
  const [rows] = await db.execute(`SELECT ${USER_AUTH_COLS} FROM users WHERE id = ?`, [payload.sub]);
  if (!rows.length || rows[0].status !== 'active') return null;
  return rows[0];
}

function extractToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  if (typeof req.query?.token === 'string' && req.query.token.trim()) return req.query.token.trim();
  return '';
}

async function auth(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) return res.status(401).json({ error: 'Authentication required' });
    const user = await resolveUserFromToken(token);
    if (!user) return res.status(401).json({ error: 'Account unavailable' });
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

async function optionalAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (token) {
      const user = await resolveUserFromToken(token);
      if (user) req.user = user;
    }
  } catch {
    // Ignore invalid optional token
  }
  next();
}

function allow(...roles) {
  return (req, res, next) =>
    roles.includes(req.user?.role)
      ? next()
      : res.status(403).json({ error: 'Insufficient permissions' });
}

module.exports = { auth, optionalAuth, allow, USER_AUTH_COLS };
