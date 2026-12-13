const db = require('../config/database');
const { maskContacts, str } = require('../utils/helpers');
const { createNotification, pushEventToUser } = require('./notificationService');

function httpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function listQuestions(rideId) {
  const [rows] = await db.execute(
    `SELECT q.id, q.ride_id, q.asker_id, q.question_text, q.answer_text, q.answered_at, q.created_at,
            u.name AS asker_name, u.avatar_url AS asker_avatar
     FROM ride_questions q
     JOIN users u ON u.id = q.asker_id
     WHERE q.ride_id = ?
     ORDER BY q.created_at ASC`,
    [rideId]
  );
  return rows;
}

async function askQuestion(rideId, askerId, questionText) {
  if (!str(questionText, 1000)) throw httpError('Question text is required (max 1000 chars)');
  const [rides] = await db.execute('SELECT id, driver_id, origin, destination FROM rides WHERE id = ?', [rideId]);
  if (!rides.length) throw httpError('Ride not found', 404);
  const ride = rides[0];
  if (Number(ride.driver_id) === Number(askerId)) {
    throw httpError('You cannot ask a pre-booking question on your own ride');
  }

  const masked = maskContacts(questionText.trim());
  const [res] = await db.execute(
    `INSERT INTO ride_questions (ride_id, asker_id, question_text) VALUES (?, ?, ?)`,
    [rideId, askerId, masked]
  );

  await createNotification({
    userId: ride.driver_id,
    type: 'ride_question',
    title: `New question on ${ride.origin} → ${ride.destination}`,
    body: masked.slice(0, 140),
    linkScreen: 'details',
    linkId: rideId,
  });

  const [rows] = await db.execute(
    `SELECT q.*, u.name AS asker_name, u.avatar_url AS asker_avatar
     FROM ride_questions q JOIN users u ON u.id = q.asker_id WHERE q.id = ?`,
    [res.insertId]
  );
  return rows[0];
}

async function answerQuestion(rideId, questionId, driverId, answerText) {
  if (!str(answerText, 1000)) throw httpError('Answer text is required (max 1000 chars)');
  const [rows] = await db.execute(
    `SELECT q.*, r.driver_id, r.origin, r.destination
     FROM ride_questions q JOIN rides r ON r.id = q.ride_id
     WHERE q.id = ? AND q.ride_id = ?`,
    [questionId, rideId]
  );
  if (!rows.length) throw httpError('Question not found', 404);
  const q = rows[0];
  if (Number(q.driver_id) !== Number(driverId)) {
    throw httpError('Only the ride driver can answer this question', 403);
  }

  const masked = maskContacts(answerText.trim());
  await db.execute(
    `UPDATE ride_questions SET answer_text = ?, answered_at = UTC_TIMESTAMP() WHERE id = ?`,
    [masked, questionId]
  );

  await createNotification({
    userId: q.asker_id,
    type: 'ride_answer',
    title: `Driver answered your question (${q.origin} → ${q.destination})`,
    body: masked.slice(0, 140),
    linkScreen: 'details',
    linkId: rideId,
  });

  const [updated] = await db.execute(
    `SELECT q.*, u.name AS asker_name, u.avatar_url AS asker_avatar
     FROM ride_questions q JOIN users u ON u.id = q.asker_id WHERE q.id = ?`,
    [questionId]
  );
  return updated[0];
}

async function assertTripParticipant(rideId, userId) {
  const [rides] = await db.execute('SELECT id, driver_id, origin, destination FROM rides WHERE id = ?', [rideId]);
  if (!rides.length) throw httpError('Ride not found', 404);
  const ride = rides[0];

  const [bookings] = await db.execute(
    `SELECT id, passenger_id, status FROM bookings
     WHERE ride_id = ? AND status IN ('confirmed', 'pending_approval', 'completed')`,
    [rideId]
  );

  const isDriver = Number(ride.driver_id) === Number(userId);
  const isBooked = bookings.some((b) => Number(b.passenger_id) === Number(userId));
  if (!isDriver && !isBooked) {
    throw httpError('Trip chat is available only to the driver and booked passengers', 403);
  }

  const participantIds = Array.from(new Set([ride.driver_id, ...bookings.map((b) => b.passenger_id)]));
  return { ride, isDriver, participantIds, bookings };
}

async function listTripMessages(rideId, userId) {
  await assertTripParticipant(rideId, userId);
  const [rows] = await db.execute(
    `SELECT m.*, u.name AS sender_name, u.avatar_url AS sender_avatar
     FROM trip_messages m
     JOIN users u ON u.id = m.sender_id
     WHERE m.ride_id = ? AND (m.recipient_id IS NULL OR m.recipient_id = ? OR m.sender_id = ?)
     ORDER BY m.created_at ASC LIMIT 200`,
    [rideId, userId, userId]
  );
  return rows;
}

async function sendTripMessage(rideId, senderId, { content, messageType = 'text', recipientId = null, bookingId = null, lat = null, lng = null }) {
  const { ride, isDriver, participantIds } = await assertTripParticipant(rideId, senderId);
  if (!['text', 'preset', 'location'].includes(messageType)) {
    throw httpError('Invalid messageType');
  }
  if (messageType !== 'location' && !str(content, 1000)) {
    throw httpError('Message content is required');
  }
  if (messageType === 'location' && (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng)))) {
    throw httpError('Valid lat and lng are required for location sharing');
  }

  const text = content ? String(content).trim().slice(0, 1000) : 'Shared live location';
  const recId = recipientId ? Number(recipientId) : null;
  if (recId && !participantIds.includes(recId)) {
    throw httpError('Recipient is not a participant on this ride', 400);
  }

  const [res] = await db.execute(
    `INSERT INTO trip_messages (ride_id, booking_id, sender_id, recipient_id, message_type, content, lat, lng)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [rideId, bookingId || null, senderId, recId, messageType, text, lat != null ? Number(lat) : null, lng != null ? Number(lng) : null]
  );

  // If driver shared live location, update ride live coordinates for Live Trip Sharing
  if (isDriver && messageType === 'location') {
    await db.execute(
      `UPDATE rides SET current_lat = ?, current_lng = ?, last_location_at = UTC_TIMESTAMP() WHERE id = ?`,
      [Number(lat), Number(lng), rideId]
    );
  }

  const [rows] = await db.execute(
    `SELECT m.*, u.name AS sender_name, u.avatar_url AS sender_avatar
     FROM trip_messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?`,
    [res.insertId]
  );
  const msg = rows[0];

  const targets = recId ? [recId] : participantIds.filter((id) => Number(id) !== Number(senderId));
  for (const targetId of targets) {
    pushEventToUser(targetId, 'trip_message', msg);
    await createNotification({
      userId: targetId,
      type: 'trip_message',
      title: `Message from ${msg.sender_name}`,
      body: `${ride.origin} → ${ride.destination}: ${text.slice(0, 120)}`,
      linkScreen: 'trips',
      linkId: rideId,
    });
  }

  return msg;
}

module.exports = {
  listQuestions,
  askQuestion,
  answerQuestion,
  listTripMessages,
  sendTripMessage,
};
