const db = require('../config/database');
const { resolvePlace, haversineKm } = require('../adapters/geoAdapter');
const { segmentSeatPrice } = require('./pricingService');
const { createNotification } = require('./notificationService');
const { str } = require('../utils/helpers');

function httpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function createAlert(userId, { origin, destination, travelDate = null, seats = 1, maxPrice = null }) {
  if (!str(origin, 180) || !str(destination, 180)) {
    throw httpError('Origin and destination are required for a ride alert');
  }
  const count = Number(seats) || 1;
  if (!Number.isInteger(count) || count < 1 || count > 8) throw httpError('Seats must be 1–8');
  if (travelDate && !/^\d{4}-\d{2}-\d{2}$/.test(travelDate)) throw httpError('Date must be YYYY-MM-DD');

  const orig = await resolvePlace(origin);
  const dest = await resolvePlace(destination);

  const [res] = await db.execute(
    `INSERT INTO ride_alerts (user_id, origin, origin_lat, origin_lng, destination, dest_lat, dest_lng, travel_date, seats, max_price)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      orig.name,
      orig.lat,
      orig.lng,
      dest.name,
      dest.lat,
      dest.lng,
      travelDate || null,
      count,
      maxPrice ? Number(maxPrice) : null,
    ]
  );

  const [rows] = await db.execute('SELECT * FROM ride_alerts WHERE id = ?', [res.insertId]);
  return rows[0];
}

async function listAlerts(userId) {
  const [rows] = await db.execute(
    'SELECT * FROM ride_alerts WHERE user_id = ? AND is_active = TRUE ORDER BY created_at DESC',
    [userId]
  );
  return rows;
}

async function deleteAlert(userId, alertId) {
  const [res] = await db.execute('DELETE FROM ride_alerts WHERE id = ? AND user_id = ?', [alertId, userId]);
  if (!res.affectedRows) throw httpError('Ride alert not found', 404);
  return { message: 'Ride alert removed' };
}

function matchesStop(stop, alertCity, alertLat, alertLng) {
  const city = String(stop.city_name || '').toLowerCase();
  const q = String(alertCity || '').toLowerCase();
  if (city.includes(q) || q.includes(city)) return true;
  if (alertLat != null && alertLng != null && stop.lat != null && stop.lng != null) {
    return haversineKm(alertLat, alertLng, stop.lat, stop.lng) <= 35;
  }
  return false;
}

async function notifyMatchingAlerts(rideId) {
  const [rides] = await db.execute('SELECT * FROM rides WHERE id = ?', [rideId]);
  if (!rides.length) return 0;
  const ride = rides[0];
  const [stops] = await db.execute('SELECT * FROM ride_stops WHERE ride_id = ? ORDER BY stop_order', [rideId]);
  if (stops.length < 2) return 0;

  const [alerts] = await db.execute(
    'SELECT * FROM ride_alerts WHERE is_active = TRUE AND user_id <> ?',
    [ride.driver_id]
  );

  let sent = 0;
  for (const alert of alerts) {
    if (ride.seats_available < alert.seats) continue;
    let matchedPair = null;
    for (let i = 0; i < stops.length - 1 && !matchedPair; i += 1) {
      if (!matchesStop(stops[i], alert.origin, alert.origin_lat, alert.origin_lng)) continue;
      for (let j = i + 1; j < stops.length; j += 1) {
        if (!matchesStop(stops[j], alert.destination, alert.dest_lat, alert.dest_lng)) continue;
        const segPrice = segmentSeatPrice(stops[i], stops[j], ride.price_per_seat);
        if (alert.max_price != null && segPrice > Number(alert.max_price)) continue;
        if (alert.travel_date) {
          const stopDate = new Date(stops[i].arrival_at || ride.departure_at).toISOString().slice(0, 10);
          const alertDate = alert.travel_date instanceof Date
            ? alert.travel_date.toISOString().slice(0, 10)
            : String(alert.travel_date).slice(0, 10);
          if (stopDate !== alertDate) continue;
        }
        matchedPair = { pickup: stops[i], dropoff: stops[j], price: segPrice };
        break;
      }
    }

    if (matchedPair) {
      await createNotification({
        userId: alert.user_id,
        type: 'ride_alert_match',
        title: `New ride: ${matchedPair.pickup.city_name} → ${matchedPair.dropoff.city_name}`,
        body: `A matching ride was just published from ₹${matchedPair.price} per seat.`,
        linkScreen: 'details',
        linkId: ride.id,
      });
      await db.execute('UPDATE ride_alerts SET last_notified_ride_id = ? WHERE id = ?', [ride.id, alert.id]);
      sent += 1;
    }
  }
  return sent;
}

module.exports = {
  createAlert,
  listAlerts,
  deleteAlert,
  notifyMatchingAlerts,
};
