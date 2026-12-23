const db = require('../config/database');
const { str } = require('../utils/helpers');

function httpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

const VALID_REPORT_CATEGORIES = ['safety', 'no_show', 'pricing_abuse', 'harassment', 'fake_profile', 'spam', 'repeated_cancellation', 'malicious_content', 'other'];

async function getPublicLiveTrip(token) {
  if (!str(token, 64)) throw httpError('Invalid tracking token');
  const [rows] = await db.execute(
    `SELECT r.id, r.origin, r.origin_lat, r.origin_lng, r.destination, r.dest_lat, r.dest_lng,
            r.departure_at, r.arrival_at, r.distance_km, r.duration_min, r.route_polyline, r.route_summary,
            r.status, r.current_lat, r.current_lng, r.last_location_at, r.current_accuracy_m, r.location_observed_at, r.started_at, r.completed_at,
            u.name AS driver_name, u.avatar_url AS driver_avatar, u.rating_avg AS driver_rating,
            u.gov_id_status, u.phone_verified, u.email_verified,
            v.make AS vehicle_make, v.model AS vehicle_model, v.color AS vehicle_color, v.license_plate AS vehicle_plate
     FROM rides r
     JOIN users u ON u.id = r.driver_id
     LEFT JOIN vehicles v ON v.id = r.vehicle_id
     WHERE r.live_share_token = ?
       AND (r.completed_at IS NULL OR r.completed_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY))`,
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

async function updateLiveLocation(driverId, rideId, { lat, lng, accuracy, observedAt }) {
  const latitude = Number(lat);
  const longitude = Number(lng);
  const accuracyMeters = accuracy == null ? null : Number(accuracy);
  const observed = observedAt ? new Date(observedAt) : new Date();
  if ((accuracyMeters != null && (!Number.isFinite(accuracyMeters) || accuracyMeters < 0 || accuracyMeters > 100000)) ||
      Number.isNaN(observed.getTime()) || Math.abs(Date.now() - observed.getTime()) > 5 * 60 * 1000) {
    throw httpError('Location accuracy or timestamp is invalid or too old');
  }
  if (lat == null || lat === '' || lng == null || lng === '' ||
      !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw httpError('Latitude must be between -90 and 90 and longitude between -180 and 180');
  }
  const [rides] = await db.execute('SELECT id, driver_id, status FROM rides WHERE id = ?', [rideId]);
  if (!rides.length) throw httpError('Ride not found', 404);
  if (Number(rides[0].driver_id) !== Number(driverId)) throw httpError('Not your ride', 403);
  if (!['published', 'in_progress'].includes(rides[0].status)) throw httpError('Live location is closed for this ride', 409);

  await db.execute(
    `UPDATE rides SET current_lat = ?, current_lng = ?, current_accuracy_m = ?,
      location_observed_at = ?, last_location_at = UTC_TIMESTAMP() WHERE id = ?`,
    [latitude, longitude, accuracyMeters, observed.toISOString().slice(0, 19).replace('T', ' '), rideId]
  );
  return { ok: true, lat: latitude, lng: longitude, updatedAt: new Date().toISOString() };
}

async function createReport(reporterId, { reportedUserId = null, rideId = null, category = 'other', description }) {
  if (!VALID_REPORT_CATEGORIES.includes(category)) {
    throw httpError('Invalid report category');
  }
  if (!str(description, 2000)) {
    throw httpError('Please describe the issue (max 2000 characters)');
  }
  const hasTargetUser = reportedUserId != null && reportedUserId !== '';
  const hasTargetRide = rideId != null && rideId !== '';
  const targetUserId = hasTargetUser ? Number(reportedUserId) : null;
  const targetRideId = hasTargetRide ? Number(rideId) : null;
  if (!targetUserId && !targetRideId) throw httpError('Choose a member or ride to report');
  if ((hasTargetUser && (!Number.isSafeInteger(targetUserId) || targetUserId < 1)) ||
      (hasTargetRide && (!Number.isSafeInteger(targetRideId) || targetRideId < 1))) {
    throw httpError('Invalid report target');
  }
  if (targetUserId === Number(reporterId)) throw httpError('You cannot report your own account');

  if (targetUserId) {
    const [users] = await db.execute("SELECT id FROM users WHERE id = ? AND status = 'active'", [targetUserId]);
    if (!users.length) throw httpError('Reported member not found', 404);
  }
  if (targetRideId) {
    const [rides] = await db.execute('SELECT id, driver_id FROM rides WHERE id = ?', [targetRideId]);
    if (!rides.length) throw httpError('Reported ride not found', 404);
    if (targetUserId) {
      const [participants] = await db.execute(
        'SELECT id FROM bookings WHERE ride_id = ? AND passenger_id = ? LIMIT 1',
        [targetRideId, targetUserId]
      );
      if (Number(rides[0].driver_id) !== targetUserId && !participants.length) {
        throw httpError('The reported member was not part of this ride', 400);
      }
    }
  }
  const [res] = await db.execute(
    `INSERT INTO reports (reporter_id, reported_user_id, ride_id, category, description)
     VALUES (?, ?, ?, ?, ?)`,
    [reporterId, targetUserId, targetRideId, category, description.trim()]
  );
  return { reportId: res.insertId, status: 'open', message: 'Report submitted to our Trust & Safety team.' };
}

module.exports = {
  getPublicLiveTrip,
  updateLiveLocation,
  createReport,
  VALID_REPORT_CATEGORIES,
};
