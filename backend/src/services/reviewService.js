const db = require('../config/database');
const { createNotification } = require('./notificationService');
const { str, toMysqlDatetime } = require('../utils/helpers');

function httpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

const RATING_LABELS = {
  5: 'Outstanding',
  4: 'Very Good',
  3: 'Good',
  2: 'Disappointing',
  1: 'Very Disappointing',
};

async function recalculateUserRatings(conn, userId) {
  const [[agg]] = await conn.execute(
    `SELECT COUNT(*) AS cnt, COALESCE(AVG(rating), 0) AS avg_rating,
            COALESCE(AVG(driving_skill), 0) AS avg_driving
     FROM reviews WHERE reviewee_id = ? AND is_published = TRUE`,
    [userId]
  );
  await conn.execute(
    `UPDATE users SET rating_count = ?, rating_avg = ?, driving_skill_avg = ? WHERE id = ?`,
    [Number(agg.cnt), Number(Number(agg.avg_rating).toFixed(2)), Number(Number(agg.avg_driving).toFixed(2)), userId]
  );
}

async function revealExpiredReviews() {
  const [expired] = await db.execute(
    `SELECT id, reviewee_id FROM reviews WHERE is_published = FALSE AND reveal_at <= UTC_TIMESTAMP()`
  );
  if (!expired.length) return 0;

  await db.withTransaction(async (conn) => {
    await conn.execute(
      `UPDATE reviews SET is_published = TRUE, published_at = UTC_TIMESTAMP()
       WHERE is_published = FALSE AND reveal_at <= UTC_TIMESTAMP()`
    );
    const affectedUsers = Array.from(new Set(expired.map((r) => r.reviewee_id)));
    for (const uid of affectedUsers) {
      await recalculateUserRatings(conn, uid);
    }
  });
  return expired.length;
}

async function submitReview(reviewerId, { bookingId, rating, drivingSkill = null, comment = '' }) {
  const rVal = Number(rating);
  if (!Number.isInteger(rVal) || rVal < 1 || rVal > 5) {
    throw httpError('Rating must be an integer between 1 and 5');
  }
  if (!str(comment, 1000)) throw httpError('A written review is required (max 1000 characters)');
  const dVal = drivingSkill != null && drivingSkill !== '' ? Number(drivingSkill) : null;
  if (dVal != null && (!Number.isInteger(dVal) || dVal < 1 || dVal > 5)) {
    throw httpError('Driving skill rating must be between 1 and 5');
  }

  const outcome = await db.withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      `SELECT b.*, r.driver_id, r.status AS ride_status, r.completed_at, r.origin, r.destination
       FROM bookings b JOIN rides r ON r.id = b.ride_id
       WHERE b.id = ? FOR UPDATE`,
      [bookingId]
    );
    if (!rows.length) throw httpError('Booking not found', 404);
    const b = rows[0];

    if (b.status !== 'completed' && b.ride_status !== 'completed') {
      throw httpError('Reviews can only be submitted after the ride is completed', 409);
    }

    const isPassenger = Number(b.passenger_id) === Number(reviewerId);
    const isDriver = Number(b.driver_id) === Number(reviewerId);
    if (!isPassenger && !isDriver) {
      throw httpError('You were not part of this booking', 403);
    }

    const reviewerRole = isPassenger ? 'passenger' : 'driver';
    if (isPassenger && dVal == null) throw httpError('A driving skill rating is required when reviewing a driver');
    const revieweeId = isPassenger ? b.driver_id : b.passenger_id;

    const [existing] = await conn.execute(
      'SELECT id FROM reviews WHERE booking_id = ? AND reviewer_id = ?',
      [bookingId, reviewerId]
    );
    if (existing.length) throw httpError('You have already reviewed this booking', 409);

    const baseTime = b.completed_at ? new Date(b.completed_at).getTime() : Date.now();
    const revealAt = toMysqlDatetime(new Date(baseTime + 14 * 24 * 3600 * 1000));

    const [ins] = await conn.execute(
      `INSERT INTO reviews (ride_id, booking_id, reviewer_id, reviewee_id, reviewer_role, rating, driving_skill, comment, is_published, reveal_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, FALSE, ?)`,
      [b.ride_id, bookingId, reviewerId, revieweeId, reviewerRole, rVal, isPassenger ? dVal : null, comment.trim(), revealAt]
    );

    const [counterpart] = await conn.execute(
      'SELECT id FROM reviews WHERE booking_id = ? AND reviewer_id = ?',
      [bookingId, revieweeId]
    );

    let revealedBoth = false;
    if (counterpart.length) {
      await conn.execute(
        'UPDATE reviews SET is_published = TRUE, published_at = UTC_TIMESTAMP() WHERE booking_id = ?',
        [bookingId]
      );
      await recalculateUserRatings(conn, reviewerId);
      await recalculateUserRatings(conn, revieweeId);
      revealedBoth = true;
    }

    return {
      reviewId: ins.insertId,
      revealedBoth,
      revieweeId,
      reviewerId,
      route: `${b.pickup_name || b.origin} → ${b.dropoff_name || b.destination}`,
      revealAt,
    };
  });

  await createNotification({
    userId: outcome.revieweeId,
    type: outcome.revealedBoth ? 'review_published' : 'review_pending',
    title: outcome.revealedBoth ? 'New review published!' : 'Your trip partner left a review',
    body: outcome.revealedBoth
      ? `Both reviews for ${outcome.route} are now visible on your profiles.`
      : `Submit your review for ${outcome.route} to reveal both ratings early (or wait 14 days).`,
    linkScreen: 'profile',
    linkId: outcome.revieweeId,
  });

  return {
    id: outcome.reviewId,
    label: RATING_LABELS[rVal],
    isPublished: outcome.revealedBoth,
    revealAt: outcome.revealAt,
    message: outcome.revealedBoth
      ? 'Both reviews submitted and now published!'
      : 'Review saved! It stays blind until the other party submits or 14 days elapse.',
  };
}

async function listMyReviews(userId) {
  await revealExpiredReviews();

  const [received] = await db.execute(
    `SELECT r.*, u.name AS reviewer_name, u.avatar_url AS reviewer_avatar
     FROM reviews r JOIN users u ON u.id = r.reviewer_id
     WHERE r.reviewee_id = ? AND r.is_published = TRUE
     ORDER BY COALESCE(r.published_at, r.created_at) DESC`,
    [userId]
  );

  const [given] = await db.execute(
    `SELECT r.*, u.name AS reviewee_name, u.avatar_url AS reviewee_avatar
     FROM reviews r JOIN users u ON u.id = r.reviewee_id
     WHERE r.reviewer_id = ?
     ORDER BY r.created_at DESC`,
    [userId]
  );

  const [pendingBookings] = await db.execute(
    `SELECT b.id AS booking_id, b.ride_id, b.pickup_name, b.dropoff_name, r.origin, r.destination, r.departure_at,
            IF(b.passenger_id = ?, 'passenger', 'driver') AS my_role,
            IF(b.passenger_id = ?, d.id, p.id) AS partner_id,
            IF(b.passenger_id = ?, d.name, p.name) AS partner_name
     FROM bookings b
     JOIN rides r ON r.id = b.ride_id
     JOIN users d ON d.id = r.driver_id
     JOIN users p ON p.id = b.passenger_id
     LEFT JOIN reviews rev ON rev.booking_id = b.id AND rev.reviewer_id = ?
     WHERE (b.passenger_id = ? OR r.driver_id = ?)
       AND (b.status = 'completed' OR r.status = 'completed')
       AND b.status <> 'cancelled' AND b.status <> 'declined'
       AND rev.id IS NULL
     ORDER BY r.departure_at DESC`,
    [userId, userId, userId, userId, userId, userId]
  );

  return { received, given, pending: pendingBookings, labels: RATING_LABELS };
}

module.exports = {
  RATING_LABELS,
  revealExpiredReviews,
  submitReview,
  listMyReviews,
};
