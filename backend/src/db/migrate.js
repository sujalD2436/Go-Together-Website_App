require('dotenv').config();
const db = require('../config/database');

async function columnExists(table, column) {
  const [rows] = await db.execute(
    `SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows.length > 0;
}

async function addColumnIfMissing(table, column, definition) {
  if (!(await columnExists(table, column))) {
    await db.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
  }
}

async function indexExists(table, indexName) {
  const [rows] = await db.execute(
    `SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
    [table, indexName]
  );
  return rows.length > 0;
}

async function addIndexIfMissing(table, indexName, sql) {
  if (!(await indexExists(table, indexName))) {
    await db.query(`ALTER TABLE \`${table}\` ADD ${sql}`);
  }
}

async function runMigrations() {
  await db.query(`CREATE TABLE IF NOT EXISTS driver_vehicle_media (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    category ENUM('front','rear','side','interior','condition','extra') NOT NULL,
    kind ENUM('photo','video') NOT NULL,
    media_url VARCHAR(1000) NOT NULL,
    UNIQUE KEY uq_driver_media_category (user_id, category),
    CONSTRAINT fk_driver_media_user FOREIGN KEY (user_id) REFERENCES users(id)
  )`);
  await db.query(`CREATE TABLE IF NOT EXISTS subscription_requests (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    months INT UNSIGNED NOT NULL,
    quoted_price DECIMAL(10,2) NULL,
    status ENUM('pending','approved','declined') NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_subscription_requests_user (user_id, status),
    CONSTRAINT fk_subscription_request_user FOREIGN KEY (user_id) REFERENCES users(id)
  )`);
  await db.query(`CREATE TABLE IF NOT EXISTS subscriptions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    request_id BIGINT UNSIGNED NOT NULL UNIQUE,
    starts_at DATETIME NOT NULL,
    ends_at DATETIME NOT NULL,
    INDEX idx_subscriptions_user (user_id, ends_at),
    CONSTRAINT fk_subscription_user FOREIGN KEY (user_id) REFERENCES users(id),
    CONSTRAINT fk_subscription_request FOREIGN KEY (request_id) REFERENCES subscription_requests(id)
  )`);
  // 1. Ensure new tables exist
  await db.query(`
    CREATE TABLE IF NOT EXISTS otp_codes (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      identifier VARCHAR(190) NOT NULL,
      channel ENUM('phone','email') NOT NULL,
      purpose ENUM('login','verify') NOT NULL DEFAULT 'login',
      code_hash VARCHAR(255) NOT NULL,
      debug_code VARCHAR(12) NULL,
      expires_at DATETIME NOT NULL,
      consumed_at DATETIME NULL,
      attempts INT UNSIGNED NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_otp_lookup (identifier, channel, purpose, expires_at)
    )
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS vehicles (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id BIGINT UNSIGNED NOT NULL,
      make VARCHAR(100) NOT NULL,
      model VARCHAR(100) NOT NULL,
      year SMALLINT UNSIGNED NULL,
      color VARCHAR(50) NOT NULL DEFAULT 'Silver',
      license_plate VARCHAR(40) NOT NULL,
      vehicle_type ENUM('hatchback','sedan','suv','mpv','ev','luxury') NOT NULL DEFAULT 'sedan',
      seats_capacity INT UNSIGNED NOT NULL DEFAULT 4,
      comfort_features JSON NULL,
      is_default BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_vehicles_user (user_id),
      CONSTRAINT fk_vehicle_user FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS ride_stops (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      ride_id BIGINT UNSIGNED NOT NULL,
      stop_order INT UNSIGNED NOT NULL,
      city_name VARCHAR(180) NOT NULL,
      address VARCHAR(255) NULL,
      lat DECIMAL(10,7) NOT NULL,
      lng DECIMAL(10,7) NOT NULL,
      arrival_at DATETIME NULL,
      distance_from_start_km DECIMAL(8,2) NOT NULL DEFAULT 0,
      price_from_start DECIMAL(10,2) NOT NULL DEFAULT 0,
      UNIQUE KEY uq_ride_stop_order (ride_id, stop_order),
      INDEX idx_stop_city (city_name),
      CONSTRAINT fk_stop_ride FOREIGN KEY (ride_id) REFERENCES rides(id) ON DELETE CASCADE
    )
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS ride_questions (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      ride_id BIGINT UNSIGNED NOT NULL,
      asker_id BIGINT UNSIGNED NOT NULL,
      question_text TEXT NOT NULL,
      answer_text TEXT NULL,
      answered_at DATETIME NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_qa_ride (ride_id, created_at),
      CONSTRAINT fk_qa_ride FOREIGN KEY (ride_id) REFERENCES rides(id) ON DELETE CASCADE,
      CONSTRAINT fk_qa_asker FOREIGN KEY (asker_id) REFERENCES users(id)
    )
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS trip_messages (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      ride_id BIGINT UNSIGNED NOT NULL,
      booking_id BIGINT UNSIGNED NULL,
      sender_id BIGINT UNSIGNED NOT NULL,
      recipient_id BIGINT UNSIGNED NULL,
      message_type ENUM('text','preset','location') NOT NULL DEFAULT 'text',
      content TEXT NOT NULL,
      lat DECIMAL(10,7) NULL,
      lng DECIMAL(10,7) NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_msg_ride (ride_id, created_at),
      INDEX idx_msg_booking (booking_id, created_at),
      CONSTRAINT fk_msg_ride FOREIGN KEY (ride_id) REFERENCES rides(id) ON DELETE CASCADE,
      CONSTRAINT fk_msg_sender FOREIGN KEY (sender_id) REFERENCES users(id)
    )
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS promo_codes (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      code VARCHAR(40) NOT NULL UNIQUE,
      discount_type ENUM('percent','fixed') NOT NULL DEFAULT 'fixed',
      discount_value DECIMAL(10,2) NOT NULL,
      max_discount DECIMAL(10,2) NULL,
      min_order DECIMAL(10,2) NOT NULL DEFAULT 0,
      usage_limit INT UNSIGNED NULL,
      used_count INT UNSIGNED NOT NULL DEFAULT 0,
      expires_at DATETIME NULL,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS transactions (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id BIGINT UNSIGNED NOT NULL,
      booking_id BIGINT UNSIGNED NULL,
      ride_id BIGINT UNSIGNED NULL,
      type ENUM('booking_payment','escrow_hold','escrow_release','refund','payout','platform_fee') NOT NULL,
      amount DECIMAL(10,2) NOT NULL,
      currency CHAR(3) NOT NULL DEFAULT 'INR',
      gateway VARCHAR(40) NOT NULL DEFAULT 'sandbox',
      gateway_ref VARCHAR(120) NULL,
      status ENUM('pending','completed','failed') NOT NULL DEFAULT 'completed',
      description VARCHAR(255) NOT NULL,
      receipt_number VARCHAR(64) NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_tx_user (user_id, created_at),
      INDEX idx_tx_booking (booking_id),
      CONSTRAINT fk_tx_user FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS payout_requests (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      driver_id BIGINT UNSIGNED NOT NULL,
      amount DECIMAL(10,2) NOT NULL,
      payout_method VARCHAR(60) NOT NULL DEFAULT 'bank_upi',
      account_hint VARCHAR(100) NOT NULL,
      status ENUM('pending','processed','rejected') NOT NULL DEFAULT 'pending',
      processed_at DATETIME NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_payout_driver (driver_id, created_at),
      CONSTRAINT fk_payout_driver FOREIGN KEY (driver_id) REFERENCES users(id)
    )
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS reviews (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      ride_id BIGINT UNSIGNED NOT NULL,
      booking_id BIGINT UNSIGNED NOT NULL,
      reviewer_id BIGINT UNSIGNED NOT NULL,
      reviewee_id BIGINT UNSIGNED NOT NULL,
      reviewer_role ENUM('passenger','driver') NOT NULL,
      rating TINYINT UNSIGNED NOT NULL,
      driving_skill TINYINT UNSIGNED NULL,
      comment TEXT NULL,
      is_published BOOLEAN NOT NULL DEFAULT FALSE,
      reveal_at DATETIME NOT NULL,
      published_at DATETIME NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_review_booking_reviewer (booking_id, reviewer_id),
      INDEX idx_review_reviewee (reviewee_id, is_published),
      CONSTRAINT fk_rev_ride FOREIGN KEY (ride_id) REFERENCES rides(id),
      CONSTRAINT fk_rev_booking FOREIGN KEY (booking_id) REFERENCES bookings(id),
      CONSTRAINT fk_rev_reviewer FOREIGN KEY (reviewer_id) REFERENCES users(id),
      CONSTRAINT fk_rev_reviewee FOREIGN KEY (reviewee_id) REFERENCES users(id),
      CHECK (rating BETWEEN 1 AND 5)
    )
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS ride_alerts (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id BIGINT UNSIGNED NOT NULL,
      origin VARCHAR(180) NOT NULL,
      origin_lat DECIMAL(10,7) NULL,
      origin_lng DECIMAL(10,7) NULL,
      destination VARCHAR(180) NOT NULL,
      dest_lat DECIMAL(10,7) NULL,
      dest_lng DECIMAL(10,7) NULL,
      travel_date DATE NULL,
      seats INT UNSIGNED NOT NULL DEFAULT 1,
      max_price DECIMAL(10,2) NULL,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      last_notified_ride_id BIGINT UNSIGNED NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_alerts_user (user_id, is_active),
      CONSTRAINT fk_alert_user FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS notifications (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id BIGINT UNSIGNED NOT NULL,
      type VARCHAR(60) NOT NULL,
      title VARCHAR(180) NOT NULL,
      body VARCHAR(500) NOT NULL,
      link_screen VARCHAR(60) NULL,
      link_id BIGINT UNSIGNED NULL,
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_notif_user (user_id, is_read, created_at),
      CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS reports (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      reporter_id BIGINT UNSIGNED NOT NULL,
      reported_user_id BIGINT UNSIGNED NULL,
      ride_id BIGINT UNSIGNED NULL,
      category ENUM('safety','no_show','pricing_abuse','harassment','fake_profile','other') NOT NULL DEFAULT 'other',
      description TEXT NOT NULL,
      status ENUM('open','investigating','resolved','dismissed') NOT NULL DEFAULT 'open',
      admin_notes TEXT NULL,
      resolved_by BIGINT UNSIGNED NULL,
      resolved_at DATETIME NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_reports_status (status, created_at),
      CONSTRAINT fk_rep_reporter FOREIGN KEY (reporter_id) REFERENCES users(id)
    )
  `);

  // 2. Alter existing tables safely
  await db.query("ALTER TABLE reports MODIFY COLUMN category ENUM('safety','no_show','pricing_abuse','harassment','fake_profile','spam','repeated_cancellation','malicious_content','other') NOT NULL DEFAULT 'other'");
  await db.query("ALTER TABLE vehicles MODIFY COLUMN vehicle_type ENUM('hatchback','sedan','suv','mpv','ev','luxury','motorcycle','scooter') NOT NULL DEFAULT 'sedan'");
  await db.query(`ALTER TABLE users MODIFY COLUMN email VARCHAR(190) NULL`);
  await db.query(`ALTER TABLE users MODIFY COLUMN password_hash VARCHAR(255) NULL`);
  await addColumnIfMissing('users', 'phone', 'VARCHAR(30) NULL UNIQUE AFTER email');
  await addColumnIfMissing('users', 'avatar_url', 'VARCHAR(500) NULL AFTER status');
  await addColumnIfMissing('users', 'bio', 'VARCHAR(500) NULL AFTER avatar_url');
  await addColumnIfMissing('users', 'gender', "ENUM('male','female','other','prefer_not_to_say') NOT NULL DEFAULT 'prefer_not_to_say' AFTER bio");
  await addColumnIfMissing('users', 'date_of_birth', 'DATE NULL AFTER gender');
  await addColumnIfMissing('users', 'email_verified', 'BOOLEAN NOT NULL DEFAULT FALSE AFTER date_of_birth');
  await addColumnIfMissing('users', 'phone_verified', 'BOOLEAN NOT NULL DEFAULT FALSE AFTER email_verified');
  await addColumnIfMissing('users', 'gov_id_status', "ENUM('none','pending','verified','rejected') NOT NULL DEFAULT 'none' AFTER phone_verified");
  await addColumnIfMissing('users', 'gov_id_type', 'VARCHAR(50) NULL AFTER gov_id_status');
  await addColumnIfMissing('users', 'gov_id_number_masked', 'VARCHAR(60) NULL AFTER gov_id_type');
  await addColumnIfMissing('users', 'gov_id_doc_url', 'VARCHAR(500) NULL AFTER gov_id_number_masked');
  await addColumnIfMissing('users', 'gov_id_review_notes', 'VARCHAR(500) NULL AFTER gov_id_doc_url');
  await addColumnIfMissing('users', 'chattiness', "ENUM('bla','blabla','blablabla') NOT NULL DEFAULT 'blabla' AFTER gov_id_review_notes");
  await addColumnIfMissing('users', 'pref_music', "ENUM('yes','depends','no') NOT NULL DEFAULT 'depends' AFTER chattiness");
  await addColumnIfMissing('users', 'pref_smoking', "ENUM('yes','depends','no') NOT NULL DEFAULT 'no' AFTER pref_music");
  await addColumnIfMissing('users', 'pref_pets', "ENUM('yes','depends','no') NOT NULL DEFAULT 'no' AFTER pref_smoking");
  await addColumnIfMissing('users', 'completed_rides_count', 'INT UNSIGNED NOT NULL DEFAULT 0 AFTER pref_pets');
  await addColumnIfMissing('users', 'driver_cancellation_count', 'INT UNSIGNED NOT NULL DEFAULT 0 AFTER completed_rides_count');
  await addColumnIfMissing('users', 'reliability_score', 'DECIMAL(5,2) NOT NULL DEFAULT 100.00 AFTER driver_cancellation_count');
  await addColumnIfMissing('users', 'rating_avg', 'DECIMAL(3,2) NOT NULL DEFAULT 0.00 AFTER reliability_score');
  await addColumnIfMissing('users', 'rating_count', 'INT UNSIGNED NOT NULL DEFAULT 0 AFTER rating_avg');
  await addColumnIfMissing('users', 'driving_skill_avg', 'DECIMAL(3,2) NOT NULL DEFAULT 0.00 AFTER rating_count');
  await addColumnIfMissing('users', 'oauth_provider', 'VARCHAR(30) NULL AFTER driving_skill_avg');
  await addColumnIfMissing('users', 'oauth_subject', 'VARCHAR(190) NULL AFTER oauth_provider');
  await addColumnIfMissing('users', 'wallet_balance', 'DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER oauth_subject');
  await addIndexIfMissing('users', 'idx_users_oauth', 'INDEX idx_users_oauth (oauth_provider, oauth_subject)');

  await addColumnIfMissing('driver_profiles', 'license_expiry', 'DATE NULL AFTER license_number');
  await addColumnIfMissing('driver_profiles', 'license_doc_url', 'VARCHAR(500) NULL AFTER license_expiry');

  await addColumnIfMissing('rides', 'vehicle_id', 'BIGINT UNSIGNED NULL AFTER driver_id');
  await addColumnIfMissing('rides', 'origin_address', 'VARCHAR(255) NULL AFTER origin');
  await addColumnIfMissing('rides', 'origin_lat', 'DECIMAL(10,7) NULL AFTER origin_address');
  await addColumnIfMissing('rides', 'origin_lng', 'DECIMAL(10,7) NULL AFTER origin_lat');
  await addColumnIfMissing('rides', 'dest_address', 'VARCHAR(255) NULL AFTER destination');
  await addColumnIfMissing('rides', 'dest_lat', 'DECIMAL(10,7) NULL AFTER dest_address');
  await addColumnIfMissing('rides', 'dest_lng', 'DECIMAL(10,7) NULL AFTER dest_lat');
  await addColumnIfMissing('rides', 'arrival_at', 'DATETIME NULL AFTER departure_at');
  await addColumnIfMissing('rides', 'distance_km', 'DECIMAL(8,2) NULL AFTER arrival_at');
  await addColumnIfMissing('rides', 'duration_min', 'INT UNSIGNED NULL AFTER distance_km');
  await addColumnIfMissing('rides', 'route_polyline', 'LONGTEXT NULL AFTER duration_min');
  await addColumnIfMissing('rides', 'route_summary', 'VARCHAR(180) NULL AFTER route_polyline');
  await addColumnIfMissing('rides', 'recommended_price', 'DECIMAL(10,2) NULL AFTER price_per_seat');
  await addColumnIfMissing('rides', 'max_2_in_back', 'BOOLEAN NOT NULL DEFAULT FALSE AFTER currency');
  await addColumnIfMissing('rides', 'luggage_size', "ENUM('small','medium','large') NOT NULL DEFAULT 'medium' AFTER max_2_in_back");
  await addColumnIfMissing('rides', 'booking_mode', "ENUM('instant','manual') NOT NULL DEFAULT 'instant' AFTER luggage_size");
  await addColumnIfMissing('rides', 'ladies_only', 'BOOLEAN NOT NULL DEFAULT FALSE AFTER booking_mode');
  await addColumnIfMissing('rides', 'return_ride_id', 'BIGINT UNSIGNED NULL AFTER ladies_only');
  await addColumnIfMissing('rides', 'live_share_token', 'VARCHAR(64) NULL UNIQUE AFTER return_ride_id');
  await addColumnIfMissing('rides', 'current_lat', 'DECIMAL(10,7) NULL AFTER live_share_token');
  await addColumnIfMissing('rides', 'current_lng', 'DECIMAL(10,7) NULL AFTER current_lat');
  await addColumnIfMissing('rides', 'last_location_at', 'DATETIME NULL AFTER current_lng');
  await addColumnIfMissing('rides', 'current_accuracy_m', 'DECIMAL(10,2) NULL AFTER last_location_at');
  await addColumnIfMissing('rides', 'location_observed_at', 'DATETIME NULL AFTER current_accuracy_m');
  await addColumnIfMissing('rides', 'started_at', 'DATETIME NULL AFTER last_location_at');
  await addColumnIfMissing('rides', 'completed_at', 'DATETIME NULL AFTER started_at');
  await db.query(`ALTER TABLE rides MODIFY COLUMN status ENUM('published','in_progress','cancelled','completed') NOT NULL DEFAULT 'published'`);

  await addColumnIfMissing('bookings', 'pickup_stop_order', 'INT UNSIGNED NOT NULL DEFAULT 0 AFTER passenger_id');
  await addColumnIfMissing('bookings', 'dropoff_stop_order', 'INT UNSIGNED NOT NULL DEFAULT 1 AFTER pickup_stop_order');
  await addColumnIfMissing('bookings', 'pickup_name', 'VARCHAR(180) NULL AFTER dropoff_stop_order');
  await addColumnIfMissing('bookings', 'dropoff_name', 'VARCHAR(180) NULL AFTER pickup_name');
  await addColumnIfMissing('bookings', 'seat_price_subtotal', 'DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER seats');
  await addColumnIfMissing('bookings', 'booking_for', "ENUM('self','other') NOT NULL DEFAULT 'self' AFTER passenger_id");
  await addColumnIfMissing('bookings', 'recipient_name', 'VARCHAR(120) NULL AFTER booking_for');
  await addColumnIfMissing('bookings', 'recipient_contact', 'VARCHAR(190) NULL AFTER recipient_name');
  await addColumnIfMissing('bookings', 'offered_price_per_seat', 'DECIMAL(10,2) NULL AFTER recipient_contact');
  await addColumnIfMissing('bookings', 'tip_amount', 'DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER offered_price_per_seat');
  await addColumnIfMissing('bookings', 'service_fee', 'DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER seat_price_subtotal');
  await addColumnIfMissing('bookings', 'discount_amount', 'DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER service_fee');
  await addColumnIfMissing('bookings', 'promo_code', 'VARCHAR(40) NULL AFTER discount_amount');
  await addColumnIfMissing('bookings', 'approval_expires_at', 'DATETIME NULL AFTER status');
  await addColumnIfMissing('bookings', 'ride_start_pin', 'CHAR(4) NULL AFTER approval_expires_at');
  await addColumnIfMissing('bookings', 'pin_verified_at', 'DATETIME NULL AFTER ride_start_pin');
  await addColumnIfMissing('bookings', 'refund_amount', 'DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER pin_verified_at');
  await addColumnIfMissing('bookings', 'cancellation_reason', 'VARCHAR(500) NULL AFTER refund_amount');
  await addColumnIfMissing('bookings', 'cancelled_by', "ENUM('passenger','driver','system') NULL AFTER cancellation_reason");
  await db.query(`ALTER TABLE bookings MODIFY COLUMN payment_method ENUM('cash','direct','card','upi','wallet') NOT NULL DEFAULT 'card'`);
  await db.query(`ALTER TABLE bookings MODIFY COLUMN payment_status ENUM('unpaid','escrow_held','paid','released','refunded','partially_refunded','not_applicable') NOT NULL DEFAULT 'unpaid'`);
  await db.query(`ALTER TABLE bookings MODIFY COLUMN status ENUM('pending_approval','confirmed','declined','expired','cancelled','completed') NOT NULL DEFAULT 'confirmed'`);

  // Backfill ride_stops for legacy rides that don't have stops yet
  const [legacyRides] = await db.query(`
    SELECT r.id, r.origin, r.destination, r.departure_at, r.arrival_at, r.price_per_seat,
           r.origin_lat, r.origin_lng, r.dest_lat, r.dest_lng, r.distance_km
    FROM rides r
    LEFT JOIN ride_stops s ON s.ride_id = r.id
    WHERE s.id IS NULL AND r.origin_lat IS NOT NULL AND r.origin_lng IS NOT NULL
      AND r.dest_lat IS NOT NULL AND r.dest_lng IS NOT NULL
  `);
  for (const r of legacyRides) {
    await db.execute(
      `INSERT INTO ride_stops (ride_id, stop_order, city_name, address, lat, lng, arrival_at, distance_from_start_km, price_from_start)
       VALUES (?, 0, ?, ?, ?, ?, ?, 0, 0),
              (?, 1, ?, ?, ?, ?, ?, ?, ?)`,
      [r.id, r.origin, r.origin, r.origin_lat, r.origin_lng, r.departure_at,
       r.id, r.destination, r.destination, r.dest_lat, r.dest_lng, r.arrival_at,
       r.distance_km || 0, r.price_per_seat]
    );
  }
}

if (require.main === module) {
  runMigrations()
    .then(() => {
      console.log('Database migrations completed successfully.');
      return db.end();
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}

module.exports = { runMigrations };
