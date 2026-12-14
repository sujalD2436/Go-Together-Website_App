const crypto = require('crypto');
const db = require('../config/database');
const { segmentSeatPrice, calculatePlatformFee } = require('./pricingService');
const { computeSegmentAvailableSeats } = require('./segmentService');
const { createNotification } = require('./notificationService');
const { optStr, toMysqlDatetime } = require('../utils/helpers');

function httpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

const VALID_PAYMENT_METHODS = ['cash', 'direct', 'card', 'upi', 'wallet'];

async function recomputeRideMinSeats(conn, rideId, seatsTotal) {
  const [stops] = await conn.execute(
    'SELECT stop_order FROM ride_stops WHERE ride_id = ? ORDER BY stop_order',
    [rideId]
  );
  const [bookings] = await conn.execute(
    `SELECT seats, pickup_stop_order, dropoff_stop_order, status, approval_expires_at
     FROM bookings WHERE ride_id = ? AND status IN ('confirmed', 'pending_approval')`,
    [rideId]
  );
  const lastOrder = stops.length >= 2 ? stops[stops.length - 1].stop_order : 1;
  let minAvail = seatsTotal;
  for (let leg = 0; leg < lastOrder; leg += 1) {
    const legAvail = computeSegmentAvailableSeats(seatsTotal, bookings, leg, leg + 1);
    if (legAvail < minAvail) minAvail = legAvail;
  }
  await conn.execute('UPDATE rides SET seats_available = ? WHERE id = ?', [minAvail, rideId]);
  return minAvail;
}

async function expireStaleApprovals(conn, rideId) {
  const [stale] = await conn.execute(
    `SELECT id, passenger_id FROM bookings
     WHERE ride_id = ? AND status = 'pending_approval' AND approval_expires_at <= UTC_TIMESTAMP()`,
    [rideId]
  );
  if (stale.length) {
    await conn.execute(
      `UPDATE bookings SET status = 'expired' WHERE ride_id = ? AND status = 'pending_approval' AND approval_expires_at <= UTC_TIMESTAMP()`,
      [rideId]
    );
  }
}

async function createBooking(passengerId, payload) {
  const rideId = Number(payload?.rideId);
  const seats = Number(payload?.seats);
  const paymentMethod = payload?.paymentMethod || 'cash';
  const promoCodeInput = payload?.promoCode ? String(payload.promoCode).trim().toUpperCase() : null;

  if (!Number.isInteger(rideId) || rideId < 1 || !Number.isInteger(seats) || seats < 1 || seats > 8) {
    throw httpError('Valid rideId and seats (1–8) are required');
  }
  if (!VALID_PAYMENT_METHODS.includes(paymentMethod)) {
    throw httpError('Invalid payment method');
  }

  const outcome = await db.withTransaction(async (conn) => {
    const [rides] = await conn.execute("SELECT * FROM rides WHERE id = ? AND status = 'published' FOR UPDATE", [rideId]);
    if (!rides.length) throw httpError('Ride unavailable', 404);
    const ride = rides[0];

    if (Number(ride.driver_id) === Number(passengerId)) {
      throw httpError('You cannot book your own ride', 400);
    }

    const [paxRows] = await conn.execute('SELECT id, name, gender, wallet_balance FROM users WHERE id = ? FOR UPDATE', [passengerId]);
    const passenger = paxRows[0];
    if (ride.ladies_only && passenger.gender !== 'female') {
      throw httpError('This ride is Ladies-Only. Update your profile gender or choose another ride.', 403);
    }

    const [stops] = await conn.execute('SELECT * FROM ride_stops WHERE ride_id = ? ORDER BY stop_order', [rideId]);
    const lastOrder = stops.length >= 2 ? stops[stops.length - 1].stop_order : 1;
    const pickupOrder = payload?.pickupStopOrder != null ? Number(payload.pickupStopOrder) : 0;
    const dropoffOrder = payload?.dropoffStopOrder != null ? Number(payload.dropoffStopOrder) : lastOrder;

    if (!Number.isInteger(pickupOrder) || !Number.isInteger(dropoffOrder) || pickupOrder < 0 || dropoffOrder > lastOrder || pickupOrder >= dropoffOrder) {
      throw httpError('Invalid pickup and drop-off stopovers for this ride');
    }

    const pickupStop = stops.find((s) => s.stop_order === pickupOrder) || { city_name: ride.origin, arrival_at: ride.departure_at, price_from_start: 0 };
    const dropoffStop = stops.find((s) => s.stop_order === dropoffOrder) || { city_name: ride.destination, arrival_at: ride.arrival_at, price_from_start: ride.price_per_seat };

    const segDeparture = new Date(pickupStop.arrival_at || ride.departure_at);
    if (segDeparture <= new Date()) {
      throw httpError('Ride segment has already departed', 409);
    }

    await expireStaleApprovals(conn, rideId);

    const [activeBookings] = await conn.execute(
      `SELECT id, seats, pickup_stop_order, dropoff_stop_order, status, approval_expires_at
       FROM bookings WHERE ride_id = ? AND status IN ('confirmed', 'pending_approval') FOR UPDATE`,
      [rideId]
    );

    const avail = computeSegmentAvailableSeats(ride.seats_total, activeBookings, pickupOrder, dropoffOrder);
    if (avail < seats) {
      throw httpError(`Only ${avail} seat(s) available for ${pickupStop.city_name} → ${dropoffStop.city_name}`, 409);
    }

    const unitPrice = segmentSeatPrice(pickupStop, dropoffStop, ride.price_per_seat);
    const subtotal = unitPrice * seats;
    const isOnline = ['card', 'upi', 'wallet'].includes(paymentMethod);
    const serviceFee = isOnline ? calculatePlatformFee(subtotal) : 0;

    let discountAmount = 0;
    let appliedPromo = null;
    if (promoCodeInput && isOnline) {
      const [promos] = await conn.execute(
        `SELECT * FROM promo_codes WHERE code = ? AND is_active = TRUE FOR UPDATE`,
        [promoCodeInput]
      );
      if (!promos.length) throw httpError('Invalid or inactive promo code');
      const p = promos[0];
      if (p.expires_at && new Date(p.expires_at) <= new Date()) throw httpError('Promo code has expired');
      if (p.usage_limit != null && p.used_count >= p.usage_limit) throw httpError('Promo code usage limit reached');
      if (subtotal < Number(p.min_order || 0)) throw httpError(`Minimum order of ₹${p.min_order} required for this promo code`);

      discountAmount = p.discount_type === 'percent'
        ? Math.round((subtotal * Number(p.discount_value)) / 100)
        : Math.round(Number(p.discount_value));
      if (p.max_discount != null) discountAmount = Math.min(discountAmount, Number(p.max_discount));
      discountAmount = Math.min(discountAmount, subtotal);
      appliedPromo = p.code;
      await conn.execute('UPDATE promo_codes SET used_count = used_count + 1 WHERE id = ?', [p.id]);
    }

    const totalPrice = Math.max(0, subtotal + serviceFee - discountAmount);

    if (paymentMethod === 'wallet' && Number(passenger.wallet_balance) < totalPrice) {
      throw httpError(`Insufficient wallet balance (₹${passenger.wallet_balance} available, ₹${totalPrice} required)`, 402);
    }

    const isInstant = ride.booking_mode !== 'manual';
    const bookingStatus = isInstant ? 'confirmed' : 'pending_approval';
    const approvalExpiresAt = isInstant
      ? null
      : toMysqlDatetime(new Date(Math.min(segDeparture.getTime() - 15 * 60 * 1000, Date.now() + 6 * 3600 * 1000)));
    const rideStartPin = isInstant ? String(crypto.randomInt(1000, 9999)) : null;
    const paymentStatus = isOnline ? 'escrow_held' : 'unpaid';

    const [ins] = await conn.execute(
      `INSERT INTO bookings (
        ride_id, passenger_id, pickup_stop_order, dropoff_stop_order, pickup_name, dropoff_name,
        seats, seat_price_subtotal, service_fee, discount_amount, promo_code, total_price,
        payment_method, payment_status, status, approval_expires_at, ride_start_pin
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        rideId,
        passengerId,
        pickupOrder,
        dropoffOrder,
        pickupStop.city_name,
        dropoffStop.city_name,
        seats,
        subtotal,
        serviceFee,
        discountAmount,
        appliedPromo,
        totalPrice,
        paymentMethod,
        paymentStatus,
        bookingStatus,
        approvalExpiresAt,
        rideStartPin,
      ]
    );
    const bookingId = ins.insertId;

    if (isOnline && totalPrice > 0) {
      if (paymentMethod === 'wallet') {
        await conn.execute('UPDATE users SET wallet_balance = wallet_balance - ? WHERE id = ?', [totalPrice, passengerId]);
      }
      const receiptNo = `GT-${new Date().getFullYear()}-${String(bookingId).padStart(6, '0')}`;
      await conn.execute(
        `INSERT INTO transactions (user_id, booking_id, ride_id, type, amount, gateway, gateway_ref, status, description, receipt_number)
         VALUES (?, ?, ?, 'escrow_hold', ?, ?, ?, 'completed', ?, ?)`,
        [
          passengerId,
          bookingId,
          rideId,
          totalPrice,
          paymentMethod === 'wallet' ? 'wallet' : 'sandbox_gateway',
          `PAY-${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
          `Escrow hold for ${pickupStop.city_name} → ${dropoffStop.city_name} (${seats} seat${seats > 1 ? 's' : ''})`,
          receiptNo,
        ]
      );
    }

    await recomputeRideMinSeats(conn, rideId, ride.seats_total);

    return {
      bookingId,
      rideId,
      driverId: ride.driver_id,
      passengerName: passenger.name,
      pickupName: pickupStop.city_name,
      dropoffName: dropoffStop.city_name,
      seats,
      subtotal,
      serviceFee,
      discountAmount,
      promoCode: appliedPromo,
      totalPrice,
      paymentMethod,
      paymentStatus,
      status: bookingStatus,
      approvalExpiresAt,
      rideStartPin,
    };
  });

  await createNotification({
    userId: outcome.driverId,
    type: outcome.status === 'confirmed' ? 'booking_confirmed' : 'booking_request',
    title:
      outcome.status === 'confirmed'
        ? `New seat booked: ${outcome.pickupName} → ${outcome.dropoffName}`
        : `Booking request from ${outcome.passengerName}`,
    body:
      outcome.status === 'confirmed'
        ? `${outcome.passengerName} booked ${outcome.seats} seat(s).`
        : `${outcome.passengerName} requested ${outcome.seats} seat(s) for ${outcome.pickupName} → ${outcome.dropoffName}. Please approve or decline.`,
    linkScreen: 'trips',
    linkId: outcome.bookingId,
  });

  return outcome;
}

async function respondToBooking(driverId, bookingId, { action }) {
  if (!['accept', 'decline'].includes(action)) {
    throw httpError('Action must be accept or decline');
  }

  const res = await db.withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      `SELECT b.*, r.driver_id, r.seats_total, r.departure_at
       FROM bookings b JOIN rides r ON r.id = b.ride_id
       WHERE b.id = ? FOR UPDATE`,
      [bookingId]
    );
    if (!rows.length) throw httpError('Booking not found', 404);
    const b = rows[0];
    if (Number(b.driver_id) !== Number(driverId)) throw httpError('Only the ride driver can respond', 403);
    if (b.status !== 'pending_approval') throw httpError(`Booking is already ${b.status}`, 409);

    if (b.approval_expires_at && new Date(b.approval_expires_at) <= new Date()) {
      await conn.execute("UPDATE bookings SET status = 'expired' WHERE id = ?", [b.id]);
      await recomputeRideMinSeats(conn, b.ride_id, b.seats_total);
      throw httpError('Booking request has expired', 409);
    }

    if (action === 'accept') {
      const pin = String(crypto.randomInt(1000, 9999));
      await conn.execute(
        "UPDATE bookings SET status = 'confirmed', ride_start_pin = ? WHERE id = ?",
        [pin, b.id]
      );
      return { status: 'confirmed', pin, passengerId: b.passenger_id, pickup: b.pickup_name, dropoff: b.dropoff_name };
    }

    // Decline: release seats & refund if online escrow held
    let newPaymentStatus = b.payment_status;
    if (b.payment_status === 'escrow_held' && Number(b.total_price) > 0) {
      newPaymentStatus = 'refunded';
      await conn.execute('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?', [b.total_price, b.passenger_id]);
      await conn.execute(
        `INSERT INTO transactions (user_id, booking_id, ride_id, type, amount, gateway, status, description)
         VALUES (?, ?, ?, 'refund', ?, 'wallet', 'completed', ?)`,
        [b.passenger_id, b.id, b.ride_id, b.total_price, `Full refund: driver declined booking #${b.id}`]
      );
    }
    await conn.execute(
      "UPDATE bookings SET status = 'declined', payment_status = ?, refund_amount = ? WHERE id = ?",
      [newPaymentStatus, newPaymentStatus === 'refunded' ? b.total_price : 0, b.id]
    );
    await recomputeRideMinSeats(conn, b.ride_id, b.seats_total);
    return { status: 'declined', passengerId: b.passenger_id, pickup: b.pickup_name, dropoff: b.dropoff_name };
  });

  await createNotification({
    userId: res.passengerId,
    type: `booking_${res.status}`,
    title: res.status === 'confirmed' ? 'Booking approved!' : 'Booking request declined',
    body:
      res.status === 'confirmed'
        ? `Your ride ${res.pickup} → ${res.dropoff} is confirmed! Ride Start PIN: ${res.pin}`
        : `The driver declined your request for ${res.pickup} → ${res.dropoff}. Any payment has been refunded to your wallet.`,
    linkScreen: 'trips',
    linkId: bookingId,
  });

  return res;
}

async function cancelBooking(userId, bookingId, { reason = '' } = {}) {
  const outcome = await db.withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      `SELECT b.*, r.driver_id, r.seats_total, r.departure_at, r.origin, r.destination
       FROM bookings b JOIN rides r ON r.id = b.ride_id
       WHERE b.id = ? FOR UPDATE`,
      [bookingId]
    );
    if (!rows.length) throw httpError('Booking not found', 404);
    const b = rows[0];

    const isDriver = Number(b.driver_id) === Number(userId);
    const isPassenger = Number(b.passenger_id) === Number(userId);
    if (!isDriver && !isPassenger) throw httpError('Not your booking', 403);
    if (!['confirmed', 'pending_approval'].includes(b.status)) {
      throw httpError('Booking is not active', 409);
    }
    if (new Date(b.departure_at) <= new Date()) {
      throw httpError('Cannot cancel after departure', 400);
    }

    const hoursBefore = (new Date(b.departure_at).getTime() - Date.now()) / 3600000;
    let refundAmount = 0;
    const isPaidEscrow = ['escrow_held', 'paid'].includes(b.payment_status) && Number(b.total_price) > 0;

    if (isDriver || b.status === 'pending_approval' || hoursBefore > 24) {
      refundAmount = isPaidEscrow ? Number(b.total_price) : 0;
    } else {
      // < 24h passenger cancellation: 50% of seat subtotal refunded, service fee retained
      refundAmount = isPaidEscrow ? Math.round(Number(b.seat_price_subtotal || b.total_price) * 0.5) : 0;
    }

    let newPaymentStatus = b.payment_status;
    if (isPaidEscrow && refundAmount > 0) {
      newPaymentStatus = refundAmount >= Number(b.total_price) ? 'refunded' : 'partially_refunded';
      await conn.execute('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?', [refundAmount, b.passenger_id]);
      await conn.execute(
        `INSERT INTO transactions (user_id, booking_id, ride_id, type, amount, gateway, status, description)
         VALUES (?, ?, ?, 'refund', ?, 'wallet', 'completed', ?)`,
        [
          b.passenger_id,
          b.id,
          b.ride_id,
          refundAmount,
          `Cancellation refund (${isDriver ? 'driver cancelled' : hoursBefore > 24 ? '>24h 100%' : '<24h 50%'}) for booking #${b.id}`,
        ]
      );
    }

    await conn.execute(
      `UPDATE bookings SET status = 'cancelled', cancelled_at = UTC_TIMESTAMP(), cancelled_by = ?,
       refund_amount = ?, payment_status = ?, cancellation_reason = ? WHERE id = ?`,
      [isDriver ? 'driver' : 'passenger', refundAmount, newPaymentStatus, optStr(reason, 500), b.id]
    );

    if (isDriver) {
      const penalty = hoursBefore < 24 ? 10 : 5;
      await conn.execute(
        `UPDATE users SET driver_cancellation_count = driver_cancellation_count + 1,
         reliability_score = GREATEST(0, reliability_score - ?) WHERE id = ?`,
        [penalty, b.driver_id]
      );
    }

    await recomputeRideMinSeats(conn, b.ride_id, b.seats_total);

    return {
      bookingId: b.id,
      cancelledBy: isDriver ? 'driver' : 'passenger',
      refundAmount,
      notifyUserId: isDriver ? b.passenger_id : b.driver_id,
      routeLabel: `${b.pickup_name || b.origin} → ${b.dropoff_name || b.destination}`,
      hoursBefore: Number(hoursBefore.toFixed(1)),
    };
  });

  await createNotification({
    userId: outcome.notifyUserId,
    type: 'booking_cancelled',
    title: `Booking #${outcome.bookingId} cancelled`,
    body:
      outcome.cancelledBy === 'driver'
        ? `Driver cancelled your booking for ${outcome.routeLabel}. Full refund (₹${outcome.refundAmount}) credited if paid online.`
        : `Passenger cancelled booking #${outcome.bookingId} for ${outcome.routeLabel}.`,
    linkScreen: 'trips',
    linkId: outcome.bookingId,
  });

  return {
    message:
      outcome.refundAmount > 0
        ? `Booking cancelled. ₹${outcome.refundAmount} refunded to passenger wallet.`
        : 'Booking cancelled and seat released.',
    ...outcome,
  };
}

async function cancelRide(driverId, rideId, { reason = '' } = {}) {
  const notifiedPassengers = await db.withTransaction(async (conn) => {
    const [rides] = await conn.execute('SELECT * FROM rides WHERE id = ? FOR UPDATE', [rideId]);
    if (!rides.length) throw httpError('Ride not found', 404);
    const ride = rides[0];
    if (Number(ride.driver_id) !== Number(driverId)) throw httpError('Not your ride', 403);
    if (ride.status !== 'published') throw httpError(`Ride is already ${ride.status}`, 409);

    const hoursBefore = (new Date(ride.departure_at).getTime() - Date.now()) / 3600000;
    const [active] = await conn.execute(
      `SELECT * FROM bookings WHERE ride_id = ? AND status IN ('confirmed', 'pending_approval') FOR UPDATE`,
      [rideId]
    );

    const passengers = [];
    for (const b of active) {
      const refund = ['escrow_held', 'paid'].includes(b.payment_status) ? Number(b.total_price) : 0;
      if (refund > 0) {
        await conn.execute('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?', [refund, b.passenger_id]);
        await conn.execute(
          `INSERT INTO transactions (user_id, booking_id, ride_id, type, amount, gateway, status, description)
           VALUES (?, ?, ?, 'refund', ?, 'wallet', 'completed', ?)`,
          [b.passenger_id, b.id, rideId, refund, `Full refund: driver cancelled ride #${rideId}`]
        );
      }
      await conn.execute(
        `UPDATE bookings SET status = 'cancelled', cancelled_at = UTC_TIMESTAMP(), cancelled_by = 'driver',
         refund_amount = ?, payment_status = IF(? > 0, 'refunded', payment_status), cancellation_reason = ? WHERE id = ?`,
        [refund, refund, optStr(reason, 500) || 'Driver cancelled ride', b.id]
      );
      passengers.push({ passengerId: b.passenger_id, refund, route: `${b.pickup_name || ride.origin} → ${b.dropoff_name || ride.destination}` });
    }

    await conn.execute("UPDATE rides SET status = 'cancelled', seats_available = 0 WHERE id = ?", [rideId]);

    if (active.length > 0) {
      const penalty = hoursBefore < 24 ? 12 : 6;
      await conn.execute(
        `UPDATE users SET driver_cancellation_count = driver_cancellation_count + 1,
         reliability_score = GREATEST(0, reliability_score - ?) WHERE id = ?`,
        [penalty, driverId]
      );
    }

    return passengers;
  });

  for (const p of notifiedPassengers) {
    await createNotification({
      userId: p.passengerId,
      type: 'ride_cancelled',
      title: 'Ride cancelled by driver',
      body: `Your ride ${p.route} was cancelled by the driver.${p.refund > 0 ? ` ₹${p.refund} refunded to your wallet.` : ''}`,
      linkScreen: 'trips',
      linkId: rideId,
    });
  }

  return { message: 'Ride cancelled', affectedBookings: notifiedPassengers.length };
}

async function getMyBookings(userId) {
  const [rows] = await db.execute(
    `SELECT b.*, r.origin, r.destination, r.departure_at, r.arrival_at, r.status AS ride_status,
            r.live_share_token, r.driver_id,
            u.name AS driver_name, u.avatar_url AS driver_avatar, u.rating_avg AS driver_rating,
            v.make AS vehicle_make, v.model AS vehicle_model, v.color AS vehicle_color, v.license_plate AS vehicle_plate
     FROM bookings b
     JOIN rides r ON r.id = b.ride_id
     JOIN users u ON u.id = r.driver_id
     LEFT JOIN vehicles v ON v.id = r.vehicle_id
     WHERE b.passenger_id = ?
     ORDER BY b.created_at DESC LIMIT 200`,
    [userId]
  );
  return rows.map((booking) => ({
    ...booking,
    // Cancelled/declined requests should not retain access to the public
    // emergency tracking link.
    live_share_token: ['confirmed', 'completed'].includes(booking.status) ? booking.live_share_token : null,
  }));
}

module.exports = {
  createBooking,
  respondToBooking,
  cancelBooking,
  cancelRide,
  getMyBookings,
  recomputeRideMinSeats,
};
