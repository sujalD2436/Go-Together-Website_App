const crypto = require('crypto');
const db = require('../config/database');
const { getRouteAlternatives } = require('../adapters/geoAdapter');
const { estimatePricing, computeStopPrices } = require('./pricingService');
const { str, optStr, toMysqlDatetime } = require('../utils/helpers');

function httpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

let alertHook = null;
function registerAlertHook(fn) {
  alertHook = fn;
}

async function previewRoute({ origin, destination, stopovers = [], vehicleCategory = 'four_wheeler' }) {
  if (!origin || !destination) {
    throw httpError('Origin and destination are required for route preview');
  }
  const cleanStops = Array.isArray(stopovers) ? stopovers.filter(Boolean).slice(0, 5) : [];
  const waypoints = [origin, ...cleanStops, destination];
  const { resolvedWaypoints, alternatives } = await getRouteAlternatives(waypoints);

  const enriched = alternatives.map((alt) => {
    const pricing = estimatePricing(alt.distanceKm, vehicleCategory);
    const stops = computeStopPrices(alt.stops, pricing.recommendedPrice);
    return { ...alt, pricing, stops };
  });

  return { waypoints: resolvedWaypoints, alternatives: enriched };
}

async function insertRideWithStops(conn, {
  driverId,
  vehicleId,
  stops,
  departureDate,
  distanceKm,
  durationMin,
  polyline,
  routeSummary,
  seatsTotal,
  pricePerSeat,
  recommendedPrice,
  currency,
  max2InBack,
  luggageSize,
  bookingMode,
  ladiesOnly,
  notes,
}) {
  const originStop = stops[0];
  const destStop = stops[stops.length - 1];
  const arrivalDate = new Date(departureDate.getTime() + durationMin * 60 * 1000);
  const liveToken = crypto.randomBytes(16).toString('hex');

  const [res] = await conn.execute(
    `INSERT INTO rides (
      driver_id, vehicle_id, origin, origin_address, origin_lat, origin_lng,
      destination, dest_address, dest_lat, dest_lng,
      departure_at, arrival_at, distance_km, duration_min, route_polyline, route_summary,
      seats_total, seats_available, price_per_seat, recommended_price, currency,
      max_2_in_back, luggage_size, booking_mode, ladies_only, live_share_token, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      driverId,
      vehicleId || null,
      originStop.name,
      originStop.address || originStop.name,
      originStop.lat,
      originStop.lng,
      destStop.name,
      destStop.address || destStop.name,
      destStop.lat,
      destStop.lng,
      toMysqlDatetime(departureDate),
      toMysqlDatetime(arrivalDate),
      distanceKm,
      durationMin,
      JSON.stringify(polyline || []),
      optStr(routeSummary, 180),
      seatsTotal,
      seatsTotal,
      pricePerSeat,
      recommendedPrice,
      currency === 'INR' ? 'INR' : 'INR',
      max2InBack ? 1 : 0,
      luggageSize,
      bookingMode,
      ladiesOnly ? 1 : 0,
      liveToken,
      optStr(notes, 1000),
    ]
  );

  const rideId = res.insertId;
  for (let i = 0; i < stops.length; i += 1) {
    const s = stops[i];
    const stopArrival = new Date(departureDate.getTime() + Number(s.etaOffsetMin || 0) * 60 * 1000);
    await conn.execute(
      `INSERT INTO ride_stops (
        ride_id, stop_order, city_name, address, lat, lng, arrival_at, distance_from_start_km, price_from_start
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        rideId,
        i,
        s.name,
        s.address || s.name,
        s.lat,
        s.lng,
        toMysqlDatetime(stopArrival),
        Number(s.distanceFromStartKm || 0),
        Number(s.priceFromStart || 0),
      ]
    );
  }

  return { rideId, liveShareToken: liveToken };
}

function reverseStopsForReturn(stops, totalDistanceKm, totalDurationMin, totalPricePerSeat) {
  const reversed = [...stops].reverse().map((s, idx) => {
    const distFromStart = Number(Math.max(0, totalDistanceKm - Number(s.distanceFromStartKm || 0)).toFixed(2));
    const etaOffsetMin = Math.max(0, totalDurationMin - Number(s.etaOffsetMin || 0));
    return {
      ...s,
      stopOrder: idx,
      distanceFromStartKm: distFromStart,
      etaOffsetMin,
    };
  });
  return computeStopPrices(reversed, totalPricePerSeat);
}

async function publishRide(driverId, payload) {
  const {
    origin,
    destination,
    stopovers = [],
    departureAt,
    seatsTotal,
    pricePerSeat,
    currency = 'INR',
    notes = '',
    vehicleId = null,
    max2InBack = false,
    luggageSize = 'medium',
    bookingMode = 'instant',
    ladiesOnly = false,
    routeIndex = 0,
    publishReturnRide = false,
    returnDepartureAt = null,
  } = payload || {};

  const originName = typeof origin === 'string' ? origin : origin?.name;
  const destName = typeof destination === 'string' ? destination : destination?.name;
  if (!str(originName, 180) || !str(destName, 180) || originName.trim().toLowerCase() === destName.trim().toLowerCase()) {
    throw httpError('Different origin and destination are required');
  }

  const departure = new Date(departureAt);
  if (!departureAt || Number.isNaN(departure.getTime()) || departure <= new Date()) {
    throw httpError('Departure must be a future date/time');
  }

  const seats = Number(seatsTotal);
  const price = Number(pricePerSeat);
  if (!Number.isInteger(seats) || seats < 1 || seats > 8 || !Number.isFinite(price) || price < 0) {
    throw httpError('Seats must be 1–8 and price must be a valid number');
  }
  if (!['small', 'medium', 'large'].includes(luggageSize)) {
    throw httpError('Luggage size must be small, medium, or large');
  }
  if (!['instant', 'manual'].includes(bookingMode)) {
    throw httpError('Booking mode must be instant or manual');
  }

  const [profiles] = await db.execute('SELECT verification_status FROM driver_profiles WHERE user_id = ?', [driverId]);
  if (!profiles.length || profiles[0].verification_status !== 'verified') {
    throw httpError('Driver verification is required before publishing rides', 403);
  }

  let resolvedVehicleId = vehicleId ? Number(vehicleId) : null;
  let vehicleCategory = 'four_wheeler';
  if (resolvedVehicleId) {
    const [veh] = await db.execute('SELECT id, vehicle_type, seats_capacity FROM vehicles WHERE id = ? AND user_id = ?', [resolvedVehicleId, driverId]);
    if (!veh.length) throw httpError('Selected vehicle does not belong to your garage', 400);
    if (['motorcycle', 'scooter'].includes(veh[0].vehicle_type)) vehicleCategory = 'two_wheeler';
    if (seats > Number(veh[0].seats_capacity)) throw httpError('Seats exceed the selected vehicle capacity');
  } else {
    const [defVeh] = await db.execute('SELECT id, vehicle_type, seats_capacity FROM vehicles WHERE user_id = ? ORDER BY is_default DESC, id ASC LIMIT 1', [driverId]);
    if (['motorcycle', 'scooter'].includes(defVeh[0]?.vehicle_type)) vehicleCategory = 'two_wheeler';
    if (defVeh.length && seats > Number(defVeh[0].seats_capacity)) throw httpError('Seats exceed the default vehicle capacity');
    resolvedVehicleId = defVeh[0]?.id || null;
  }

  let returnDepDate = null;
  if (publishReturnRide) {
    returnDepDate = new Date(returnDepartureAt);
    if (!returnDepartureAt || Number.isNaN(returnDepDate.getTime()) || returnDepDate <= departure) {
      throw httpError('Return departure must be a valid future date/time after outbound departure');
    }
  }

  const cleanStopovers = Array.isArray(stopovers) ? stopovers.filter((s) => s && (typeof s === 'string' ? s.trim() : s.name)).slice(0, 5) : [];
  const waypoints = [origin, ...cleanStopovers, destination];
  const { alternatives } = await getRouteAlternatives(waypoints);
  const chosenRoute = alternatives[Math.min(Math.max(0, Number(routeIndex) || 0), alternatives.length - 1)];

  const pricing = estimatePricing(chosenRoute.distanceKm, vehicleCategory);
  if (price < pricing.minPrice || price > pricing.maxPrice) {
    throw httpError(
      `Cost-sharing compliance: price per seat for this ${chosenRoute.distanceKm} km route must be between ₹${pricing.minPrice} and ₹${pricing.maxPrice} (recommended ₹${pricing.recommendedPrice})`
    );
  }

  const stopsWithPrices = computeStopPrices(chosenRoute.stops, price);

  const created = await db.withTransaction(async (conn) => {
    const outbound = await insertRideWithStops(conn, {
      driverId,
      vehicleId: resolvedVehicleId,
      stops: stopsWithPrices,
      departureDate: departure,
      distanceKm: chosenRoute.distanceKm,
      durationMin: chosenRoute.durationMin,
      polyline: chosenRoute.polyline,
      routeSummary: chosenRoute.summary,
      seatsTotal: seats,
      pricePerSeat: price,
      recommendedPrice: pricing.recommendedPrice,
      currency,
      max2InBack,
      luggageSize,
      bookingMode,
      ladiesOnly,
      notes,
    });

    let returnRideId = null;
    if (publishReturnRide && returnDepDate) {
      const revStops = reverseStopsForReturn(stopsWithPrices, chosenRoute.distanceKm, chosenRoute.durationMin, price);
      const revPoly = [...(chosenRoute.polyline || [])].reverse();
      const inbound = await insertRideWithStops(conn, {
        driverId,
        vehicleId: resolvedVehicleId,
        stops: revStops,
        departureDate: returnDepDate,
        distanceKm: chosenRoute.distanceKm,
        durationMin: chosenRoute.durationMin,
        polyline: revPoly,
        routeSummary: `Return · ${chosenRoute.summary}`,
        seatsTotal: seats,
        pricePerSeat: price,
        recommendedPrice: pricing.recommendedPrice,
        currency,
        max2InBack,
        luggageSize,
        bookingMode,
        ladiesOnly,
        notes,
      });
      returnRideId = inbound.rideId;
      await conn.execute('UPDATE rides SET return_ride_id = ? WHERE id = ?', [returnRideId, outbound.rideId]);
      await conn.execute('UPDATE rides SET return_ride_id = ? WHERE id = ?', [outbound.rideId, returnRideId]);
    }

    return { id: outbound.rideId, returnRideId, liveShareToken: outbound.liveShareToken };
  });

  if (alertHook) {
    Promise.resolve(alertHook(created.id)).catch((err) => console.error('Ride alert hook failed:', err.message));
    if (created.returnRideId) {
      Promise.resolve(alertHook(created.returnRideId)).catch((err) => console.error('Return ride alert hook failed:', err.message));
    }
  }

  return {
    id: created.id,
    returnRideId: created.returnRideId,
    liveShareToken: created.liveShareToken,
    pricing,
    stops: stopsWithPrices,
    message: created.returnRideId ? 'Outbound and return rides published!' : 'Ride published',
  };
}

async function getMyPublishedRides(driverId) {
  const [rides] = await db.execute(
    `SELECT r.*, v.make AS vehicle_make, v.model AS vehicle_model, v.color AS vehicle_color, v.license_plate AS vehicle_plate
     FROM rides r
     LEFT JOIN vehicles v ON v.id = r.vehicle_id
     WHERE r.driver_id = ?
     ORDER BY r.departure_at DESC LIMIT 100`,
    [driverId]
  );

  if (!rides.length) return [];
  const rideIds = rides.map((r) => r.id);
  const placeholders = rideIds.map(() => '?').join(',');

  const [stops] = await db.execute(
    `SELECT * FROM ride_stops WHERE ride_id IN (${placeholders}) ORDER BY ride_id, stop_order`,
    rideIds
  );
  const [bookings] = await db.execute(
    `SELECT b.*, COALESCE(b.recipient_name, u.name) AS passenger_name, u.avatar_url AS passenger_avatar, u.rating_avg AS passenger_rating,
            u.email_verified AS passenger_email_verified, u.phone_verified AS passenger_phone_verified, u.gov_id_status AS passenger_gov_id
     FROM bookings b JOIN users u ON u.id = b.passenger_id
     WHERE b.ride_id IN (${placeholders})
     ORDER BY b.created_at DESC`,
    rideIds
  );

  const stopsByRide = new Map();
  for (const s of stops) {
    if (!stopsByRide.has(s.ride_id)) stopsByRide.set(s.ride_id, []);
    stopsByRide.get(s.ride_id).push(s);
  }
  const bookingsByRide = new Map();
  for (const b of bookings) {
    if (!bookingsByRide.has(b.ride_id)) bookingsByRide.set(b.ride_id, []);
    bookingsByRide.get(b.ride_id).push(b);
  }

  return rides.map((r) => ({
    ...r,
    max_2_in_back: Boolean(r.max_2_in_back),
    ladies_only: Boolean(r.ladies_only),
    stops: stopsByRide.get(r.id) || [],
    bookings: bookingsByRide.get(r.id) || [],
  }));
}

module.exports = {
  previewRoute,
  publishRide,
  getMyPublishedRides,
  registerAlertHook,
};
