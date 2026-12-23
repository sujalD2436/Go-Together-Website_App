const express = require('express');
const db = require('../config/database');
const { auth, allow } = require('../middleware/auth');
const { asyncRoute, str } = require('../utils/helpers');

const router = express.Router();

router.use(auth, allow('admin'));

router.get('/overview', asyncRoute(async (req, res) => {
  const [[users]] = await db.query('SELECT COUNT(*) AS total FROM users');
  const [[rides]] = await db.query('SELECT COUNT(*) AS total FROM rides');
  const [[bookings]] = await db.query('SELECT COUNT(*) AS total FROM bookings');
  const [[pendingDrivers]] = await db.query("SELECT COUNT(*) AS total FROM driver_profiles WHERE verification_status='pending'");
  const [[pendingGovIds]] = await db.query("SELECT COUNT(*) AS total FROM users WHERE gov_id_status='pending'");
  const [[openReports]] = await db.query("SELECT COUNT(*) AS total FROM reports WHERE status IN ('open','investigating')");
  const [[revenue]] = await db.query("SELECT COALESCE(SUM(service_fee), 0) AS fees, COALESCE(SUM(total_price), 0) AS gmv FROM bookings WHERE status IN ('confirmed','completed')");
  res.json({
    users: users.total,
    rides: rides.total,
    bookings: bookings.total,
    pendingDrivers: pendingDrivers.total,
    pendingGovIds: pendingGovIds.total,
    openReports: openReports.total,
    platformFees: Number(revenue.fees || 0),
    grossVolume: Number(revenue.gmv || 0),
  });
}));

router.get('/drivers', asyncRoute(async (req, res) => {
  const status = ['pending', 'verified', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
  const [rows] = await db.execute(
    `SELECT d.id, d.user_id, u.name, u.email, d.phone, d.license_number, d.license_expiry, d.vehicle_make, d.vehicle_model, d.vehicle_plate, d.document_notes, d.verification_status, d.review_notes, d.created_at
     FROM driver_profiles d JOIN users u ON u.id = d.user_id WHERE d.verification_status = ? ORDER BY d.created_at`,
    [status]
  );
  const { listMedia } = require('../services/vehicleMediaService');
  const drivers = await Promise.all(rows.map(async row => ({ ...row, media: await listMedia(db, row.user_id) })));
  res.json({ drivers });
}));

router.post('/drivers/:id/verify', asyncRoute(async (req, res) => {
  const { status, reviewNotes = '' } = req.body || {};
  if (!['verified', 'rejected'].includes(status)) return res.status(400).json({ error: 'Status must be verified or rejected' });
  if (status === 'verified') {
    const [[media]] = await db.execute(
      'SELECT COUNT(*) AS total FROM driver_vehicle_media m JOIN driver_profiles d ON d.user_id = m.user_id WHERE d.id = ?',
      [req.params.id]
    );
    if (Number(media.total) < 5) return res.status(400).json({ error: 'Ask the driver to submit five vehicle views first.' });
  }
  const [result] = await db.execute(
    'UPDATE driver_profiles SET verification_status=?, review_notes=?, reviewed_by=?, reviewed_at=UTC_TIMESTAMP() WHERE id=?',
    [status, String(reviewNotes).slice(0, 1000), req.user.id, req.params.id]
  );
  if (!result.affectedRows) return res.status(404).json({ error: 'Driver profile not found' });
  await db.execute(
    'INSERT INTO admin_audit_logs(admin_id, action, entity_type, entity_id, details) VALUES(?,?,?,?,?)',
    [req.user.id, 'driver_' + status, 'driver_profile', Number(req.params.id), JSON.stringify({ reviewNotes: String(reviewNotes).slice(0, 1000) })]
  );
  res.json({ message: 'Driver ' + status });
}));

router.get('/gov-ids', asyncRoute(async (req, res) => {
  const status = ['pending', 'verified', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
  const [rows] = await db.execute(
    `SELECT id, name, email, phone, gov_id_type, gov_id_number_masked, gov_id_doc_url, gov_id_status, gov_id_review_notes, created_at
     FROM users WHERE gov_id_status = ? ORDER BY created_at DESC`,
    [status]
  );
  res.json({ users: rows });
}));

router.post('/gov-ids/:userId/verify', asyncRoute(async (req, res) => {
  const { status, reviewNotes = '' } = req.body || {};
  if (!['verified', 'rejected'].includes(status)) return res.status(400).json({ error: 'Status must be verified or rejected' });
  const [result] = await db.execute(
    'UPDATE users SET gov_id_status = ?, gov_id_review_notes = ? WHERE id = ?',
    [status, String(reviewNotes).slice(0, 500), req.params.userId]
  );
  if (!result.affectedRows) return res.status(404).json({ error: 'User not found' });
  await db.execute(
    'INSERT INTO admin_audit_logs(admin_id, action, entity_type, entity_id, details) VALUES(?,?,?,?,?)',
    [req.user.id, 'gov_id_' + status, 'user', Number(req.params.userId), JSON.stringify({ reviewNotes: String(reviewNotes).slice(0, 500) })]
  );
  res.json({ message: 'Government ID ' + status });
}));

router.get('/reports', asyncRoute(async (req, res) => {
  const status = req.query.status;
  const where = ['open', 'investigating', 'resolved', 'dismissed'].includes(status) ? 'WHERE rep.status = ?' : '';
  const params = where ? [status] : [];
  const [rows] = await db.execute(
    `SELECT rep.*, rtr.name AS reporter_name, rtd.name AS reported_name, rd.origin, rd.destination
     FROM reports rep
     JOIN users rtr ON rtr.id = rep.reporter_id
     LEFT JOIN users rtd ON rtd.id = rep.reported_user_id
     LEFT JOIN rides rd ON rd.id = rep.ride_id
     ${where}
     ORDER BY rep.created_at DESC LIMIT 200`,
    params
  );
  res.json({ reports: rows });
}));

router.post('/reports/:id/resolve', asyncRoute(async (req, res) => {
  const { status = 'resolved', adminNotes = '', suspendReportedUser = false } = req.body || {};
  if (!['investigating', 'resolved', 'dismissed'].includes(status)) {
    return res.status(400).json({ error: 'Invalid resolution status' });
  }
  const [rows] = await db.execute('SELECT * FROM reports WHERE id = ?', [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'Report not found' });
  const rep = rows[0];

  await db.execute(
    `UPDATE reports SET status = ?, admin_notes = ?, resolved_by = ?, resolved_at = UTC_TIMESTAMP() WHERE id = ?`,
    [status, String(adminNotes).slice(0, 1000), req.user.id, rep.id]
  );
  if (suspendReportedUser && rep.reported_user_id) {
    await db.execute("UPDATE users SET status = 'suspended' WHERE id = ? AND role <> 'admin'", [rep.reported_user_id]);
  }
  await db.execute(
    'INSERT INTO admin_audit_logs(admin_id, action, entity_type, entity_id, details) VALUES(?,?,?,?,?)',
    [req.user.id, 'report_' + status, 'report', rep.id, JSON.stringify({ adminNotes, suspendReportedUser: Boolean(suspendReportedUser) })]
  );
  res.json({ message: `Report marked ${status}` });
}));

router.get('/promos', asyncRoute(async (req, res) => {
  const [promos] = await db.query('SELECT * FROM promo_codes ORDER BY created_at DESC');
  res.json({ promos });
}));

router.post('/promos', asyncRoute(async (req, res) => {
  const { code, discountType = 'fixed', discountValue, maxDiscount = null, minOrder = 0, usageLimit = 200 } = req.body || {};
  if (!str(code, 40) || !['percent', 'fixed'].includes(discountType) || Number(discountValue) <= 0) {
    return res.status(400).json({ error: 'Valid code, discountType, and positive discountValue required' });
  }
  try {
    const [ins] = await db.execute(
      `INSERT INTO promo_codes (code, discount_type, discount_value, max_discount, min_order, usage_limit, is_active)
       VALUES (?, ?, ?, ?, ?, ?, TRUE)`,
      [code.trim().toUpperCase(), discountType, Number(discountValue), maxDiscount ? Number(maxDiscount) : null, Number(minOrder) || 0, usageLimit ? Number(usageLimit) : null]
    );
    res.status(201).json({ id: ins.insertId, code: code.trim().toUpperCase() });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Promo code already exists' });
    throw e;
  }
}));

router.post('/promos/:id/status', asyncRoute(async (req, res) => {
  const { isActive } = req.body || {};
  if (typeof isActive !== 'boolean') return res.status(400).json({ error: 'isActive must be true or false' });
  const [result] = await db.execute('UPDATE promo_codes SET is_active = ? WHERE id = ?', [isActive, req.params.id]);
  if (!result.affectedRows) {
    const [existing] = await db.execute('SELECT id FROM promo_codes WHERE id = ?', [req.params.id]);
    if (!existing.length) return res.status(404).json({ error: 'Promo code not found' });
  }
  await db.execute(
    'INSERT INTO admin_audit_logs(admin_id, action, entity_type, entity_id, details) VALUES(?,?,?,?,?)',
    [req.user.id, isActive ? 'promo_activated' : 'promo_deactivated', 'promo_code', Number(req.params.id), JSON.stringify({ isActive })]
  );
  res.json({ message: `Promo ${isActive ? 'activated' : 'deactivated'}` });
}));

router.get('/rides', asyncRoute(async (req, res) => {
  const [rows] = await db.query(
    `SELECT r.*, u.name AS driver_name, u.email AS driver_email FROM rides r JOIN users u ON u.id = r.driver_id ORDER BY r.created_at DESC LIMIT 500`
  );
  res.json({ rides: rows });
}));

router.get('/bookings', asyncRoute(async (req, res) => {
  const [rows] = await db.query(
    `SELECT b.*, r.origin, r.destination, r.departure_at, p.name AS passenger_name, d.name AS driver_name
     FROM bookings b JOIN rides r ON r.id = b.ride_id JOIN users p ON p.id = b.passenger_id JOIN users d ON d.id = r.driver_id
     ORDER BY b.created_at DESC LIMIT 500`
  );
  res.json({ bookings: rows });
}));

router.post('/users/:id/suspend', asyncRoute(async (req, res) => {
  if (Number(req.params.id) === Number(req.user.id)) return res.status(400).json({ error: 'Cannot suspend your own admin account' });
  const [result] = await db.execute("UPDATE users SET status='suspended' WHERE id=? AND role<>'admin'", [req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ error: 'User not found or admin accounts cannot be suspended here' });
  res.json({ message: 'User suspended' });
}));

module.exports = router;
