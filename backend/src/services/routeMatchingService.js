const db = require('../config/database');
const { haversineKm, resolvePlace } = require('../adapters/geoAdapter');
const { segmentSeatPrice } = require('./pricingService');
const { computeSegmentAvailableSeats } = require('./segmentService');

function proximityTier(km) {
  if (km == null) return 'exact';
  if (km <= 5) return 'close';
  if (km <= 15) return 'nearby';
  return 'far';
}

function matchesCityOrRadius(stop, queryText, queryCoords, radiusKm) {
  if (!queryText && !queryCoords) return { matched: true, distanceKm: 0 };
  const textLower = String(queryText || '').trim().toLowerCase();
  const stopCity = String(stop.city_name || '').toLowerCase();
  const stopAddr = String(stop.address || '').toLowerCase();

  let distKm = null;
  if (queryCoords && stop.lat != null && stop.lng != null) {
    distKm = Number(haversineKm(queryCoords.lat, queryCoords.lng, stop.lat, stop.lng).toFixed(1));
  }

  const textMatch = textLower && (stopCity.includes(textLower) || textLower.includes(stopCity) || stopAddr.includes(textLower));
  if (textMatch) {
    return { matched: true, distanceKm: distKm ?? 0 };
  }
  if (distKm != null && distKm <= radiusKm) {
    return { matched: true, distanceKm: distKm };
  }
  return { matched: false, distanceKm: distKm };
}

function getTimeSlot(dateVal) {
  const d = new Date(dateVal);
  const hour = d.getHours();
  if (hour < 6) return 'before_06';
  if (hour < 12) return '06_12';
  if (hour < 18) return '12_18';
  return 'after_18';
}

async function searchRides(params = {}) {
  const {
    origin = '',
    originLat,
    originLng,
    destination = '',
    destLat,
    destLng,
    date = '',
    seats = '1',
    vehicleCategory = '',
    radiusKm = '35',
    sortBy = 'earliest',
    timeSlots = '',
    verifiedOnly = 'false',
    instantOnly = 'false',
    max2InBack = 'false',
    smokingAllowed = 'false',
    petsAllowed = 'false',
    ladiesOnly = 'false',
  } = params;

  if (vehicleCategory && !['two_wheeler', 'four_wheeler'].includes(vehicleCategory)) {
    const err = new Error('Choose a valid vehicle category');
    err.status = 400;
    throw err;
  }

  const requestedSeats = Number(seats);
  if (!Number.isInteger(requestedSeats) || requestedSeats < 1 || requestedSeats > 8) {
    const err = new Error('Seats must be 1–8');
    err.status = 400;
    throw err;
  }

  const radius = Math.min(100, Math.max(5, Number(radiusKm) || 35));
  const originText = String(origin || '').trim();
  const destText = String(destination || '').trim();

  let originCoords = null;
  if (originLat != null && originLng != null && originLat !== '' && originLng !== '' &&
      Number.isFinite(Number(originLat)) && Number.isFinite(Number(originLng))) {
    originCoords = { lat: Number(originLat), lng: Number(originLng) };
  } else if (originText) {
    try {
      const resolved = await resolvePlace(originText);
      originCoords = { lat: resolved.lat, lng: resolved.lng };
    } catch {
      // Text matching remains available when the location provider is offline.
    }
  }

  let destCoords = null;
  if (destLat != null && destLng != null && destLat !== '' && destLng !== '' &&
      Number.isFinite(Number(destLat)) && Number.isFinite(Number(destLng))) {
    destCoords = { lat: Number(destLat), lng: Number(destLng) };
  } else if (destText) {
    try {
      const resolved = await resolvePlace(destText);
      destCoords = { lat: resolved.lat, lng: resolved.lng };
    } catch {
      // Text matching remains available when the location provider is offline.
    }
  }

  const [rides] = await db.execute(
    `SELECT r.*, u.name AS driver_name, u.avatar_url AS driver_avatar, u.rating_avg AS driver_rating,
            u.rating_count AS driver_rating_count, u.completed_rides_count AS driver_completed_rides,
            u.email_verified, u.phone_verified, u.gov_id_status, u.chattiness,
            u.pref_music, u.pref_smoking, u.pref_pets,
            dp.verification_status AS driver_verification_status,
            v.make AS vehicle_make, v.model AS vehicle_model, v.color AS vehicle_color, v.vehicle_type
     FROM rides r
     JOIN users u ON u.id = r.driver_id
     LEFT JOIN driver_profiles dp ON dp.user_id = r.driver_id
     LEFT JOIN vehicles v ON v.id = r.vehicle_id
     WHERE r.status = 'published' AND r.departure_at > UTC_TIMESTAMP()
     ORDER BY r.departure_at ASC LIMIT 250`
  );

  if (!rides.length) return { rides: [], total: 0 };

  const rideIds = rides.map((r) => r.id);
  const ph = rideIds.map(() => '?').join(',');

  const [stopsRows] = await db.execute(
    `SELECT * FROM ride_stops WHERE ride_id IN (${ph}) ORDER BY ride_id, stop_order`,
    rideIds
  );
  const [bookingRows] = await db.execute(
    `SELECT id, ride_id, seats, pickup_stop_order, dropoff_stop_order, status, approval_expires_at
     FROM bookings WHERE ride_id IN (${ph}) AND status IN ('confirmed', 'pending_approval')`,
    rideIds
  );

  const stopsByRide = new Map();
  for (const s of stopsRows) {
    if (!stopsByRide.has(s.ride_id)) stopsByRide.set(s.ride_id, []);
    stopsByRide.get(s.ride_id).push(s);
  }
  const bookingsByRide = new Map();
  for (const b of bookingRows) {
    if (!bookingsByRide.has(b.ride_id)) bookingsByRide.set(b.ride_id, []);
    bookingsByRide.get(b.ride_id).push(b);
  }

  const activeSlots = String(timeSlots || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const wantVerified = verifiedOnly === 'true' || verifiedOnly === true;
  const wantInstant = instantOnly === 'true' || instantOnly === true;
  const wantMax2 = max2InBack === 'true' || max2InBack === true;
  const wantSmoking = smokingAllowed === 'true' || smokingAllowed === true;
  const wantPets = petsAllowed === 'true' || petsAllowed === true;
  const wantLadies = ladiesOnly === 'true' || ladiesOnly === true;

  const matched = [];

  for (const ride of rides) {
    const category = !ride.vehicle_type ? null : ['motorcycle', 'scooter'].includes(ride.vehicle_type) ? 'two_wheeler' : 'four_wheeler';
    if (vehicleCategory && category !== vehicleCategory) continue;
    let stops = stopsByRide.get(ride.id);
    if (!stops || stops.length < 2) {
      stops = [
        { stop_order: 0, city_name: ride.origin, address: ride.origin_address || ride.origin, lat: ride.origin_lat ?? null, lng: ride.origin_lng ?? null, arrival_at: ride.departure_at, distance_from_start_km: 0, price_from_start: 0 },
        { stop_order: 1, city_name: ride.destination, address: ride.dest_address || ride.destination, lat: ride.dest_lat ?? null, lng: ride.dest_lng ?? null, arrival_at: ride.arrival_at || ride.departure_at, distance_from_start_km: ride.distance_km || 0, price_from_start: ride.price_per_seat },
      ];
    }

    // Find best ordered stop pair (i < j)
    let bestPair = null;
    for (let i = 0; i < stops.length - 1; i += 1) {
      const mOrig = matchesCityOrRadius(stops[i], originText, originCoords, radius);
      if (!mOrig.matched) continue;
      for (let j = i + 1; j < stops.length; j += 1) {
        const mDest = matchesCityOrRadius(stops[j], destText, destCoords, radius);
        if (!mDest.matched) continue;
        // Prefer exact city match / lowest combined walk distance
        const score = (mOrig.distanceKm || 0) + (mDest.distanceKm || 0);
        if (!bestPair || score < bestPair.score) {
          bestPair = { i, j, originWalkKm: mOrig.distanceKm ?? 0, destWalkKm: mDest.distanceKm ?? 0, score };
        }
      }
    }

    if (!bestPair) continue;

    const pickupStop = stops[bestPair.i];
    const dropoffStop = stops[bestPair.j];

    // Date filter against pickup stop departure date
    const segDepAt = pickupStop.arrival_at || ride.departure_at;
    if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const depIsoDate = new Date(segDepAt).toISOString().slice(0, 10);
      if (depIsoDate !== date) continue;
    }

    // Segment seat availability
    const activeBookings = bookingsByRide.get(ride.id) || [];
    const segSeatsAvailable = computeSegmentAvailableSeats(
      ride.seats_total,
      activeBookings,
      pickupStop.stop_order,
      dropoffStop.stop_order
    );
    if (segSeatsAvailable < requestedSeats) continue;

    // Driver verification & preference filters
    const isDriverVerified = ride.gov_id_status === 'verified' || (ride.driver_verification_status === 'verified' && (ride.phone_verified || ride.email_verified));
    if (wantVerified && !isDriverVerified) continue;
    if (wantInstant && ride.booking_mode !== 'instant') continue;
    if (wantMax2 && !ride.max_2_in_back) continue;
    if (wantSmoking && ride.pref_smoking === 'no') continue;
    if (wantPets && ride.pref_pets === 'no') continue;
    if (wantLadies && !ride.ladies_only) continue;

    if (activeSlots.length && !activeSlots.includes(getTimeSlot(segDepAt))) continue;

    const segArrivalAt = dropoffStop.arrival_at || ride.arrival_at || segDepAt;
    const segDurationMin = Math.max(
      15,
      Math.round((new Date(segArrivalAt).getTime() - new Date(segDepAt).getTime()) / 60000) || Number(ride.duration_min || 120)
    );
    const segPrice = segmentSeatPrice(pickupStop, dropoffStop, ride.price_per_seat);

    matched.push({
      id: ride.id,
      driver_id: ride.driver_id,
      driver_name: ride.driver_name,
      driver_avatar: ride.driver_avatar,
      driver_rating: Number(ride.driver_rating || 0),
      driver_rating_count: Number(ride.driver_rating_count || 0),
      driver_verified: Boolean(isDriverVerified),
      chattiness: ride.chattiness,
      pref_music: ride.pref_music,
      pref_smoking: ride.pref_smoking,
      pref_pets: ride.pref_pets,
      origin: pickupStop.city_name,
      destination: dropoffStop.city_name,
      full_origin: ride.origin,
      full_destination: ride.destination,
      is_stopover_match: pickupStop.stop_order > 0 || dropoffStop.stop_order < stops.length - 1,
      pickup_stop_order: pickupStop.stop_order,
      dropoff_stop_order: dropoffStop.stop_order,
      pickup_address: pickupStop.address,
      dropoff_address: dropoffStop.address,
      origin_walk_km: bestPair.originWalkKm,
      dest_walk_km: bestPair.destWalkKm,
      origin_proximity: proximityTier(bestPair.originWalkKm),
      dest_proximity: proximityTier(bestPair.destWalkKm),
      departure_at: segDepAt,
      arrival_at: segArrivalAt,
      duration_min: segDurationMin,
      seats_available: segSeatsAvailable,
      seats_total: ride.seats_total,
      price_per_seat: segPrice,
      currency: ride.currency,
      max_2_in_back: Boolean(ride.max_2_in_back),
      luggage_size: ride.luggage_size,
      booking_mode: ride.booking_mode,
      ladies_only: Boolean(ride.ladies_only),
      vehicle_make: ride.vehicle_make,
      vehicle_model: ride.vehicle_model,
      vehicle_color: ride.vehicle_color,
      vehicle_type: ride.vehicle_type,
      vehicle_category: category,
      stops,
      notes: ride.notes,
    });
  }

  matched.sort((a, b) => {
    if (sortBy === 'lowest_price') return a.price_per_seat - b.price_per_seat;
    if (sortBy === 'closest_departure') return a.origin_walk_km - b.origin_walk_km;
    if (sortBy === 'closest_arrival') return a.dest_walk_km - b.dest_walk_km;
    if (sortBy === 'shortest') return a.duration_min - b.duration_min;
    return new Date(a.departure_at).getTime() - new Date(b.departure_at).getTime();
  });

  return { rides: matched, total: matched.length };
}

module.exports = { searchRides };
