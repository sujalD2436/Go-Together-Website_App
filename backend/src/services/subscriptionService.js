const db = require('../config/database');

const MONTHS = [1, 3, 6, 12];
function configuredNumber(value, fallback, min, max) {
  if (value == null || value === '') return fallback;
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max ? number : fallback;
}
function plans() {
  return MONTHS.map(months => ({
    months,
    price: configuredNumber(process.env['SUBSCRIPTION_PRICE_' + months + '_MONTH'], null, 1, 1000000),
  }));
}
function freeLimit() {
  return Math.floor(configuredNumber(process.env.FREE_RIDE_LIMIT, 3, 0, 100));
}
function productError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}
async function allowance(conn, userId) {
  const [[usage]] = await conn.execute(
    "SELECT COUNT(*) AS total FROM bookings WHERE passenger_id = ? AND status IN ('confirmed','completed','pending_approval') AND (status <> 'pending_approval' OR approval_expires_at IS NULL OR approval_expires_at > UTC_TIMESTAMP())",
    [userId]
  );
  const [[membership]] = await conn.execute(
    'SELECT CASE WHEN SUM(starts_at <= UTC_TIMESTAMP()) > 0 THEN MAX(ends_at) ELSE NULL END AS ends_at FROM subscriptions WHERE user_id = ? AND ends_at > UTC_TIMESTAMP()',
    [userId]
  );
  const used = Number(usage.total);
  const limit = freeLimit();
  return { used, freeLimit: limit, remaining: Math.max(0, limit - used), activeUntil: membership.ends_at || null };
}
async function requireAllowance(conn, userId) {
  const current = await allowance(conn, userId);
  if (!current.activeUntil && current.remaining <= 0) {
    throw productError('Your free ride allowance is used. View membership plans to continue.', 402);
  }
}
async function overview(userId) {
  const current = await allowance(db, userId);
  const [requests] = await db.execute(
    'SELECT id, months, quoted_price, status, created_at FROM subscription_requests WHERE user_id = ? ORDER BY id DESC LIMIT 20',
    [userId]
  );
  return { ...current, plans: plans(), requests };
}
async function requestPlan(userId, months) {
  const plan = plans().find(p => p.months === Number(months));
  if (!plan) throw productError('Choose a valid membership duration.');
  return db.withTransaction(async conn => {
    await conn.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
    const [pending] = await conn.execute("SELECT id FROM subscription_requests WHERE user_id = ? AND status = 'pending'", [userId]);
    if (pending.length) throw productError('You already have a membership request under review.', 409);
    const [result] = await conn.execute(
      "INSERT INTO subscription_requests (user_id, months, quoted_price, status) VALUES (?, ?, ?, 'pending')",
      [userId, plan.months, plan.price]
    );
    return { id: result.insertId, status: 'pending' };
  });
}
async function pendingRequests() {
  const [rows] = await db.query(
    "SELECT r.id, r.months, r.quoted_price, r.created_at, u.name, u.email FROM subscription_requests r JOIN users u ON u.id = r.user_id WHERE r.status = 'pending' ORDER BY r.id"
  );
  return rows;
}
async function decideRequest(id, decision) {
  if (!['approved', 'declined'].includes(decision)) throw productError('Choose approve or decline.');
  return db.withTransaction(async conn => {
    const [rows] = await conn.execute('SELECT * FROM subscription_requests WHERE id = ? FOR UPDATE', [id]);
    if (!rows.length) throw productError('Membership request not found.', 404);
    const request = rows[0];
    if (request.status !== 'pending') throw productError('This request has already been reviewed.', 409);
    await conn.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [request.user_id]);
    if (decision === 'approved') {
      const [[existing]] = await conn.execute(
        'SELECT MAX(ends_at) AS ends_at FROM subscriptions WHERE user_id = ? AND ends_at > UTC_TIMESTAMP()',
        [request.user_id]
      );
      await conn.execute(
        'INSERT INTO subscriptions (user_id, request_id, starts_at, ends_at) VALUES (?, ?, COALESCE(?, UTC_TIMESTAMP()), DATE_ADD(COALESCE(?, UTC_TIMESTAMP()), INTERVAL ? MONTH))',
        [request.user_id, request.id, existing.ends_at, existing.ends_at, request.months]
      );
    }
    await conn.execute('UPDATE subscription_requests SET status = ? WHERE id = ?', [decision, id]);
    return { status: decision };
  });
}
module.exports = { plans, freeLimit, allowance, requireAllowance, overview, requestPlan, pendingRequests, decideRequest };
