CREATE DATABASE IF NOT EXISTS rideshare CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE rideshare;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NULL UNIQUE,
  phone VARCHAR(30) NULL UNIQUE,
  password_hash VARCHAR(255) NULL,
  role ENUM('passenger','driver','admin') NOT NULL DEFAULT 'passenger',
  status ENUM('active','suspended') NOT NULL DEFAULT 'active',
  avatar_url VARCHAR(500) NULL,
  bio VARCHAR(500) NULL,
  gender ENUM('male','female','other','prefer_not_to_say') NOT NULL DEFAULT 'prefer_not_to_say',
  date_of_birth DATE NULL,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  gov_id_status ENUM('none','pending','verified','rejected') NOT NULL DEFAULT 'none',
  gov_id_type VARCHAR(50) NULL,
  gov_id_number_masked VARCHAR(60) NULL,
  gov_id_doc_url VARCHAR(500) NULL,
  gov_id_review_notes VARCHAR(500) NULL,
  chattiness ENUM('bla','blabla','blablabla') NOT NULL DEFAULT 'blabla',
  pref_music ENUM('yes','depends','no') NOT NULL DEFAULT 'depends',
  pref_smoking ENUM('yes','depends','no') NOT NULL DEFAULT 'no',
  pref_pets ENUM('yes','depends','no') NOT NULL DEFAULT 'no',
  completed_rides_count INT UNSIGNED NOT NULL DEFAULT 0,
  driver_cancellation_count INT UNSIGNED NOT NULL DEFAULT 0,
  reliability_score DECIMAL(5,2) NOT NULL DEFAULT 100.00,
  rating_avg DECIMAL(3,2) NOT NULL DEFAULT 0.00,
  rating_count INT UNSIGNED NOT NULL DEFAULT 0,
  driving_skill_avg DECIMAL(3,2) NOT NULL DEFAULT 0.00,
  oauth_provider VARCHAR(30) NULL,
  oauth_subject VARCHAR(190) NULL,
  wallet_balance DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_users_oauth (oauth_provider, oauth_subject)
);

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
);

CREATE TABLE IF NOT EXISTS driver_profiles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL UNIQUE,
  phone VARCHAR(30),
  license_number VARCHAR(100),
  license_expiry DATE NULL,
  license_doc_url VARCHAR(500) NULL,
  vehicle_make VARCHAR(100),
  vehicle_model VARCHAR(100),
  vehicle_plate VARCHAR(40),
  document_notes TEXT,
  verification_status ENUM('pending','verified','rejected') NOT NULL DEFAULT 'pending',
  review_notes TEXT,
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_driver_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_driver_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS vehicles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  make VARCHAR(100) NOT NULL,
  model VARCHAR(100) NOT NULL,
  year SMALLINT UNSIGNED NULL,
  color VARCHAR(50) NOT NULL DEFAULT 'Silver',
  license_plate VARCHAR(40) NOT NULL,
  vehicle_type ENUM('hatchback','sedan','suv','mpv','ev','luxury','motorcycle','scooter') NOT NULL DEFAULT 'sedan',
  seats_capacity INT UNSIGNED NOT NULL DEFAULT 4,
  comfort_features JSON NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_vehicles_user (user_id),
  CONSTRAINT fk_vehicle_user FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS rides (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  driver_id BIGINT UNSIGNED NOT NULL,
  vehicle_id BIGINT UNSIGNED NULL,
  origin VARCHAR(180) NOT NULL,
  origin_address VARCHAR(255) NULL,
  origin_lat DECIMAL(10,7) NULL,
  origin_lng DECIMAL(10,7) NULL,
  destination VARCHAR(180) NOT NULL,
  dest_address VARCHAR(255) NULL,
  dest_lat DECIMAL(10,7) NULL,
  dest_lng DECIMAL(10,7) NULL,
  departure_at DATETIME NOT NULL,
  arrival_at DATETIME NULL,
  distance_km DECIMAL(8,2) NULL,
  duration_min INT UNSIGNED NULL,
  route_polyline LONGTEXT NULL,
  route_summary VARCHAR(180) NULL,
  seats_total INT UNSIGNED NOT NULL,
  seats_available INT UNSIGNED NOT NULL,
  price_per_seat DECIMAL(10,2) NOT NULL,
  recommended_price DECIMAL(10,2) NULL,
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  max_2_in_back BOOLEAN NOT NULL DEFAULT FALSE,
  luggage_size ENUM('small','medium','large') NOT NULL DEFAULT 'medium',
  booking_mode ENUM('instant','manual') NOT NULL DEFAULT 'instant',
  ladies_only BOOLEAN NOT NULL DEFAULT FALSE,
  return_ride_id BIGINT UNSIGNED NULL,
  live_share_token VARCHAR(64) NULL UNIQUE,
  current_lat DECIMAL(10,7) NULL,
  current_lng DECIMAL(10,7) NULL,
  last_location_at DATETIME NULL,
  current_accuracy_m DECIMAL(10,2) NULL,
  location_observed_at DATETIME NULL,
  started_at DATETIME NULL,
  completed_at DATETIME NULL,
  notes VARCHAR(1000),
  status ENUM('published','in_progress','cancelled','completed') NOT NULL DEFAULT 'published',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_ride_search (status, departure_at, origin, destination),
  CONSTRAINT fk_ride_driver FOREIGN KEY (driver_id) REFERENCES users(id),
  CONSTRAINT fk_ride_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL,
  CHECK (seats_total > 0),
  CHECK (seats_available <= seats_total),
  CHECK (price_per_seat >= 0)
);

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
);

CREATE TABLE IF NOT EXISTS bookings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  ride_id BIGINT UNSIGNED NOT NULL,
  passenger_id BIGINT UNSIGNED NOT NULL,
  booking_for ENUM('self','other') NOT NULL DEFAULT 'self',
  recipient_name VARCHAR(120) NULL,
  recipient_contact VARCHAR(190) NULL,
  offered_price_per_seat DECIMAL(10,2) NULL,
  tip_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  pickup_stop_order INT UNSIGNED NOT NULL DEFAULT 0,
  dropoff_stop_order INT UNSIGNED NOT NULL DEFAULT 1,
  pickup_name VARCHAR(180) NULL,
  dropoff_name VARCHAR(180) NULL,
  seats INT UNSIGNED NOT NULL,
  seat_price_subtotal DECIMAL(10,2) NOT NULL DEFAULT 0,
  service_fee DECIMAL(10,2) NOT NULL DEFAULT 0,
  discount_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  promo_code VARCHAR(40) NULL,
  total_price DECIMAL(10,2) NOT NULL,
  payment_method ENUM('cash','direct','card','upi','wallet') NOT NULL DEFAULT 'card',
  payment_status ENUM('unpaid','escrow_held','paid','released','refunded','partially_refunded','not_applicable') NOT NULL DEFAULT 'unpaid',
  status ENUM('pending_approval','confirmed','declined','expired','cancelled','completed') NOT NULL DEFAULT 'confirmed',
  approval_expires_at DATETIME NULL,
  ride_start_pin CHAR(4) NULL,
  pin_verified_at DATETIME NULL,
  refund_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  cancellation_reason VARCHAR(500) NULL,
  cancelled_by ENUM('passenger','driver','system') NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cancelled_at DATETIME NULL,
  INDEX idx_booking_passenger (passenger_id, created_at),
  INDEX idx_booking_ride (ride_id, status),
  CONSTRAINT fk_booking_ride FOREIGN KEY (ride_id) REFERENCES rides(id),
  CONSTRAINT fk_booking_passenger FOREIGN KEY (passenger_id) REFERENCES users(id),
  CHECK (seats > 0),
  CHECK (total_price >= 0)
);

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
);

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
);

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
);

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
);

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
);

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
);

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
);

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
);

CREATE TABLE IF NOT EXISTS reports (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  reporter_id BIGINT UNSIGNED NOT NULL,
  reported_user_id BIGINT UNSIGNED NULL,
  ride_id BIGINT UNSIGNED NULL,
  category ENUM('safety','no_show','pricing_abuse','harassment','fake_profile','spam','repeated_cancellation','malicious_content','other') NOT NULL DEFAULT 'other',
  description TEXT NOT NULL,
  status ENUM('open','investigating','resolved','dismissed') NOT NULL DEFAULT 'open',
  admin_notes TEXT NULL,
  resolved_by BIGINT UNSIGNED NULL,
  resolved_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_reports_status (status, created_at),
  CONSTRAINT fk_rep_reporter FOREIGN KEY (reporter_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  admin_id BIGINT UNSIGNED NOT NULL,
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(50) NOT NULL,
  entity_id BIGINT UNSIGNED NOT NULL,
  details JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_audit_admin FOREIGN KEY (admin_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS subscription_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  months INT UNSIGNED NOT NULL,
  quoted_price DECIMAL(10,2) NULL,
  status ENUM('pending','approved','declined') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_subscription_requests_user (user_id, status),
  CONSTRAINT fk_subscription_request_user FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  request_id BIGINT UNSIGNED NOT NULL UNIQUE,
  starts_at DATETIME NOT NULL,
  ends_at DATETIME NOT NULL,
  INDEX idx_subscriptions_user (user_id, ends_at),
  CONSTRAINT fk_subscription_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_subscription_request FOREIGN KEY (request_id) REFERENCES subscription_requests(id)
);

CREATE TABLE IF NOT EXISTS driver_vehicle_media (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  category ENUM('front','rear','side','interior','condition','extra') NOT NULL,
  kind ENUM('photo','video') NOT NULL,
  media_url VARCHAR(1000) NOT NULL,
  UNIQUE KEY uq_driver_media_category (user_id, category),
  CONSTRAINT fk_driver_media_user FOREIGN KEY (user_id) REFERENCES users(id)
);
