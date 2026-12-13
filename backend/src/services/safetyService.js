const db = require('../config/database');
const { str } = require('../utils/helpers');

function httpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

const VALID_REPORT_CATEGORIES = ['safety', 'no_show', 'pricing_abuse', 'harassment', 'fake_profile', 'other'];

async function getPublicLiveTrip(token) {
  if (!str(token, 64)) throw httpError('Invalid tracking token');
  const [rows] = await db.execute(
    `SELECT r.id, r.origin, r.origin_lat, r.origin_lng, r.destination, r.dest_lat, r.dest_lng,
            r.departure_at, r.arrival_at, r.distance_km, r.duration_min, r.route_polyline, r.route_summary,
            r.status, r.current_lat, r.current_lng, r.last_location_at, r.started_at, r.completed_at,
            u.name AS driver_name, u.avatar_url AS driver_avatar, u.rating_avg AS driver_rating,
            u.gov_id_status, u.phone_verified, u.email_verified,
            v.make AS vehicle_make, v.model AS vehicle_model, v.color AS vehicle_color, v.license_plate AS vehicle_plate
     FROM rides r
     JOIN users u ON u.id = r.driver_id
     LEFT JOIN vehicles v ON v.id = r.vehicle_id
     WHERE r.live_share_token = ?`,
    [token.trim()]
  );
  if (!rows.length) throw httpError('Live trip link not found or expired', 404);
  const ride = rows[0];
  const [stops] = await db.execute(
    `SELECT stop_order, city_name, address, lat, lng, arrival_at FROM ride_stops WHERE ride_id = ? ORDER BY stop_order`,
    [ride.id]
  );
  return {
    trip: {
      ...ride,
      driver_verified: ride.gov_id_status === 'verified' || Boolean(ride.phone_verified && ride.email_verified),
      stops,
    },
  };
}

async function updateLiveLocation(driverId, rideId, { lat, lng }) {
  if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) {
    throw httpError('Valid lat and lng are required');
  }
  const [rides] = await db.execute('SELECT id, driver_id FROM rides WHERE id = ?', [rideId]);
  if (!rides.length) throw httpError('Ride not found', 404);
  if (Number(rides[0].driver_id) !== Number(driverId)) throw httpError('Not your ride', 403);

  await db.execute(
    `UPDATE rides SET current_lat = ?, current_lng = ?, last_location_at = UTC_TIMESTAMP() WHERE id = ?`,
    [Number(lat), Number(lng), rideId]
  );
  return { ok: true, lat: Number(lat), lng: Number(lng), updatedAt: new Date().toISOString() };
}

async function createReport(reporterId, { reportedUserId = null, rideId = null, category = 'other', description }) {
  if (!VALID_REPORT_CATEGORIES.includes(category)) {
    throw httpError('Invalid report category');
  }
  if (!str(description, 2000)) {
    throw httpError('Please describe the issue (max 2000 characters)');
  }
  const [res] = await db.execute(
    `INSERT INTO reports (reporter_id, reported_user_id, ride_id, category, description)
     VALUES (?, ?, ?, ?, ?)`,
    [reporterId, reportedUserId ? Number(reportedUserId) : null, rideId ? Number(rideId) : null, category, description.trim()]
  );
  return { reportId: res.insertId, status: 'open', message: 'Report submitted to our Trust & Safety team.' };
}

module.exports = {
  getPublicLiveTrip,
  updateLiveLocation,
  createReport,
  VALID_REPORT_CATEGORIES,
};
