# GoTogether

GoTogether is a responsive intercity ride-sharing website with a Node.js API and MySQL database.

## Repository

- `web/` contains the website and static build.
- `backend/` contains the API and tests.
- `database/schema.sql` contains the initial MySQL schema.
- `docs/deployment.md` describes the proposed Render setup and outstanding launch requirements.
- `docs/adsense.md` covers the optional travel-guide ad placement.
- `CHANGE_RECORD.md` records this change set.

## Local development

Install Node.js, npm and MySQL 8. Create a local database using `database/schema.sql`, then configure the database connection in `backend/.env`. Copy `backend/.env.example` if no local file exists. Existing databases should be backed up before running migrations.

From the repository root, run

```powershell
if (-not (Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
cd backend
npm ci
node src/db/migrate.js
npm run dev
```

In a second terminal, from the repository root, run

```powershell
cd web
npm ci
py -m http.server 8080 --bind 127.0.0.1
```

Open [http://localhost:8080](http://localhost:8080). The API health endpoint is [http://localhost:4000/api/health](http://localhost:4000/api/health). VS Code also provides API and website tasks under **Terminal → Run Task**.

Location suggestions and maps depend on external providers. Browser location sharing requires permission and a supported browser context. Keep the trip screen open while sharing.

## Website checks

```powershell
cd web
npm ci
npm run lint
npm run typecheck
npm run build
```

The output is in `web/dist/`. Set `GOTOGETHER_API_BASE` to the API base URL when building a separate hosted website. See the deployment notes before publishing.

## Current launch limitations

This change set is not ready for public production use. Email OTP, subscription billing, direct media uploads, automated abuse detection and account locking remain unfinished. Legacy sign-in and payment features remain in the repository. Existing integration tests require a separate MySQL test database and some cover legacy flows. Do not run them against live customer data.

## Membership and vehicle media

Membership requests and ride allowances are available under Profile. The default free allowance is three rides. Configure `FREE_RIDE_LIMIT` and optional `SUBSCRIPTION_PRICE_1_MONTH`, `SUBSCRIPTION_PRICE_3_MONTH`, `SUBSCRIPTION_PRICE_6_MONTH` and `SUBSCRIPTION_PRICE_12_MONTH` in the backend environment. Prices are displayed in INR. Requests do not collect payment. Administrators can grant complimentary access or decline a request.

Confirmed and completed bookings count toward the free allowance. Pending requests reserve an allowance until they expire or are declined. Cancelled bookings do not count. Active memberships allow further bookings until expiry.

Driver submissions require five distinct hosted media links covering front, rear, side, interior or seat, and condition. The optional sixth link is for another view. Reviewers can open these links in the admin console. Direct file upload and managed media storage are not implemented.

To run the isolated local MySQL product check from `backend/`, use `node tests/product.integration.cjs`. It creates and removes a uniquely named temporary database on the local server. It requires permission to create databases.

## Check the connected database

From `backend/`, run `npm run db:status` to see the configured MySQL database and product record counts. It does not print individual records. The website and API can be opened together at [http://127.0.0.1:4000](http://127.0.0.1:4000) after starting `npm start` in `backend/`.

Profile edits are saved through the API when you select **Save profile**. Rides, bookings, reviews, reports and membership requests are saved when their forms are submitted. Search text and unsaved edits are temporary. Login and logout events are not recorded by the product data workflow.

For an existing local database missing the newer product tables, run `npm run db:migrate-product` from `backend/`. The migration adds product columns and tables and extends the vehicle and report options. It only runs against a local MySQL host.
