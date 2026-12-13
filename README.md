# RideShare Starter (original BlaBlaCar-style ride-sharing starter)

A starter project for an original ride-sharing brand, with a Node.js/Express API, MySQL schema, responsive website, and Flutter Android starter app.

## Included
- Email/password registration and login (bcrypt + JWT)
- Passenger/driver roles
- Driver profile submission and admin verification
- Publish rides, search rides, seat availability
- Booking, cancellation, booking history
- Admin endpoints for verification and ride/booking oversight
- Cash/direct-payment workflow (no payment gateway)
- Basic responsive web client
- Flutter starter screen that calls the API
- MySQL schema and seed admin instructions

## Stack
- API: Node.js 20+, Express, mysql2, JWT, bcryptjs, Helmet
- DB: MySQL 8+
- Website: plain HTML/CSS/JavaScript (starter; easy to migrate to React)
- Android: Flutter starter

## Important before production
This is a starter, not a production-certified service. Add rate limiting, email/phone verification, password reset, audit logs, request validation, monitoring, backups, privacy/legal pages, abuse reporting, and security testing. Do not store raw passwords or secrets in source control. Verify driver identity/document authenticity manually before enabling rides. Cash/direct payment means the platform does not process or guarantee payment. Consult local legal, insurance, tax, and transport requirements.

## 1. Database setup
Create a MySQL database and run:
```bash
mysql -u root -p < database/schema.sql
```
This creates `rideshare` tables. Configure the DB credentials in `backend/.env`.

## 2. Start backend
```bash
cd backend
cp .env.example .env
npm install
npm run dev
```
Default API: `http://localhost:4000`

Create the first admin safely:
```bash
npm run create-admin -- admin@example.com "ChangeThisPassword123!" "Platform Admin"
```
Set a strong password and change it after first login. Do not expose the admin creation command on a public server.

## 3. Run website
Serve `web/` through a local static server. For example:
```bash
cd web
python -m http.server 8080
```
Open `http://localhost:8080`. Update `API_BASE` in `web/app.js` if needed. For a phone to reach your development machine, use the machine's LAN IP, not `localhost`.

## 4. Android app
The Flutter client includes sign-in/sign-up, ride search, ride details, seat booking, trip history, profile, driver verification, and ride publishing. The existing web admin console remains the place to approve drivers and manage the community.

Install Flutter and Android Studio. This starter currently contains the Dart client source but not the generated Android platform folder. From `mobile/`, create that folder once:
```bash
flutter create . --platforms=android
```

Then install packages and run on an Android emulator:
```bash
flutter pub get
flutter run
```

The emulator uses `http://10.0.2.2:4000/api` by default. For a physical phone on the same network as the development computer, use the computer's LAN IP:
```bash
flutter run --dart-define=API_BASE_URL=http://YOUR_COMPUTER_LAN_IP:4000/api
```

Keep the GoTogether API running on port 4000. Make sure the phone and computer share a network and the computer firewall allows the API connection. Replace the local HTTP address with the production HTTPS API address before release.

## API overview
- `POST /api/auth/register` `{name,email,password,role}` where role is `passenger` or `driver`
- `POST /api/auth/login` `{email,password}`
- `GET /api/me` (Bearer token)
- `POST /api/drivers/profile` (driver; `{phone,licenseNumber,vehicleMake,vehicleModel,vehiclePlate,documentNotes}`)
- `POST /api/rides` (verified driver; `{origin,destination,departureAt,seatsTotal,pricePerSeat,currency,notes}`)
- `GET /api/rides/search?origin=Pune&destination=Mumbai&date=2026-10-25&seats=1`
- `GET /api/rides/:id`
- `POST /api/bookings` `{rideId,seats}` (passenger; cash/direct payment)
- `GET /api/bookings/my`
- `POST /api/bookings/:id/cancel`
- `GET /api/admin/drivers?status=pending` (admin)
- `POST /api/admin/drivers/:id/verify` `{status:"verified"|"rejected",reviewNotes}`
- `GET /api/admin/overview` (admin)
- `GET /api/admin/rides` (admin)
- `GET /api/admin/bookings` (admin)

Dates should be ISO 8601 strings. All API times are stored as UTC in MySQL; client should send ISO timestamps including timezone.

## Default local admin
There is no hard-coded admin password. Create an admin using the CLI command above.
