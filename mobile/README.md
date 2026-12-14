# GoTogether Flutter app

The Flutter client can run in Chrome or Android. From this directory, install packages with `flutter pub get`.

- Chrome: `flutter run -d chrome --web-port 8081 --dart-define=API_BASE_URL=http://localhost:4000/api`
- Android emulator: `flutter run -d <device-id> --dart-define=API_BASE_URL=http://10.0.2.2:4000/api`

Start the GoTogether API first. For setup, database configuration, and VS Code launch profiles, see the repository [README](../README.md).
