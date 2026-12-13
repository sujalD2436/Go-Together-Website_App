const crypto = require('crypto');
const db = require('../config/database');
const { segmentSeatPrice, calculatePlatformFee } = require('./pricingService');
const { createNotification } = require('./notificationService');
const { createPaymentIntent } = require('../adapters/paymentAdapter');
const { str } = require('../utils/helpers');

function httpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function getBookingQuote({ rideId, seats = 1, pickupStopOrder = 0, dropoffStopOrder, paymentMethod = 'card', promoCode = '' }) {
  const seatCount = Number(seats) || 1;
  if (!Number.isInteger(seatCount) || seatCount < 1 || seatCount > 8) throw httpError('Seats must be 1–8');

  const [rides] = await db.execute('SELECT * FROM rides WHERE id = ?', [rideId]);
  if (!rides.length) throw httpError('Ride not found', 404);
  const ride = rides[0];

  const [stops] = await db.execute('SELECT * FROM ride_stops WHERE ride_id = ? ORDER BY stop_order', [rideId]);
  const lastOrder = stops.length >= 2 ? stops[stops.length - 1].stop_order : 1;
  const pOrder = Number(pickupStopOrder) || 0;
  const dOrder = dropoffStopOrder != null ? Number(dropoffStopOrder) : lastOrder;

  const pickupStop = stops.find((s) => s.stop_order === pOrder) || { city_name: ride.origin, price_from_start: 0 };
  const dropoffStop = stops.find((s) => s.stop_order === dOrder) || { city_name: ride.destination, price_from_start: ride.price_per_seat };

  const unitPrice = segmentSeatPrice(pickupStop, dropoffStop, ride.price_per_seat);
  const subtotal = unitPrice * seatCount;
  const isOnline = ['card', 'upi', 'wallet'].includes(paymentMethod);
  const serviceFee = isOnline ? calculatePlatformFee(subtotal) : 0;

  let discountAmount = 0;
  let promoValid = null;
  let promoMessage = null;
  const cleanPromo = String(promoCode || '').trim().toUpperCase();

  if (cleanPromo) {
    if (!isOnline) {
      promoMessage = 'Promo codes apply to online checkout (Card/UPI/Wallet) only';
      promoValid = false;
    } else {
      const [promos] = await db.execute('SELECT * FROM promo_codes WHERE code = ? AND is_active = TRUE', [cleanPromo]);
      if (!promos.length) {
        promoMessage = 'Promo code not found or inactive';
        promoValid = false;
      } else {
        const p = promos[0];
        if (p.expires_at && new Date(p.expires_at) <= new Date()) {
          promoMessage = 'Promo code expired';
          promoValid = false;
        } else if (p.usage_limit != null && p.used_count >= p.usage_limit) {
          promoMessage = 'Promo code usage limit reached';
          promoValid = false;
        } else if (subtotal < Number(p.min_order || 0)) {
          promoMessage = `Minimum seat subtotal ₹${p.min_order} required`;
          promoValid = false;
        } else {
          discountAmount = p.discount_type === 'percent'
            ? Math.round((subtotal * Number(p.discount_value)) / 100)
            : Math.round(Number(p.discount_value));
          if (p.max_discount != null) discountAmount = Math.min(discountAmount, Number(p.max_discount));
          discountAmount = Math.min(discountAmount, subtotal);
          promoValid = true;
          promoMessage = `Promo ${p.code} applied (-₹${discountAmount})`;
        }
      }
    }
  }

  const totalPrice = Math.max(0, subtotal + serviceFee - discountAmount);
  const intent = isOnline ? await createPaymentIntent({ amount: totalPrice, method: paymentMethod }) : null;

  return {
    unitPrice,
    seats: seatCount,
    subtotal,
    serviceFee,
    discountAmount,
    totalPrice,
    promoCode: promoValid ? cleanPromo : null,
    promoValid,
    promoMessage,
    paymentIntent: intent,
  };
}

async function releaseEscrowForBooking(conn, booking, driverId) {
  if (booking.payment_status === 'released') return 0;

  let payoutAmount = 0;
  if (booking.payment_status === 'escrow_held' || booking.payment_status === 'paid') {
    payoutAmount = Number(booking.seat_price_subtotal || booking.total_price || 0);
    if (payoutAmount > 0) {
      await conn.execute('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?', [payoutAmount, driverId]);
      await conn.execute(
        `INSERT INTO transactions (user_id, booking_id, ride_id, type, amount, gateway, gateway_ref, status, description)
         VALUES (?, ?, ?, 'escrow_release', ?, 'escrow', ?, 'completed', ?)`,
        [
          driverId,
          booking.id,
          booking.ride_id,
          payoutAmount,
          `REL-${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
          `Escrow released to driver for booking #${booking.id}`,
        ]
      );
    }
    if (Number(booking.service_fee || 0) > 0) {
      await conn.execute(
        `INSERT INTO transactions (user_id, booking_id, ride_id, type, amount, gateway, status, description)
         VALUES (?, ?, ?, 'platform_fee', ?, 'platform', 'completed', ?)`,
        [booking.passenger_id, booking.id, booking.ride_id, booking.service_fee, `Platform service fee for booking #${booking.id}`]
      );
    }
    await conn.execute("UPDATE bookings SET payment_status = 'released' WHERE id = ?", [booking.id]);
  }
  return payoutAmount;
}

async function verifyStartPin(driverId, bookingId, pin) {
  if (!/^\d{4}$/.test(String(pin || '').trim())) {
    throw httpError('A valid 4-digit ride start PIN is required');
  }
  const result = await db.withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      `SELECT b.*, r.driver_id FROM bookings b JOIN rides r ON r.id = b.ride_id WHERE b.id = ? FOR UPDATE`,
      [bookingId]
    );
    if (!rows.length) throw httpError('Booking not found', 404);
    const b = rows[0];
    if (Number(b.driver_id) !== Number(driverId)) throw httpError('Only the driver can verify the ride start PIN', 403);
    if (b.status !== 'confirmed') throw httpError('Booking must be confirmed to verify PIN', 409);
    if (b.pin_verified_at) throw httpError('PIN already verified for this booking', 409);
    if (String(b.ride_start_pin) !== String(pin).trim()) {
      throw httpError('Incorrect 4-digit Ride Start PIN', 401);
    }

    await conn.execute('UPDATE bookings SET pin_verified_at = UTC_TIMESTAMP() WHERE id = ?', [b.id]);
    await conn.execute("UPDATE rides SET status = IF(status = 'published', 'in_progress', status), started_at = COALESCE(started_at, UTC_TIMESTAMP()) WHERE id = ?", [b.ride_id]);

    const released = await releaseEscrowForBooking(conn, b, driverId);
    return { bookingId: b.id, passengerId: b.passenger_id, escrowReleased: released };
  });

  await createNotification({
    userId: result.passengerId,
    type: 'pin_verified',
    title: 'Ride started — PIN verified',
    body: 'Have a safe and pleasant journey with GoTogether!',
    linkScreen: 'trips',
    linkId: bookingId,
  });

  return { message: 'Ride start PIN verified and escrow released', ...result };
}

async function startRide(driverId, rideId) {
  const [rides] = await db.execute('SELECT * FROM rides WHERE id = ?', [rideId]);
  if (!rides.length) throw httpError('Ride not found', 404);
  if (Number(rides[0].driver_id) !== Number(driverId)) throw httpError('Not your ride', 403);
  if (rides[0].status !== 'published') throw httpError(`Ride cannot be started from ${rides[0].status}`, 409);

  await db.execute("UPDATE rides SET status = 'in_progress', started_at = UTC_TIMESTAMP() WHERE id = ?", [rideId]);
  return { message: 'Ride started', status: 'in_progress', liveShareToken: rides[0].live_share_token };
}

async function completeRide(driverId, rideId) {
  const result = await db.withTransaction(async (conn) => {
    const [rides] = await conn.execute('SELECT * FROM rides WHERE id = ? FOR UPDATE', [rideId]);
    if (!rides.length) throw httpError('Ride not found', 404);
    const ride = rides[0];
    if (Number(ride.driver_id) !== Number(driverId)) throw httpError('Not your ride', 403);
    if (!['published', 'in_progress'].includes(ride.status)) {
      throw httpError(`Ride is already ${ride.status}`, 409);
    }

    const [bookings] = await conn.execute(
      `SELECT * FROM bookings WHERE ride_id = ? AND status = 'confirmed' FOR UPDATE`,
      [rideId]
    );

    let totalReleased = 0;
    const passengerIds = [];
    for (const b of bookings) {
      totalReleased += await releaseEscrowForBooking(conn, b, driverId);
      await conn.execute("UPDATE bookings SET status = 'completed' WHERE id = ?", [b.id]);
      await conn.execute('UPDATE users SET completed_rides_count = completed_rides_count + 1 WHERE id = ?', [b.passenger_id]);
      passengerIds.push(b.passenger_id);
    }

    // Expire any unresponded pending_approval requests
    await conn.execute(
      `UPDATE bookings SET status = 'expired' WHERE ride_id = ? AND status = 'pending_approval'`,
      [rideId]
    );

    await conn.execute(
      "UPDATE rides SET status = 'completed', started_at = COALESCE(started_at, UTC_TIMESTAMP()), completed_at = UTC_TIMESTAMP() WHERE id = ?",
      [rideId]
    );
    await conn.execute('UPDATE users SET completed_rides_count = completed_rides_count + 1 WHERE id = ?', [driverId]);

    return { rideId, completedBookings: bookings.length, totalReleased, passengerIds, route: `${ride.origin} → ${ride.destination}` };
  });

  for (const paxId of result.passengerIds) {
    await createNotification({
      userId: paxId,
      type: 'ride_completed',
      title: `Trip completed: ${result.route}`,
      body: 'How was your ride? Leave a rating for your driver within 14 days.',
      linkScreen: 'trips',
      linkId: rideId,
    });
  }

  return { message: 'Ride completed! Escrow funds released and blind reviews unlocked.', ...result };
}

async function getWalletAndLedger(userId) {
  const [[user]] = await db.execute('SELECT wallet_balance FROM users WHERE id = ?', [userId]);
  const [escrowRows] = await db.execute(
    `SELECT COALESCE(SUM(b.seat_price_subtotal), 0) AS pending_escrow
     FROM bookings b JOIN rides r ON r.id = b.ride_id
     WHERE r.driver_id = ? AND b.status IN ('confirmed', 'pending_approval') AND b.payment_status = 'escrow_held'`,
    [userId]
  );
  const [transactions] = await db.execute(
    `SELECT * FROM transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 100`,
    [userId]
  );
  const [payouts] = await db.execute(
    `SELECT * FROM payout_requests WHERE driver_id = ? ORDER BY created_at DESC LIMIT 50`,
    [userId]
  );

  return {
    walletBalance: Number(user?.wallet_balance || 0),
    pendingEscrow: Number(escrowRows[0]?.pending_escrow || 0),
    transactions,
    payouts,
  };
}

async function topupWallet(userId, amount) {
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt < 50 || amt > 50000) {
    throw httpError('Top-up amount must be between ₹50 and ₹50,000');
  }
  const balance = await db.withTransaction(async (conn) => {
    await conn.execute('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?', [amt, userId]);
    await conn.execute(
      `INSERT INTO transactions (user_id, type, amount, gateway, gateway_ref, status, description)
       VALUES (?, 'booking_payment', ?, 'sandbox_topup', ?, 'completed', ?)`,
      [userId, amt, `TOPUP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`, `Wallet sandbox top-up (+₹${amt})`]
    );
    const [[u]] = await conn.execute('SELECT wallet_balance FROM users WHERE id = ?', [userId]);
    return Number(u.wallet_balance);
  });
  return { message: `₹${amt} added to wallet`, walletBalance: balance };
}

async function requestPayout(driverId, { amount, payoutMethod = 'bank_upi', accountHint }) {
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt < 50) throw httpError('Minimum payout withdrawal is ₹50');
  if (!str(accountHint, 100)) throw httpError('UPI ID or masked bank account is required');

  return db.withTransaction(async (conn) => {
    const [[u]] = await conn.execute('SELECT wallet_balance FROM users WHERE id = ? FOR UPDATE', [driverId]);
    if (!u || Number(u.wallet_balance) < amt) {
      throw httpError(`Insufficient wallet balance (₹${u?.wallet_balance || 0} available)`);
    }

    await conn.execute('UPDATE users SET wallet_balance = wallet_balance - ? WHERE id = ?', [amt, driverId]);
    const [pRes] = await conn.execute(
      `INSERT INTO payout_requests (driver_id, amount, payout_method, account_hint, status, processed_at)
       VALUES (?, ?, ?, ?, 'processed', UTC_TIMESTAMP())`,
      [driverId, amt, String(payoutMethod).slice(0, 60), accountHint.trim()]
    );
    await conn.execute(
      `INSERT INTO transactions (user_id, type, amount, gateway, gateway_ref, status, description)
       VALUES (?, 'payout', ?, ?, ?, 'completed', ?)`,
      [driverId, amt, payoutMethod, `PO-${pRes.insertId}`, `Driver payout to ${accountHint.trim()}`]
    );
    const [[updated]] = await conn.execute('SELECT wallet_balance FROM users WHERE id = ?', [driverId]);
    return {
      payoutId: pRes.insertId,
      amount: amt,
      status: 'processed',
      walletBalance: Number(updated.wallet_balance),
      message: `₹${amt} payout processed to ${accountHint.trim()}`,
    };
  });
}

async function getBookingReceipt(userId, bookingId) {
  const [rows] = await db.execute(
    `SELECT b.*, r.origin, r.destination, r.departure_at, r.arrival_at, r.driver_id,
            p.name AS passenger_name, p.email AS passenger_email,
            d.name AS driver_name, d.email AS driver_email,
            v.make AS vehicle_make, v.model AS vehicle_model, v.license_plate AS vehicle_plate
     FROM bookings b
     JOIN rides r ON r.id = b.ride_id
     JOIN users p ON p.id = b.passenger_id
     JOIN users d ON d.id = r.driver_id
     LEFT JOIN vehicles v ON v.id = r.vehicle_id
     WHERE b.id = ?`,
    [bookingId]
  );
  if (!rows.length) throw httpError('Booking not found', 404);
  const b = rows[0];
  if (Number(b.passenger_id) !== Number(userId) && Number(b.driver_id) !== Number(userId)) {
    throw httpError('Access denied to receipt', 403);
  }
  const [txs] = await db.execute('SELECT * FROM transactions WHERE booking_id = ? ORDER BY created_at ASC', [bookingId]);
  const receiptNumber = txs.find((t) => t.receipt_number)?.receipt_number || `GT-${new Date(b.created_at).getFullYear()}-${String(b.id).padStart(6, '0')}`;

  return {
    receipt: {
      receiptNumber,
      bookingId: b.id,
      rideId: b.ride_id,
      issuedAt: b.created_at,
      route: `${b.pickup_name || b.origin} → ${b.dropoff_name || b.destination}`,
      departureAt: b.departure_at,
      passengerName: b.passenger_name,
      driverName: b.driver_name,
      vehicle: b.vehicle_make ? `${b.vehicle_make} ${b.vehicle_model} (${b.vehicle_plate})` : 'Standard Vehicle',
      seats: b.seats,
      seatSubtotal: Number(b.seat_price_subtotal || b.total_price),
      serviceFee: Number(b.service_fee || 0),
      discountAmount: Number(b.discount_amount || 0),
      promoCode: b.promo_code,
      totalPaid: Number(b.total_price),
      refundAmount: Number(b.refund_amount || 0),
      paymentMethod: b.payment_method,
      paymentStatus: b.payment_status,
      bookingStatus: b.status,
      transactions: txs,
    },
  };
}

module.exports = {
  getBookingQuote,
  verifyStartPin,
  startRide,
  completeRide,
  getWalletAndLedger,
  topupWallet,
  requestPayout,
  getBookingReceipt,
};
