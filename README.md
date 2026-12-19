# GoTogether

GoTogether is an original, GoTogether-branded intercity carpooling product with a responsive website, an Express/MySQL API, and a Flutter app. It includes BlaBlaCar-style ride sharing flows such as route search, stopovers, booking, chat, payment sandbox, blind post-trip reviews, live trip sharing, and safety moderation.

## Project layout

- `web/` — responsive website client.
- `mobile/` — Flutter app with Android and Flutter Web runners.
- `backend/` — Express API and business logic.
- `database/schema.sql` — local MySQL schema.
- `.vscode/` — VS Code tasks and launch profiles.

## Requirements

- Website-only: Node.js 20 or newer, npm, MySQL 8, and Python 3.
- Flutter SDK and Android Studio are only needed for the optional mobile app.

## Website-only quick start

1. Start the local MySQL service and ensure `database/schema.sql` has been run once.
2. Ensure `backend/.env` has the correct local MySQL password and a `WEB_ORIGIN` that includes `http://localhost:8080`. If the file does not exist yet, copy `backend/.env.example` to `backend/.env` first.
3. From **Terminal → Run Task**, start **GoTogether: API** and **GoTogether: Website** in separate terminals. The API uses port 4000 and the website uses port 8080.
4. For a populated HR walkthrough, run **GoTogether: Seed web demo rides** from **Terminal → Run Task**. It adds fictional Pune–Mumbai, Delhi–Jaipur, and Bengaluru–Mysuru listings to the local database; repeated runs reuse upcoming listings.
5. Open [http://localhost:8080](http://localhost:8080). Search Pune to Mumbai to see a sample ride and its stopover details.

To show it to HR on a call, share the browser window showing `localhost:8080`. That address is local to your computer, so HR cannot open it from another computer unless the project is hosted. The local API and website bind to your computer only. The web preview does not require Flutter or an Android emulator.

### Location search and sign-in providers

- Leaving-from and going-to fields offer place suggestions as you type. **Choose on map** opens a clickable Leaflet map with reverse address lookup. The local demo uses Photon search and OpenStreetMap map tiles without an API key. Public endpoints are fair-use services without an availability guarantee; use a hosted or self-hosted geocoder and tile provider before launching a public production service.
- Phone OTP works in local development. With no Twilio credentials, the API returns a development-only code that the page fills in automatically; it is not an SMS. Real SMS delivery needs `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_FROM_NUMBER` in `backend/.env`.
- Google and Apple buttons provide an explicitly labelled local demo sign-in when provider credentials are absent. For real Google sign-in, set `GOOGLE_OAUTH_CLIENT_ID` to a Web OAuth client ID. For real Apple sign-in, set `APPLE_OAUTH_CLIENT_ID` to a configured Services ID and register the site domain and return URL in Apple Developer. Keep local demo sign-in out of production by setting `OAUTH_SANDBOX_ENABLED=false` and `NODE_ENV=production`.

## Run from VS Code

1. Open this project folder in VS Code. Install the **Flutter** and **Dart** extensions only if you also plan to run the mobile app.
2. Create the local database. In MySQL Workbench, open and execute `database/schema.sql` (it creates the `rideshare` database and tables).
3. In the VS Code terminal, create the backend environment file only if it does not already exist:

   ```powershell
   if (-not (Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
   ```

   Set `DB_PASSWORD` to your local MySQL password and replace `JWT_SECRET` with a random value of at least 32 characters. Keep `WEB_ORIGIN` set to `http://localhost:8080,http://localhost:8081,http://127.0.0.1:8080,http://127.0.0.1:8081` for local website and Flutter Web use.

   Install the backend packages once from the VS Code terminal:

   ```powershell
   cd backend
   npm install
   cd ..
   ```

4. Use **Terminal → Run Task** to start **GoTogether: API** and **GoTogether: Website** in separate terminals. Or run them yourself:

   ```powershell
   cd backend
   npm install
   npm run dev
   ```

   ```powershell
   cd web
   py -m http.server 8080 --bind 127.0.0.1
   ```

   The API listens on `http://localhost:4000`; the website is at [http://localhost:8080](http://localhost:8080).

5. To use admin features, create your first admin from another terminal:

   ```powershell
   cd backend
   npm run create-admin -- admin@example.com "ChooseAStrongPassword123!" "Platform Admin"
   ```

6. In **Run and Debug**, select **GoTogether Flutter (Chrome)** for a quick app preview. Select **GoTogether Flutter (Android)** after starting an emulator in Android Studio. The app launches from `mobile/lib/main.dart`.

## Run the Flutter app from a terminal

Install dependencies once:

```powershell
cd mobile
..\flutter\bin\flutter.bat pub get
```

For a Chrome app preview, keep the API running and use:

```powershell
..\flutter\bin\flutter.bat run -d chrome --web-port 8081 --dart-define=API_BASE_URL=http://localhost:4000/api
```

For an Android emulator, start an emulator in Android Studio's Device Manager, then run:

```powershell
..\flutter\bin\flutter.bat devices
..\flutter\bin\flutter.bat run -d <device-id> --dart-define=API_BASE_URL=http://10.0.2.2:4000/api
```

`10.0.2.2` is the Android emulator's address for the development computer. For a physical Android phone, use the computer's LAN IP instead, for example `--dart-define=API_BASE_URL=http://192.168.1.20:4000/api`; both devices must be on the same network and the firewall must allow port 4000. Local Android debug builds allow HTTP for development. Use HTTPS for a deployed API.

## VS Code shortcuts

- **GoTogether: API** — starts the backend in watch mode.
- **GoTogether: Website** — serves `web/` on port 8080.
- **GoTogether: Seed web demo rides** — adds fictional upcoming sample rides for a local website walkthrough.
- **GoTogether Flutter (Chrome)** — runs the Flutter app in Chrome and points it at the local API.
- **GoTogether Flutter (Android)** — runs the Flutter app on the selected Android emulator.

The standalone website and Flutter app are separate clients; both use the same API and database. The mobile tasks are optional when you only want to present the website.

## Android Gradle and Java troubleshooting

The `flutter/` folder at the repository root is the Flutter SDK used to build the app. Its `dev/` and `examples/` folders contain Flutter's own test projects; do not edit their Gradle files for GoTogether. The Android project you should open is under `mobile/android/`.

GoTogether is configured with Android Gradle Plugin 9.1.1, Gradle 9.3.1, Kotlin Gradle Plugin 2.4.10, and Java 17 bytecode. Gradle 9 needs a Java 17+ runtime. The VS Code message in this workspace is caused by Java not being installed or detected, so the Gradle upgrade button cannot fix it by itself.

Install Android Studio and its Android SDK, then check the bundled JDK path. If Flutter does not detect it automatically, set Flutter to Android Studio's JDK from the VS Code terminal:

```powershell
flutter config --jdk-dir="C:\Program Files\Android\Android Studio\jbr"
flutter doctor -v
flutter doctor --android-licenses
```

If Android Studio is installed somewhere else, use its `jbr` folder instead. In `flutter doctor -v`, confirm the Java version is 17 or later and that the Android toolchain is checked. Then reload VS Code and run **Dart: Restart Analysis Server**. The repository workspace settings hide and exclude the bundled SDK from routine analysis so its internal TODOs do not fill the Problems panel.

## Checks

```powershell
cd backend
npm test -- --test-concurrency=1
cd ../mobile
..\flutter\bin\flutter.bat analyze
```

Before deployment, configure HTTPS, production secrets, backups, monitoring, privacy/legal pages, and local transport and insurance requirements. Payment integrations in this project use sandbox/direct-payment flows.
