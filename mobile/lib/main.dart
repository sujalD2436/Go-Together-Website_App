import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'screens.dart';

void main() => runApp(const GoTogetherApp());

class GoTogetherApp extends StatefulWidget {
  const GoTogetherApp({super.key});

  @override
  State<GoTogetherApp> createState() => _GoTogetherAppState();
}

class _GoTogetherAppState extends State<GoTogetherApp> {
  final GoTogetherApi _api = GoTogetherApi();
  AppSession? _session;
  bool _ready = false;

  @override
  void initState() {
    super.initState();
    _restoreSession();
  }

  Future<void> _restoreSession() async {
    final preferences = await SharedPreferences.getInstance();
    final saved = preferences.getString('gt_session');
    AppSession? restoredSession;
    var migrateLegacySession = false;
    if (saved != null) {
      try {
        restoredSession = AppSession.fromJson(
          Map<String, dynamic>.from(jsonDecode(saved) as Map),
        );
      } catch (_) {
        await preferences.remove('gt_session');
      }
    } else {
      final oldToken = preferences.getString('token');
      if (oldToken != null && oldToken.isNotEmpty) {
        migrateLegacySession = true;
        restoredSession = AppSession(
          token: oldToken,
          user: AppUser(
              id: null,
              name: 'GoTogether member',
              email: '',
              role: preferences.getString('role') ?? 'passenger'),
        );
      }
    }
    _api.token = restoredSession?.token ?? '';
    _session = restoredSession;
    if (mounted) setState(() => _ready = true);
    if (restoredSession != null) {
      _validateSession(restoredSession, preferences,
          migrateLegacy: migrateLegacySession);
    }
  }

  Future<void> _validateSession(
      AppSession restored, SharedPreferences preferences,
      {bool migrateLegacy = false}) async {
    try {
      final response = await _api.get('/me');
      if (_session?.token != restored.token) return;
      final user =
          AppUser.fromJson(Map<String, dynamic>.from(response['user'] as Map));
      final refreshed = AppSession(token: restored.token, user: user);
      await preferences.setString('gt_session', jsonEncode(refreshed.toJson()));
      if (migrateLegacy) {
        await preferences.remove('token');
        await preferences.remove('role');
      }
      if (mounted) setState(() => _session = refreshed);
    } on ApiException catch (error) {
      if (_session?.token == restored.token &&
          (error.statusCode == 401 || error.statusCode == 403)) {
        await _logout();
      }
    } catch (_) {}
  }

  Future<void> _acceptSession(AppSession session) async {
    _api.token = session.token;
    final preferences = await SharedPreferences.getInstance();
    await preferences.setString('gt_session', jsonEncode(session.toJson()));
    await preferences.remove('token');
    await preferences.remove('role');
    if (mounted) setState(() => _session = session);
  }

  Future<void> _logout() async {
    _api.token = '';
    final preferences = await SharedPreferences.getInstance();
    await preferences.remove('gt_session');
    await preferences.remove('token');
    await preferences.remove('role');
    if (mounted) setState(() => _session = null);
  }

  @override
  Widget build(BuildContext context) {
    final scheme = ColorScheme.fromSeed(seedColor: forest).copyWith(
      primary: forest,
      onPrimary: Colors.white,
      secondary: const Color(0xffd78468),
      surface: paper,
    );
    return MaterialApp(
      title: 'GoTogether',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: scheme,
        scaffoldBackgroundColor: paper,
        appBarTheme: const AppBarTheme(
          backgroundColor: paper,
          foregroundColor: forestDark,
          surfaceTintColor: Colors.transparent,
          elevation: 0,
          centerTitle: false,
        ),
        inputDecorationTheme: InputDecorationTheme(
          filled: true,
          fillColor: Colors.white,
          contentPadding:
              const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
          border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(12),
              borderSide: const BorderSide(color: Color(0xffdce5dd))),
          enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(12),
              borderSide: const BorderSide(color: Color(0xffdce5dd))),
          focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(12),
              borderSide: const BorderSide(color: forest, width: 1.5)),
          labelStyle: const TextStyle(color: mutedInk, fontSize: 12),
          helperStyle: const TextStyle(color: mutedInk, fontSize: 9),
        ),
        filledButtonTheme: FilledButtonThemeData(
            style: FilledButton.styleFrom(
          backgroundColor: forest,
          foregroundColor: Colors.white,
          minimumSize: const Size(0, 47),
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          textStyle: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
        )),
        outlinedButtonTheme: OutlinedButtonThemeData(
            style: OutlinedButton.styleFrom(
          foregroundColor: forestDark,
          minimumSize: const Size(0, 45),
          side: const BorderSide(color: Color(0xffcfddd4)),
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          textStyle: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
        )),
      ),
      home: _ready
          ? MainShell(
              api: _api,
              session: _session,
              onAuthenticated: _acceptSession,
              onLogout: _logout)
          : const _BootSplash(),
    );
  }
}

class _BootSplash extends StatelessWidget {
  const _BootSplash();
  @override
  Widget build(BuildContext context) => const Scaffold(
        body: Center(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
          GoMark(size: 62),
          SizedBox(height: 13),
          BrandLockup(),
          SizedBox(height: 8),
          Text('Good trips are better shared.',
              style: TextStyle(color: mutedInk, fontSize: 12)),
          SizedBox(height: 24),
          SizedBox(
              width: 20,
              height: 20,
              child: CircularProgressIndicator(strokeWidth: 2)),
        ])),
      );
}

class MainShell extends StatefulWidget {
  const MainShell(
      {super.key,
      required this.api,
      required this.session,
      required this.onAuthenticated,
      required this.onLogout});
  final GoTogetherApi api;
  final AppSession? session;
  final Future<void> Function(AppSession) onAuthenticated;
  final Future<void> Function() onLogout;

  @override
  State<MainShell> createState() => MainShellState();
}

class MainShellState extends State<MainShell> {
  int _selectedTab = 0;
  String _presetOrigin = '';
  String _presetDestination = '';
  int _presetVersion = 0;
  int _tripsVersion = 0;

  void selectTab(int index) => setState(() {
        _selectedTab = index.clamp(0, 3).toInt();
        if (_selectedTab == 2) _tripsVersion++;
      });

  Future<AppSession?> _openAuth() async {
    final session = await Navigator.of(context).push<AppSession>(
      MaterialPageRoute(builder: (_) => AuthPage(api: widget.api)),
    );
    if (session != null) await widget.onAuthenticated(session);
    return session;
  }

  Future<void> _openRide(Ride ride) => Navigator.of(context).push<void>(
        MaterialPageRoute(
            builder: (_) => RideDetailsPage(
                  api: widget.api,
                  rideId: ride.id,
                  user: widget.session?.user,
                  onLogin: _openAuth,
                  onTrips: () => selectTab(2),
                  onHome: () => selectTab(0),
                )),
      );

  Future<void> _openDriverTools() async {
    if (widget.session?.user.role != 'driver') {
      showNotice(context, 'Driver tools are available to driver accounts.',
          error: true);
      return;
    }
    await Navigator.of(context).push<void>(
      MaterialPageRoute(builder: (_) => DriverToolsPage(api: widget.api)),
    );
  }

  void _openPresetRoute(String origin, String destination) {
    setState(() {
      _presetOrigin = origin;
      _presetDestination = destination;
      _presetVersion++;
      _selectedTab = 1;
    });
  }

  @override
  Widget build(BuildContext context) {
    final user = widget.session?.user;
    final pages = <Widget>[
      HomePage(
          user: user, onFind: () => selectTab(1), onRoute: _openPresetRoute),
      SearchPage(
        key: ValueKey('search-$_presetVersion'),
        api: widget.api,
        onRideTap: _openRide,
        initialOrigin: _presetOrigin,
        initialDestination: _presetDestination,
      ),
      TripsPage(
          key: ValueKey('trips-$_tripsVersion'),
          api: widget.api,
          user: user,
          onLogin: _openAuth,
          onFind: () => selectTab(1)),
      ProfilePage(
        user: user,
        onLogin: _openAuth,
        onLogout: widget.onLogout,
        onTrips: () => selectTab(2),
        onFind: () => selectTab(1),
        onDriverTools: _openDriverTools,
      ),
    ];
    return Scaffold(
      appBar: AppBar(
        title: const BrandLockup(compact: true),
        actions: [
          if (user == null)
            Padding(
                padding: const EdgeInsets.only(right: 12),
                child: TextButton(
                  onPressed: _openAuth,
                  child: const Text('Log in'),
                ))
          else
            Padding(
                padding: const EdgeInsets.only(right: 16),
                child: InkWell(
                  borderRadius: BorderRadius.circular(30),
                  onTap: () => selectTab(3),
                  child: CircleAvatar(
                      radius: 17,
                      backgroundColor: forest,
                      child: Text(
                          user.name.trim().isEmpty
                              ? 'G'
                              : user.name.trim()[0].toUpperCase(),
                          style: const TextStyle(
                              color: Colors.white,
                              fontSize: 12,
                              fontWeight: FontWeight.w800))),
                )),
        ],
      ),
      body: IndexedStack(index: _selectedTab, children: pages),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _selectedTab,
        onDestinationSelected: selectTab,
        destinations: const [
          NavigationDestination(
              icon: Icon(Icons.home_outlined),
              selectedIcon: Icon(Icons.home),
              label: 'Home'),
          NavigationDestination(icon: Icon(Icons.search), label: 'Search'),
          NavigationDestination(
              icon: Icon(Icons.luggage_outlined),
              selectedIcon: Icon(Icons.luggage),
              label: 'My trips'),
          NavigationDestination(
              icon: Icon(Icons.person_outline),
              selectedIcon: Icon(Icons.person),
              label: 'Profile'),
        ],
      ),
    );
  }
}
