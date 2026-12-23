# Render deployment planning

This repository has a static website and a Node API backed by MySQL. The current change set is incomplete for public launch. Use a staging environment for evaluation only.

## Services

The root `render.yaml` defines a free staging Web Service. It builds the website and API together and serves the generated website from the same address as the API. The build command installs both packages and builds `web/dist`. The start command is `npm start --prefix backend`. Render supplies `PORT`. The health path `/api/ready` checks for the required database tables and columns.

Connect the repository to Render and select the Blueprint. The service needs a separately provisioned MySQL database and the application's existing required settings before it can start. No external service has been provisioned by this repository. The free service may sleep when idle.

For a separate static deployment, use root directory `web`, build command `npm ci && npm run build`, and publish directory `dist`. Set `GOTOGETHER_API_BASE` at build time to the API base URL ending in `/api`. Optional ad settings `ADSENSE_CLIENT_ID` and `ADSENSE_SLOT_ID` must be supplied together after approval. See [AdSense notes](adsense.md).

Render references [Blueprints](https://render.com/docs/infrastructure-as-code), [web services](https://render.com/docs/web-services), [static sites](https://render.com/docs/static-sites), and [health checks](https://render.com/docs/health-checks) describe these settings.

## Data and external services

- Provision a persistent MySQL 8 database. The API uses `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME`. Initialize a new database with `database/schema.sql` and review `node src/db/migrate.js` from the backend directory before applying it to an existing database. Back up existing data first.
- Set `NODE_ENV` to `production` for the hosted API. Production configuration and legacy sign-in/payment behavior require review before public access.
- Email delivery, subscription billing through Razorpay, and persistent object storage for driver media are still outstanding. No live credentials or external accounts were configured here.
- `PHOTON_BASE_URL` and `OSRM_BASE_URL` can point to your chosen Photon and OSRM services. The public defaults require availability and usage terms suitable for the expected traffic. Google AdSense approval and final brand assets are separate external steps.

## Staging checks

1. Confirm the API health URL responds and the website loads from its hosted URL.
2. Check that the website uses the deployed API and that database-backed ride search works.
3. Exercise vehicle filtering, a cash booking, driver approval of an offer, and location sharing with permission granted and denied.
4. Check both participants’ reviews and report submission using staging accounts.
5. Verify the unfinished launch requirements with the responsible engineering team before accepting real customers.
