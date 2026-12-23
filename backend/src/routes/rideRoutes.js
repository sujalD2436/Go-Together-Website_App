const express = require('express');
const db = require('../config/database');
const { auth, allow } = require('../middleware/auth');
const { asyncRoute } = require('../utils/helpers');
const rideService = require('../services/rideService');
const { estimatePricing } = require('../services/pricingService');
const routeMatchingService = require('../services/routeMatchingService');
const { computeSegmentAvailableSeats } = require('../services/segmentService');
const bookingService = require('../services/bookingService');
const paymentService = require('../services/paymentService');

const router = express.Router();

router.get('/pricing-estimate', asyncRoute(async (req, res) => {
  const distanceKm = Number(req.query.distanceKm || 50);
  res.json({ pricing: estimatePricing(distanceKm, req.query.vehicleCategory) });
}));

router.post('/route-preview', asyncRoute(async (req, res) => {
  const result = await rideService.previewRoute(req.body || {});
  res.json(result);
}));

router.get('/my', auth, allow('passenger', 'driver'), asyncRoute(async (req, res) => {
  const rides = await rideService.getMyPublishedRides(req.user.id);
  res.json({ rides });
}));

router.post('/', auth, allow('passenger', 'driver'), asyncRoute(async (req, res) => {
  const result = await rideService.publishRide(req.user.id, req.body || {});
  res.status(201).json(result);
}));

router.get('/search', asyncRoute(async (req, res) => {
  const result = await routeMatchingService.searchRides(req.query || {});
  res.json(result);
}));

router.get('/:id', asyncRoute(async (req, res) => {
  const [rows] = await db.execute(
    `SELECT r.*, u.name AS driver_name, u.avatar_url AS driver_avatar, u.bio AS driver_bio,
            u.rating_avg AS driver_rating, u.rating_count AS driver_rating_count,
            u.completed_rides_count AS driver_completed_rides, u.reliability_score AS driver_reliability,
            u.chattiness, u.pref_music, u.pref_smoking, u.pref_pets,
            u.email_verified, u.phone_verified, u.gov_id_status, u.created_at AS driver_member_since,
            dp.verification_status AS driver_verification_status,
            v.make AS vehicle_make, v.model AS vehicle_model, v.year AS vehicle_year,
            v.color AS vehicle_color, v.license_plate AS vehicle_plate, v.vehicle_type, v.comfort_features
     FROM rides r
     JOIN users u ON u.id = r.driver_id
     LEFT JOIN driver_profiles dp ON dp.user_id = r.driver_id
     LEFT JOIN vehicles v ON v.id = r.vehicle_id
     WHERE r.id = ?`,
    [req.params.id]
  );
  if (!rows.length) return res.status(404).json({ error: 'Ride not found' });
  const ride = rows[0];
  // The live share token is a bearer secret. Keep the public ride detail API
  // from disclosing it; booked passengers receive their link from /bookings/my.
  const {
    live_share_token: _liveShareToken,
    current_lat: _currentLat,
    current_lng: _currentLng,
    last_location_at: _lastLocationAt,
    ...publicRide
  } = ride;
  const [stops] = await db.execute(
    `SELECT * FROM ride_stops WHERE ride_id = ? ORDER BY stop_order`,
    [req.params.id]
  );
  const [bookings] = await db.execute(
    `SELECT b.id, b.passenger_id, b.pickup_stop_order, b.dropoff_stop_order, b.pickup_name, b.dropoff_name,
            b.seats, b.status, b.approval_expires_at,
            u.name AS passenger_name, u.avatar_url AS passenger_avatar, u.rating_avg AS passenger_rating,
            u.email_verified, u.phone_verified, u.gov_id_status
     FROM bookings b JOIN users u ON u.id = b.passenger_id
     WHERE b.ride_id = ? AND b.status IN ('confirmed', 'pending_approval')`,
    [req.params.id]
  );

  const pickupOrder = req.query.pickupOrder != null ? Number(req.query.pickupOrder) : 0;
  const dropoffOrder = req.query.dropoffOrder != null ? Number(req.query.dropoffOrder) : Math.max(1, stops.length - 1);
  const segmentSeatsAvailable = computeSegmentAvailableSeats(ride.seats_total, bookings, pickupOrder, dropoffOrder);

  const coPassengers = bookings
    .filter((b) => b.status === 'confirmed')
    .map((b) => ({
      passenger_id: b.passenger_id,
      name: b.passenger_name,
      avatar_url: b.passenger_avatar,
      rating_avg: Number(b.passenger_rating || 0),
      verified: b.gov_id_status === 'verified' || Boolean(b.phone_verified || b.email_verified),
      seats: b.seats,
      pickup_name: b.pickup_name,
      dropoff_name: b.dropoff_name,
    }));

  res.json({
    ride: {
      ...publicRide,
      max_2_in_back: Boolean(ride.max_2_in_back),
      ladies_only: Boolean(ride.ladies_only),
      segment_seats_available: segmentSeatsAvailable,
      stops,
      co_passengers: coPassengers,
    },
  });
}));

router.post('/:id/cancel', auth, allow('passenger', 'driver'), asyncRoute(async (req, res) => {
  const result = await bookingService.cancelRide(req.user.id, Number(req.params.id), req.body || {});
  res.json(result);
}));

router.post('/:id/start', auth, allow('passenger', 'driver'), asyncRoute(async (req, res) => {
  const result = await paymentService.startRide(req.user.id, Number(req.params.id));
  res.json(result);
}));

router.post('/:id/complete', auth, allow('passenger', 'driver'), asyncRoute(async (req, res) => {
  const result = await paymentService.completeRide(req.user.id, Number(req.params.id));
  res.json(result);
}));

module.exports = router;
