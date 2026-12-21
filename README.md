# GoTogether

GoTogether is a responsive intercity carpooling website with an Express API and MySQL database. It supports ride search, publishing, booking, messaging, payments in sandbox mode, reviews, trip sharing, and moderation.

## Project layout

- `web/` contains the HTML, CSS, and JavaScript website.
- `backend/` contains the API, database access, and integration tests.
- `database/schema.sql` creates the local database and tables.
- `.vscode/` contains website and API tasks.

## Run locally

Install Node.js 20.19 or 22.13 and newer supported releases, npm, MySQL 8, and Python 3. Start MySQL and run `database/schema.sql` in MySQL Workbench once to create the `rideshare` database.

From the project root, copy the example environment file if you do not already have one. Set the database connection values in `backend/.env` for your local installation and fill in the required application settings.

```powershell
if (-not (Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
cd backend
npm install
```

For a new local database, run migrations and add the default promo codes. Review migrations before running them against an existing database.

```powershell
node src/db/migrate.js
```

Start the API from the `backend` folder.

```powershell
npm run dev
```

Leave the API running on port 4000. In a second terminal, from the project root, run the website.

```powershell
cd web
py -m http.server 8080 --bind 127.0.0.1
```

Open [http://localhost:8080](http://localhost:8080). The API health endpoint is [http://localhost:4000/api/health](http://localhost:4000/api/health).

In VS Code, **Terminal → Run Task** also offers **GoTogether: API**, **GoTogether: Website**, and **GoTogether: Seed web demo rides**. The seed task adds fictional upcoming listings for a walkthrough. Search Pune to Mumbai to see an example.

To present the site on a call, share the browser window. The local address is only available on your computer.

## Location search and sign-in

The location fields use Photon for suggestions and reverse lookup, with Leaflet and OpenStreetMap tiles for the map picker. Public services have usage limits and no availability guarantee. A hosted or self-hosted provider is appropriate for public deployment.

In local development, phone sign-in displays a development code when SMS delivery is not configured. Google and Apple offer labelled local demo identities when provider credentials are absent. Real SMS and account sign-in require the corresponding provider settings in `backend/.env`.

## Build and checks

Install website development dependencies and run the checks and build.

```powershell
cd web
npm ci
npm run lint
npm run typecheck
npm run build
```

The build writes static files to `web/dist/`. It defaults to the local API. Set `GOTOGETHER_API_BASE` to the deployed API URL before building for another environment.

```powershell
$env:GOTOGETHER_API_BASE = "https://api.example.com/api"
npm run build
Remove-Item Env:GOTOGETHER_API_BASE
```

Backend integration tests use MySQL and create and remove test records. Run them against a separate test database with the schema installed, never against a database containing live data. Set `DB_NAME` to that test database in the terminal before running the suite.

```powershell
cd backend
npm ci
$env:DB_NAME = "rideshare_test"
npm test -- --test-concurrency=1
Remove-Item Env:DB_NAME
```

The test database must exist before running the suite. Payment integrations use sandbox or direct-payment flows.
