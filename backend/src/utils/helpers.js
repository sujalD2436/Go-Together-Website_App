const jwt = require('jsonwebtoken');

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const emailOk = (s) =>
  typeof s === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim()) && s.trim().length <= 190;

const phoneOk = (s) => {
  if (typeof s !== 'string') return false;
  const cleaned = s.replace(/[\s()-]/g, '');
  return /^\+?[1-9]\d{7,14}$/.test(cleaned);
};

const normalizePhone = (s) => {
  if (typeof s !== 'string') return '';
  let cleaned = s.replace(/[\s()-]/g, '');
  if (!cleaned.startsWith('+') && cleaned.length === 10) {
    cleaned = `+91${cleaned}`;
  }
  return cleaned;
};

const str = (v, max = 180) =>
  typeof v === 'string' && v.trim().length > 0 && v.trim().length <= max;

const optStr = (v, max = 180) =>
  v == null || v === '' ? null : String(v).trim().slice(0, max);

const tokenFor = (user) =>
  jwt.sign({ sub: user.id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });

const toMysqlDatetime = (dateInput) => {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  return d.toISOString().slice(0, 19).replace('T', ' ');
};

/**
 * Masks phone numbers, email addresses, and URLs in pre-booking public Q&A
 * to prevent off-platform bypass before a seat is confirmed.
 */
function maskContacts(text) {
  if (!text) return '';
  return String(text)
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[email hidden until booking]')
    .replace(/(?:\+?\d[\d\s()-]{7,}\d)/g, '[phone hidden until booking]')
    .replace(/https?:\/\/\S+|www\.\S+/gi, '[link hidden]');
}

module.exports = {
  asyncRoute,
  emailOk,
  phoneOk,
  normalizePhone,
  str,
  optStr,
  tokenFor,
  toMysqlDatetime,
  maskContacts,
};
