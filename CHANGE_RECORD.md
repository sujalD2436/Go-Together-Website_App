# GoTogether change record

## Files

| Path | Action | Change |
| --- | --- | --- |
| `.vscode/tasks.json` | Updated | Removed the demo-ride seed task. |
| `README.md` | Updated | Documented current setup, checks, deployment notes and unfinished launch work. |
| `backend/.env.example` | Updated | Added optional Photon and OSRM URLs, free allowance and membership quote settings. |
| `backend/package.json` | Updated | Removed the demo seed command and added database status and product migration commands. |
| `backend/src/seedDemo.js` | Deleted | Removed the fictional ride and user seeder. Existing database records were not deleted. |
| `backend/src/adapters/geoAdapter.js` | Updated | Replaced the local place directory, invented coordinates and generated routes with Photon and OSRM requests. Added timeouts and unavailable-service errors. |
| `backend/src/db/migrate.js` | Updated | Added booking, vehicle, report, location, membership and vehicle media tables or fields. Removed default promo seeding and used stored coordinates for legacy stop backfill. |
| `backend/src/db/migrateProductData.js` | Created | Added a local, additive migration for missing product columns and tables. Applied it to the configured local database. |
| `backend/src/db/productDataStatus.js` | Created | Added a read-only database identity and record-count report. |
| `backend/src/routes/rideRoutes.js` | Updated | Passed vehicle category to route pricing. |
| `backend/src/server.js` | Updated | Served the built website in production, added database readiness checks and mounted membership routes. |
| `backend/src/routes/adminRoutes.js` | Updated | Included vehicle media in driver review and required five views for approval. |
| `backend/src/routes/subscriptionRoutes.js` | Created | Added plan, allowance, request and staff decision endpoints. |
| `backend/src/services/bookingService.js` | Updated | Added recipient, offer and tip fields, bounded offers, driver approval for offers and tips, cash-only totals and booking allowance checks. Removed the simulated online booking branch. |
| `backend/src/services/pricingService.js` | Updated | Added a two-wheeler estimate rate while preserving the default car rate. |
| `backend/src/services/profileService.js` | Updated | Added motorcycle and scooter types, one-passenger capacity, vehicle media submission and profile preference fields in the response. |
| `backend/src/services/subscriptionService.js` | Created | Added configurable plans, booking allowances, requests and complimentary membership grants. |
| `backend/src/services/vehicleMediaService.js` | Created | Recorded distinct hosted vehicle views for staff review. |
| `backend/src/services/rideService.js` | Updated | Used the selected vehicle for capacity and pricing and included the traveller name in driver booking views. |
| `backend/src/services/routeMatchingService.js` | Updated | Added category filtering and removed invented fallback coordinates. Kept text search available during provider outages. |
| `backend/src/services/safetyService.js` | Updated | Stored location accuracy and observation time and accepted additional report categories. |
| `database/schema.sql` | Updated | Added the corresponding fields, membership tables and vehicle media table for fresh databases. |
| `web/app.js` | Updated | Added recipient, offer and tip controls, request responses, category synchronization, GPS display, membership screens, hosted vehicle media forms and profile editing. Used the shared API URL and fixed the post-publish form reset. |
| `web/build.mjs` | Updated | Included new assets and guide page and generated optional AdSense configuration. |
| `web/index.html` | Updated | Added hero slideshow, vehicle selectors, driver media form, membership screens, profile editor and guide link. |
| `web/js/main.js` | Updated | Initialized the slideshow. |
| `web/js/state.js` | Updated | Shared the hosted API base fallback and improved connection messaging. |
| `web/styles/extensions.css` | Updated | Styled the banner, controls, guide, advertisement area and membership, media and profile forms. |
| `web/types.d.ts` | Updated | Declared the optional ad configuration. |
| `backend/tests/geography.test.js` | Created | Tested selected coordinates and provider failure behavior. |
| `backend/tests/membership.test.js` | Created | Tested plan configuration and vehicle media requirements. |
| `backend/tests/product.integration.cjs` | Created | Checked migrations, membership allowances, staff grants and driver media against a temporary local MySQL database. |
| `backend/tests/vehiclePricing.test.js` | Created | Tested vehicle pricing and segment fares. |
| `docs/adsense.md` | Created | Recorded placement guidance and build settings. |
| `docs/deployment.md` | Created | Recorded Render service settings, staging checks and launch gaps. |
| `render.yaml` | Created | Defined a single staging service for the website and API. |
| `web/assets/adsense-config.js` | Created | Disabled ads by default until configured. |
| `web/assets/gotogether-plan.svg` | Created | Original trip-planning banner illustration. |
| `web/assets/gotogether-route.svg` | Created | Original route banner illustration. |
| `web/assets/gotogether-share.svg` | Created | Original shared-ride banner illustration. |
| `web/js/guide-ads.js` | Created | Loaded the optional guide advertisement and hid empty placements. |
| `web/js/slideshow.js` | Created | Added slide navigation, pause and reduced-motion handling. |
| `web/travel-guide.html` | Created | Added a standalone travel guide with an optional ad placement. |
| `CHANGE_RECORD.md` | Created | Recorded this change set and its limitations. |

## Architecture and flows

The website calls the Node API, which reads and writes MySQL. Vehicle type on a garage vehicle determines the category used in ride matching and pricing. A booking records the purchaser, optional traveller contact, offered price and tip. Offers and tips create a pending request for the driver to accept or decline. Booking totals are settled in cash.

The trip screen requests browser location permission and sends coordinates, accuracy and observation time while sharing is active. The shared trip view refreshes periodically and marks old positions as last known. Reports use the existing moderation workflow. Existing two-way review functionality remains in place.

Photon supplies place search and reverse lookup. OSRM supplies routes. Provider failure now stops route planning with an error. The slideshow accepts separate brand and image values for future Ksetrapati artwork. AdSense is optional and confined to the standalone guide.

## Verification

Passed `npm run lint`, `npm run typecheck` and `npm run build` from `web/`. Passed `node --test backend/tests/geography.test.js backend/tests/vehiclePricing.test.js backend/tests/membership.test.js` with seven tests. Syntax checks passed for modified backend JavaScript. `git diff --check` reported no whitespace errors.

The Render build steps also passed locally with `npm ci --no-audit --prefix backend`, `npm ci --no-audit --prefix web`, and `npm run build --prefix web`. The hosted readiness check has not been exercised against a provisioned database.

The new isolated MySQL product check passed with `node tests/product.integration.cjs` from `backend/`. It created and removed its own temporary database. The full legacy integration suite and live provider checks were not run. No live database migration, external billing, mail delivery, storage upload or hosted deployment was performed.

## Incomplete requirements

Email-only OTP, removal of legacy sign-in flows, Razorpay subscription billing, direct driver media uploads and managed storage, automated cancellation strikes and account locking remain unfinished. Membership requests grant complimentary access through staff review and do not collect payments. Legacy payment and authentication paths still exist. This change set is not a production release.
