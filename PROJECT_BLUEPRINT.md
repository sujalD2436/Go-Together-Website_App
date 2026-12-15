# GoTogether — BlaBlaCar 1:1 Functional Clone Blueprint

> **Audit Date:** 2026-12-13  
> **Workspace:** `c:\Users\samir\Desktop\Go-Together-Website_App`

---

## 1. Existing Inventory (Phase 0 Audit)

### Tech Stack Detected
- **Backend Runtime & Framework:** Node.js (`v24.18.0`), Express (`^4.21.2`), `helmet`, `cors`, `express-rate-limit`, `dotenv` (`backend/src/server.js`, monolithic single-file router).
- **Database:** MySQL 8.4 (`MySQL84` service running on `127.0.0.1:3306`, schema `rideshare` via `mysql2/promise` in `backend/src/config/database.js`).
- **Authentication:** Custom JWT (`jsonwebtoken`) + `bcryptjs` password hashing (`backend/src/middleware/auth.js`).
- **Web Frontend:** Vanilla HTML5 / CSS3 / ES6 JS SPA (`web/index.html`, `web/style.css`, `web/app.js`) with CSS custom properties (`--teal`, `--teal-deep`, `--mint`, `--amber`, `--coral`, `--paper`, etc.).
- **Mobile Frontend:** Flutter / Dart GoTogether app (`mobile/pubspec.yaml`, `mobile/lib/main.dart`, `mobile/lib/api.dart`, `mobile/lib/screens.dart`) using `http` and `shared_preferences`, with Android and Flutter Web runners.

### Currently Implemented Features
1. **Database (`database/schema.sql`):**
   - `users` (id, name, email, password_hash, role `passenger|driver|admin`, status `active|suspended`, created_at)
   - `driver_profiles` (user_id, phone, license_number, vehicle_make, vehicle_model, vehicle_plate, document_notes, verification_status, review_notes, reviewed_by, reviewed_at)
   - `rides` (driver_id, origin, destination, departure_at, seats_total, seats_available, price_per_seat, currency, notes, status)
   - `bookings` (ride_id, passenger_id, seats, total_price, payment_method `cash|direct`, payment_status, status, cancelled_at)
   - `admin_audit_logs` (admin_id, action, entity_type, entity_id, details)
2. **Backend API (`backend/src/server.js`):**
   - `GET /api/health`
   - `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/me`
   - `POST /api/drivers/profile`, `GET /api/drivers/profile`
   - `POST /api/rides`, `GET /api/rides/search` (basic `LIKE` on `origin`/`destination` and exact `DATE(departure_at)`), `GET /api/rides/:id`
   - `POST /api/bookings` (transactional `FOR UPDATE` seat decrement), `GET /api/bookings/my`, `POST /api/bookings/:id/cancel`
   - `GET /api/admin/overview`, `GET /api/admin/drivers`, `POST /api/admin/drivers/:id/verify`, `GET /api/admin/rides`, `GET /api/admin/bookings`, `POST /api/admin/users/:id/suspend`
3. **Web & Mobile Clients:**
   - Responsive GoTogether website and Flutter app with account access, ride search and publishing, trip details and booking, profiles, driver verification, trip history, post-trip reviews, safety reports, and live trip tracking. The web console also includes driver and ID review, report moderation, promotions, and platform metrics.

---

## 2. Gap Analysis vs. Master Functional Specification (1:1 BlaBlaCar Parity)

| Domain | Existing State | Missing Gaps to Build |
| :--- | :--- | :--- |
| **1. Accounts, Profiles & Trust** | Basic email/pass + `passenger`/`driver` role split | Phone OTP login/signup, OAuth (Google/Apple) adapter flow, dual-capability members (anyone can book AND publish once driver/vehicle verified), public member profile page, bio, member-since, dynamic **Experience Level** (`Newcomer` → `Intermediate` → `Experienced` → `Ambassador`), Phone/Email/Govt ID/Driver's License verification flows, **BlaBla Meter** (`Bla`/`BlaBla`/`BlaBlaBla`), Music/Smoking/Pets toggles, **Vehicle Garage** (multi-car CRUD with type, color, plate, comfort features). |
| **2. Publish a Ride (Driver)** | Flat origin/dest text + seats + price | Autocomplete geocoding (`Nominatim` + offline city index fallback), interactive map with multiple route alternatives (OSRM polylines, distance, ETA), **Stopovers / Intermediate Waypoints** (`A → B → C`), one-click **Publish Return Ride**, **Max 2 in the back** toggle, **Luggage size** (`Small`/`Medium`/`Large`), **Ladies-Only** option, **Booking Mode** (`Instant` vs `Manual Approval` with countdown), **Dynamic Cost-Sharing Pricing Engine** (distance + fuel/toll estimate, min/max caps, proportional segment pricing). |
| **3. Search & Discovery** | `LIKE` string match on endpoints only | Radius/proximity origin & destination matching, **Stopover Segment Matching** (`A→B`, `B→C`, `A→C`), walking distance badges (color-coded proximity), full ride cards (times, duration, pickup/dropoff landmarks, verified/rating/max-2/instant/ladies-only badges), Sorting (earliest, lowest price, closest departure, closest arrival, shortest), Filters (4 time slots, verified only, instant only, max 2 in back, smoking/pets, ladies-only), **Ride Alerts** (save query + notifications). |
| **4. Details, Booking & Inventory** | Flat `seats_available` on whole ride | Interactive route map with pickup/drop-off pins, co-passenger verified avatars preview, **Segment-Aware Atomic Seat Locking** across stopover legs (`A→B` + `B→C` share capacity independently from `A→C`), Manual Approval request queue + countdown expiry, time-tiered cancellation/refund rules (`>24h`, `<24h`, post-departure) + driver reliability penalty tracking. |
| **5. Real-Time Messaging & Q&A** | None | Pre-booking public/direct Q&A with contact masking (blocks phone/email bypass), Post-booking 1-on-1 & group trip chat (SSE/WebSocket real-time updates + quick presets + live location pin sharing), real-time notification bell/feed. |
| **6. Payments, Escrow & Payouts** | Cash/Direct text note only | Checkout breakdown (Seat price + Platform Service Fee), Promo code engine, Payment Gateway Adapter (Razorpay/Stripe/Wallet sandbox), **Escrow Hold & Release** (4-digit Ride Start PIN/OTP or trip completion trigger), Driver Wallet & Payout Ledger, downloadable/viewable Passenger Receipts & Driver Payout Statements. |
| **7. Ratings & Safety Suite** | Basic admin driver verify only | Two-way **Blind Review System** (1–5 star ratings with labels + written review + driving skill, hidden until both submit or 14 days expire), **Live Trip Sharing** public read-only tracking URL (`/track/:token`), **Report User / Report Ride** modal & queue, upgraded **Admin Moderation Console** (Govt ID + License verification, disputes/reports, promo codes, platform metrics). |
| **8. Architecture & Extensibility** | Monolithic `server.js` & `app.js` | Modular backend (`services/`, `adapters/`, `routes/`, `utils/`), centralized UI design tokens (`web/styles/` + modular `web/js/`), automated integration test suite, `.env.example` documentation, resilient offline/free fallbacks for Maps/SMS/OAuth/Payments. |

---

## 3. Phased Execution Roadmap

- [x] **Milestone 1: Core Schema, Modular Architecture, Auth & Trust Profiles**
  - Expand `database/schema.sql` + automated idempotent migration script (`backend/src/db/migrate.js`) covering all new entities (user profiles, verifications, vehicles, ride stopovers, ride segments, bookings segments/PIN/escrow, messages, Q&A, payments/wallet/promos, reviews, ride alerts, live tracking, reports).
  - Refactor `backend/src/` into modular layers: `config/`, `db/`, `middleware/`, `adapters/` (`geoAdapter`, `smsAdapter`, `oauthAdapter`, `paymentAdapter`), `services/` (`authService`, `profileService`, `pricingService`, `routeMatchingService`, `bookingService`, `messagingService`, `paymentService`, `reviewService`, `notificationService`), `routes/`.
  - Implement Email/Password, Phone OTP login/signup, OAuth sandbox/adapter, Public Member Profiles, Experience Level computation, Govt ID & License upload/verification, Travel Preferences (`Bla`/`BlaBla`/`BlaBlaBla` + Music/Smoking/Pets), and Vehicle Garage CRUD.
- [x] **Milestone 2: Geospatial Engine, Publish Ride & Cost-Sharing Pricing**
  - Build `geoAdapter` (OpenStreetMap Nominatim + OSRM routing with resilient local Indian/global intercity coordinates & route fallback).
  - Build `pricingService` (cost-sharing distance formula, fuel/toll estimates, min/max price caps, proportional segment pricing).
  - Implement Publish Ride API & interactive Leaflet UI: Origin/Destination autocomplete, multi-route alternative selection on map, Stopovers/Waypoints builder, Return Ride one-click publishing, Max 2 in back, Luggage size, Ladies-only, Instant vs Manual booking mode.
- [x] **Milestone 3: Search, Stopover Route Matching, Filters & Ride Alerts**
  - Build `routeMatchingService` to match direct and intermediate stopover pairs `(stop_i -> stop_j)` with Haversine walking proximity calculations.
  - Implement sorting (5 modes) and filtering (time slots, verified, instant, max 2, smoking, pets, ladies-only).
  - Implement Ride Alerts CRUD + automatic matching notifications when new rides are published.
  - Upgrade Web Search UI with rich BlaBlaCar ride cards, proximity badges, filter sidebar, and Ride Alert subscription button.
- [x] **Milestone 4: Ride Details, Segment-Aware Atomic Booking & Cancellation**
  - Build `bookingService` with MySQL `FOR UPDATE` transactional segment-level capacity checks (`ride_segment_inventory` or dynamic overlap check over ordered stops).
  - Support Instant confirmation vs Manual Approval requests with countdown expiration (`pending_approval` -> `accepted`/`declined`/`expired`).
  - Implement Co-passenger preview, Ride Start 4-digit PIN generation, and time-tiered cancellation/refund calculation + driver reliability score tracking.
- [x] **Milestone 5: Real-Time Messaging, Pre-Booking Q&A & Notifications**
  - Add SSE (`GET /api/events/stream`) real-time event bus + `notificationService` for instant delivery of messages, booking updates, and ride alerts.
  - Implement Pre-Booking Q&A with regex contact masking (phones, emails, URLs) to prevent off-platform bypass.
  - Implement Post-Booking Private/Group Trip Chat with quick-action presets and live location pin sharing.
- [x] **Milestone 6: Checkout, Payments, Escrow & Driver Payouts**
  - Build `paymentService` & `paymentAdapter` (Card/UPI/Wallet sandbox + promo code validator).
  - Implement Checkout breakdown (seat subtotal + platform fee - promo discount = total), Escrow hold on booking, Escrow release via 4-digit Ride Start PIN verification or trip completion, Driver Wallet balance, Payout withdrawal requests, and downloadable/viewable Receipts & Payout Statements.
- [x] **Milestone 7: Two-Way Blind Ratings, Live Trip Sharing, Safety & Admin Moderation**
  - Build `reviewService` with two-way blind reveal logic (revealed when both submit OR 14 days post-completion) + driving skill ratings + dynamic user rating & experience level recalculation.
  - Implement Live Trip Sharing public read-only route (`/track/:token` & API) and Report User/Ride workflow.
  - Upgrade Admin Moderation Dashboard (ID/License verification queue, Driver verification, Reports/Disputes resolution, Promo code manager, Platform metrics) and sync Flutter client models/endpoints (`mobile/`).
  - Run comprehensive end-to-end automated API & DB verification tests + manual UI walk-through across all user flows.
  - Verification completed: all 8 backend integration suites pass; Flutter analysis passes and the Flutter Web build succeeds; frontend/backend syntax checks pass; manual walkthrough covered passenger review/report, public live tracking, and ID/report/promo moderation flows. Android runner files are generated; a local Android SDK is needed to build or launch the Android target.
