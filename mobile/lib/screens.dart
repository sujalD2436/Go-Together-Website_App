import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'api.dart';

typedef LoginRequest = Future<AppSession?> Function();

const Color forest = Color(0xff176b55);
const Color forestDark = Color(0xff124f41);
const Color mint = Color(0xffe8f2ea);
const Color paper = Color(0xfff7f8f5);
const Color mutedInk = Color(0xff718078);
const Color coral = Color(0xffd88468);

String money(num amount) =>
    '₹${amount.toStringAsFixed(amount % 1 == 0 ? 0 : 2)}';

String shortDate(DateTime date) =>
    '${_weekday(date.weekday)}, ${date.day} ${_month(date.month)}';

String dateAndTime(DateTime date) => '${shortDate(date)} · ${_clock(date)}';

String _weekday(int day) =>
    const ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][day - 1];

String _month(int month) => const [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec'
    ][month - 1];

void showNotice(BuildContext context, String message, {bool error = false}) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(
      content: Text(message),
      backgroundColor: error ? const Color(0xff9d4f42) : forestDark,
      behavior: SnackBarBehavior.floating,
    ));
}

class GoMark extends StatelessWidget {
  const GoMark({super.key, this.size = 42});
  final double size;

  @override
  Widget build(BuildContext context) => Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: const Color(0xffefc56e),
          borderRadius: BorderRadius.only(
            topLeft: Radius.circular(size * .34),
            topRight: Radius.circular(size * .34),
            bottomRight: Radius.circular(size * .34),
            bottomLeft: Radius.circular(size * .1),
          ),
        ),
        child: Text('g',
            style: TextStyle(
              color: forestDark,
              fontSize: size * .65,
              height: 1,
              fontWeight: FontWeight.w900,
              fontStyle: FontStyle.italic,
            )),
      );
}

class BrandLockup extends StatelessWidget {
  const BrandLockup({super.key, this.compact = false});
  final bool compact;

  @override
  Widget build(BuildContext context) => Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          GoMark(size: compact ? 32 : 42),
          SizedBox(width: compact ? 8 : 10),
          Text.rich(TextSpan(children: [
            TextSpan(
                text: 'go',
                style: TextStyle(
                  color: forestDark,
                  fontWeight: FontWeight.w800,
                  fontSize: compact ? 18 : 21,
                  letterSpacing: -1,
                )),
            TextSpan(
                text: 'together',
                style: TextStyle(
                  color: forestDark,
                  fontWeight: FontWeight.w400,
                  fontSize: compact ? 18 : 21,
                  letterSpacing: -1,
                )),
          ])),
        ],
      );
}

class Eyebrow extends StatelessWidget {
  const Eyebrow(this.text, {super.key});
  final String text;

  @override
  Widget build(BuildContext context) => Text(
        text.toUpperCase(),
        style: const TextStyle(
          color: forest,
          fontSize: 10,
          fontWeight: FontWeight.w800,
          letterSpacing: 1.35,
        ),
      );
}

class SoftCard extends StatelessWidget {
  const SoftCard(
      {super.key,
      required this.child,
      this.padding = const EdgeInsets.all(18)});
  final Widget child;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        padding: padding,
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: const Color(0xffe6ebe6)),
          boxShadow: const [
            BoxShadow(
              color: Color(0x0c17382c),
              blurRadius: 22,
              offset: Offset(0, 7),
            )
          ],
        ),
        child: child,
      );
}

class EmptyState extends StatelessWidget {
  const EmptyState(
      {super.key,
      required this.icon,
      required this.title,
      required this.message,
      this.action});
  final IconData icon;
  final String title;
  final String message;
  final Widget? action;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 32, horizontal: 14),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Container(
              width: 52,
              height: 52,
              decoration: BoxDecoration(
                  color: mint, borderRadius: BorderRadius.circular(17)),
              child: Icon(icon, color: forest, size: 25)),
          const SizedBox(height: 13),
          Text(title,
              textAlign: TextAlign.center,
              style:
                  const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
          const SizedBox(height: 5),
          Text(message,
              textAlign: TextAlign.center,
              style:
                  const TextStyle(color: mutedInk, fontSize: 12, height: 1.45)),
          if (action != null) ...[const SizedBox(height: 16), action!],
        ]),
      );
}

class RideCard extends StatelessWidget {
  const RideCard({super.key, required this.ride, required this.onTap});
  final Ride ride;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: onTap,
        child: Ink(
          padding: const EdgeInsets.all(17),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: const Color(0xffe4eae4)),
          ),
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              const Icon(Icons.calendar_today_outlined,
                  size: 14, color: forest),
              const SizedBox(width: 7),
              Expanded(
                  child: Text(shortDate(ride.departureAt),
                      style: const TextStyle(color: mutedInk, fontSize: 11))),
              _Pill(
                  '${ride.seatsAvailable} ${ride.seatsAvailable == 1 ? 'seat' : 'seats'} left'),
            ]),
            const SizedBox(height: 17),
            Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
              Expanded(
                  child: _RoutePoint(
                      city: ride.origin, time: _clock(ride.departureAt))),
              Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  child: Icon(Icons.more_horiz, color: Colors.grey.shade400)),
              Expanded(
                  child: _RoutePoint(
                      city: ride.destination, time: 'Arrival', alignEnd: true)),
            ]),
            const Padding(
                padding: EdgeInsets.symmetric(vertical: 13),
                child: Divider(height: 1)),
            Row(children: [
              CircleAvatar(
                  radius: 15,
                  backgroundColor: mint,
                  child: Text(_initial(ride.driverName),
                      style: const TextStyle(
                          color: forest,
                          fontSize: 11,
                          fontWeight: FontWeight.w800))),
              const SizedBox(width: 8),
              Expanded(
                  child: Text(ride.driverName,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 11, color: mutedInk))),
              Text('${money(ride.pricePerSeat)}  ',
                  style: const TextStyle(
                      color: forestDark,
                      fontSize: 16,
                      fontWeight: FontWeight.w800)),
              const Text('/ seat',
                  style: TextStyle(color: mutedInk, fontSize: 10)),
            ]),
            const SizedBox(height: 14),
            SizedBox(
                width: double.infinity,
                child: OutlinedButton(
                  onPressed: onTap,
                  child: const Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text('View ride details'),
                        Icon(Icons.arrow_forward, size: 17),
                      ]),
                )),
          ]),
        ),
      );
}

class _RoutePoint extends StatelessWidget {
  const _RoutePoint(
      {required this.city, required this.time, this.alignEnd = false});
  final String city;
  final String time;
  final bool alignEnd;

  @override
  Widget build(BuildContext context) => Column(
        crossAxisAlignment:
            alignEnd ? CrossAxisAlignment.end : CrossAxisAlignment.start,
        children: [
          Text(time,
              style:
                  const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
          const SizedBox(height: 2),
          Text(city,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(color: mutedInk, fontSize: 11)),
        ],
      );
}

class _Pill extends StatelessWidget {
  const _Pill(this.text, {this.good = false});
  final String text;
  final bool good;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
        decoration: BoxDecoration(
          color: good ? const Color(0xffe4f2e7) : const Color(0xffeff3ee),
          borderRadius: BorderRadius.circular(20),
        ),
        child: Text(text,
            style: TextStyle(
              color: good ? forest : const Color(0xff63746a),
              fontSize: 9,
              fontWeight: FontWeight.w700,
            )),
      );
}

String _initial(String value) =>
    value.trim().isEmpty ? 'G' : value.trim()[0].toUpperCase();
String _clock(DateTime date) {
  final hour = date.hour % 12 == 0 ? 12 : date.hour % 12;
  return '$hour:${date.minute.toString().padLeft(2, '0')} ${date.hour >= 12 ? 'PM' : 'AM'}';
}

class AuthPage extends StatefulWidget {
  const AuthPage({super.key, required this.api});
  final GoTogetherApi api;

  @override
  State<AuthPage> createState() => _AuthPageState();
}

class _AuthPageState extends State<AuthPage> {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _register = false;
  bool _loading = false;
  bool _showPassword = false;
  String _role = 'passenger';
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final session = _register
          ? await widget.api.register(
              name: _name.text.trim(),
              email: _email.text.trim(),
              password: _password.text,
              role: _role)
          : await widget.api.login(_email.text.trim(), _password.text);
      if (mounted) Navigator.of(context).pop(session);
    } on ApiException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
            leading: const BackButton(),
            title: const BrandLockup(compact: true)),
        body: SafeArea(
            child: Center(
                child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(22, 18, 22, 30),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 460),
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Eyebrow('Welcome to GoTogether'),
              const SizedBox(height: 8),
              Text(_register ? 'Let’s get going.' : 'Good to see you.',
                  style: const TextStyle(
                      fontSize: 32,
                      height: 1.1,
                      fontWeight: FontWeight.w800,
                      letterSpacing: -1.1)),
              const SizedBox(height: 7),
              Text(
                  _register
                      ? 'Create an account and find your next shared journey.'
                      : 'Log in and pick up where your journey left off.',
                  style: const TextStyle(color: mutedInk, fontSize: 13)),
              const SizedBox(height: 22),
              Container(
                  padding: const EdgeInsets.all(4),
                  decoration: BoxDecoration(
                      color: const Color(0xffedf2ed),
                      borderRadius: BorderRadius.circular(13)),
                  child: Row(children: [
                    _AuthTab(
                        label: 'Log in',
                        selected: !_register,
                        onTap: () => setState(() {
                              _register = false;
                              _error = null;
                            })),
                    _AuthTab(
                        label: 'Create account',
                        selected: _register,
                        onTap: () => setState(() {
                              _register = true;
                              _error = null;
                            })),
                  ])),
              const SizedBox(height: 20),
              if (_error != null) _ErrorBanner(_error!),
              Form(
                  key: _formKey,
                  child: Column(children: [
                    if (_register) ...[
                      TextFormField(
                          controller: _name,
                          textCapitalization: TextCapitalization.words,
                          decoration: const InputDecoration(
                              labelText: 'Your name',
                              prefixIcon: Icon(Icons.person_outline)),
                          validator: (value) =>
                              (value == null || value.trim().isEmpty)
                                  ? 'Enter your name.'
                                  : null),
                      const SizedBox(height: 13),
                    ],
                    TextFormField(
                        controller: _email,
                        keyboardType: TextInputType.emailAddress,
                        decoration: const InputDecoration(
                            labelText: 'Email address',
                            prefixIcon: Icon(Icons.mail_outline)),
                        validator: (value) =>
                            (value == null || !value.contains('@'))
                                ? 'Enter a valid email address.'
                                : null),
                    const SizedBox(height: 13),
                    TextFormField(
                        controller: _password,
                        obscureText: !_showPassword,
                        decoration: InputDecoration(
                            labelText: 'Password',
                            prefixIcon: const Icon(Icons.lock_outline),
                            suffixIcon: IconButton(
                                onPressed: () => setState(
                                    () => _showPassword = !_showPassword),
                                icon: Icon(_showPassword
                                    ? Icons.visibility_off_outlined
                                    : Icons.visibility_outlined))),
                        validator: (value) =>
                            (value == null || value.length < 10)
                                ? 'Use at least 10 characters.'
                                : null),
                    if (_register) ...[
                      const SizedBox(height: 13),
                      DropdownButtonFormField<String>(
                          initialValue: _role,
                          decoration: const InputDecoration(
                              labelText: 'I’m joining as',
                              prefixIcon: Icon(Icons.groups_outlined)),
                          items: const [
                            DropdownMenuItem(
                                value: 'passenger', child: Text('A passenger')),
                            DropdownMenuItem(
                                value: 'driver', child: Text('A driver')),
                          ],
                          onChanged: (value) {
                            if (value != null) setState(() => _role = value);
                          }),
                    ],
                    const SizedBox(height: 18),
                    SizedBox(
                        width: double.infinity,
                        child: FilledButton(
                          onPressed: _loading ? null : _submit,
                          child: _loading
                              ? const SizedBox(
                                  width: 19,
                                  height: 19,
                                  child:
                                      CircularProgressIndicator(strokeWidth: 2))
                              : Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                      Text(_register
                                          ? 'Create my account'
                                          : 'Log in'),
                                      const SizedBox(width: 9),
                                      const Icon(Icons.arrow_forward, size: 17),
                                    ]),
                        )),
                  ])),
              const SizedBox(height: 17),
              const Text('Be kind, respectful and safe on every shared ride.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: mutedInk, fontSize: 11)),
            ]),
          ),
        ))),
      );
}

class _AuthTab extends StatelessWidget {
  const _AuthTab(
      {required this.label, required this.selected, required this.onTap});
  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Expanded(
          child: TextButton(
        onPressed: onTap,
        style: TextButton.styleFrom(
          backgroundColor: selected ? Colors.white : Colors.transparent,
          foregroundColor: selected ? forestDark : mutedInk,
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        ),
        child: Text(label,
            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
      ));
}

class _ErrorBanner extends StatelessWidget {
  const _ErrorBanner(this.message);
  final String message;

  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        margin: const EdgeInsets.only(bottom: 14),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
            color: const Color(0xfffff2ee),
            borderRadius: BorderRadius.circular(11)),
        child: Text(message,
            style: const TextStyle(color: Color(0xff9d4f42), fontSize: 12)),
      );
}

class HomePage extends StatelessWidget {
  const HomePage(
      {super.key,
      required this.user,
      required this.onFind,
      required this.onRoute});
  final AppUser? user;
  final VoidCallback onFind;
  final void Function(String origin, String destination) onRoute;

  @override
  Widget build(BuildContext context) =>
      ListView(padding: const EdgeInsets.fromLTRB(18, 17, 18, 28), children: [
        Container(
          padding: const EdgeInsets.all(22),
          constraints: const BoxConstraints(minHeight: 235),
          decoration: BoxDecoration(
              color: mint, borderRadius: BorderRadius.circular(24)),
          child: Stack(children: [
            Positioned(right: -4, bottom: 1, child: _JourneyIllustration()),
            SizedBox(
                width: 260,
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Eyebrow('The journey is better together'),
                      const SizedBox(height: 13),
                      Text(
                          user == null
                              ? 'Your next seat is waiting.'
                              : 'Ready for your next trip, ${user!.name.split(' ').first}?',
                          style: const TextStyle(
                              fontSize: 31,
                              height: 1.06,
                              fontWeight: FontWeight.w800,
                              letterSpacing: -1.2)),
                      const SizedBox(height: 9),
                      const Text(
                          'Find a ride that fits your plans. Meet good people along the way.',
                          style: TextStyle(
                              color: mutedInk, fontSize: 12, height: 1.4)),
                      const SizedBox(height: 16),
                      FilledButton.icon(
                          onPressed: onFind,
                          icon: const Icon(Icons.search, size: 18),
                          label: const Text('Find a ride')),
                    ])),
          ]),
        ),
        const SizedBox(height: 22),
        SoftCard(
            padding: const EdgeInsets.all(19),
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Eyebrow('Go somewhere'),
              const SizedBox(height: 4),
              const Text('Find your ride',
                  style: TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w800,
                      letterSpacing: -.5)),
              const SizedBox(height: 12),
              SizedBox(
                  width: double.infinity,
                  child: FilledButton.icon(
                      onPressed: onFind,
                      icon: const Icon(Icons.route_outlined),
                      label: const Text('Search available rides'))),
            ])),
        const SizedBox(height: 24),
        Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          const Expanded(
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                Eyebrow('A little inspiration'),
                SizedBox(height: 4),
                Text('Popular journeys',
                    style: TextStyle(
                        fontSize: 19,
                        fontWeight: FontWeight.w800,
                        letterSpacing: -.5)),
              ])),
          TextButton(onPressed: onFind, child: const Text('See routes')),
        ]),
        const SizedBox(height: 9),
        _DestinationCard(
            cityFrom: 'Pune',
            cityTo: 'Mumbai',
            note: 'City breaks & weekend plans',
            color: const Color(0xffe9f0df),
            onTap: () => onRoute('Pune', 'Mumbai')),
        const SizedBox(height: 9),
        _DestinationCard(
            cityFrom: 'Delhi',
            cityTo: 'Jaipur',
            note: 'Colourful streets await',
            color: const Color(0xfff3e8dc),
            onTap: () => onRoute('Delhi', 'Jaipur')),
        const SizedBox(height: 9),
        _DestinationCard(
            cityFrom: 'Bengaluru',
            cityTo: 'Mysuru',
            note: 'An easy weekend escape',
            color: const Color(0xffe8edde),
            onTap: () => onRoute('Bengaluru', 'Mysuru')),
        const SizedBox(height: 21),
        const Row(children: [
          Icon(Icons.verified_user_outlined, size: 18, color: forest),
          SizedBox(width: 9),
          Expanded(
              child: Text(
                  'Travel with verified drivers and arrange payment directly.',
                  style: TextStyle(color: mutedInk, fontSize: 11)))
        ])
      ]);
}

class _JourneyIllustration extends StatelessWidget {
  @override
  Widget build(BuildContext context) => SizedBox(
      width: 132,
      height: 140,
      child: Stack(alignment: Alignment.center, children: [
        Positioned(
            top: 3,
            right: 14,
            child: Container(
                width: 50,
                height: 50,
                decoration: const BoxDecoration(
                    color: Color(0xffefc56e), shape: BoxShape.circle))),
        Positioned(
            bottom: 5,
            right: -21,
            child: Container(
                width: 170,
                height: 75,
                decoration: const BoxDecoration(
                    color: Color(0xffa9cbb0),
                    borderRadius:
                        BorderRadius.all(Radius.elliptical(100, 70))))),
        Positioned(
            bottom: 0,
            left: -35,
            child: Container(
                width: 185,
                height: 56,
                decoration: const BoxDecoration(
                    color: Color(0xff70a98a),
                    borderRadius:
                        BorderRadius.all(Radius.elliptical(100, 70))))),
        Positioned(
            bottom: 42,
            right: 15,
            child: Transform.rotate(
                angle: -.06,
                child: Container(
                    width: 82,
                    height: 29,
                    decoration: BoxDecoration(
                        color: const Color(0xfff6f4e8),
                        borderRadius: BorderRadius.circular(22)),
                    child: const Row(
                        mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                        children: [
                          Icon(Icons.circle, size: 11, color: forestDark),
                          Icon(Icons.circle, size: 11, color: forestDark),
                        ])))),
      ]));
}

class _DestinationCard extends StatelessWidget {
  const _DestinationCard(
      {required this.cityFrom,
      required this.cityTo,
      required this.note,
      required this.color,
      required this.onTap});
  final String cityFrom;
  final String cityTo;
  final String note;
  final Color color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Material(
        color: color,
        borderRadius: BorderRadius.circular(17),
        child: InkWell(
            borderRadius: BorderRadius.circular(17),
            onTap: onTap,
            child: Padding(
                padding:
                    const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                child: Row(children: [
                  Expanded(
                      child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                        Text('$cityFrom  →  $cityTo',
                            style: const TextStyle(
                                fontSize: 16, fontWeight: FontWeight.w800)),
                        const SizedBox(height: 3),
                        Text(note,
                            style:
                                const TextStyle(color: mutedInk, fontSize: 10)),
                      ])),
                  const Icon(Icons.arrow_forward, color: forest, size: 18),
                ]))),
      );
}

class SearchPage extends StatefulWidget {
  const SearchPage(
      {super.key,
      required this.api,
      required this.onRideTap,
      this.initialOrigin = '',
      this.initialDestination = ''});
  final GoTogetherApi api;
  final void Function(Ride ride) onRideTap;
  final String initialOrigin;
  final String initialDestination;

  @override
  State<SearchPage> createState() => _SearchPageState();
}

class _SearchPageState extends State<SearchPage> {
  late final TextEditingController _origin =
      TextEditingController(text: widget.initialOrigin);
  late final TextEditingController _destination =
      TextEditingController(text: widget.initialDestination);
  DateTime? _date;
  int _seats = 1;
  bool _loading = false;
  String? _error;
  bool _searched = false;
  List<Ride> _rides = [];

  @override
  void initState() {
    super.initState();
    if (widget.initialOrigin.isNotEmpty &&
        widget.initialDestination.isNotEmpty) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _runSearch();
      });
    }
  }

  @override
  void didUpdateWidget(covariant SearchPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.initialOrigin != widget.initialOrigin ||
        oldWidget.initialDestination != widget.initialDestination) {
      _origin.text = widget.initialOrigin;
      _destination.text = widget.initialDestination;
      _runSearch();
    }
  }

  @override
  void dispose() {
    _origin.dispose();
    _destination.dispose();
    super.dispose();
  }

  Future<void> _pickDate() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
        context: context,
        initialDate: _date ?? now,
        firstDate: DateTime(now.year, now.month, now.day),
        lastDate: now.add(const Duration(days: 365)));
    if (picked != null && mounted) setState(() => _date = picked);
  }

  Future<void> _runSearch() async {
    FocusScope.of(context).unfocus();
    if (_origin.text.trim().isEmpty || _destination.text.trim().isEmpty) {
      setState(() {
        _error = 'Enter both a starting point and destination.';
        _searched = false;
      });
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
      _searched = true;
    });
    try {
      final rides = await widget.api.searchRides(
          origin: _origin.text.trim(),
          destination: _destination.text.trim(),
          seats: _seats,
          date: _date);
      if (mounted) setState(() => _rides = rides);
    } on ApiException catch (error) {
      if (mounted) {
        setState(() {
          _error = error.message;
          _rides = [];
        });
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) =>
      ListView(padding: const EdgeInsets.fromLTRB(18, 18, 18, 28), children: [
        const Eyebrow('Your next journey'),
        const SizedBox(height: 5),
        const Text('Find a ride',
            style: TextStyle(
                fontSize: 29, fontWeight: FontWeight.w800, letterSpacing: -1)),
        const SizedBox(height: 5),
        const Text('Choose a route and we’ll find a seat for you.',
            style: TextStyle(color: mutedInk, fontSize: 12)),
        const SizedBox(height: 18),
        SoftCard(
            padding: const EdgeInsets.all(15),
            child: Column(children: [
              TextField(
                  controller: _origin,
                  textCapitalization: TextCapitalization.words,
                  decoration: const InputDecoration(
                      labelText: 'From', prefixIcon: Icon(Icons.trip_origin))),
              const SizedBox(height: 10),
              TextField(
                  controller: _destination,
                  textCapitalization: TextCapitalization.words,
                  decoration: const InputDecoration(
                      labelText: 'To',
                      prefixIcon: Icon(Icons.location_on_outlined))),
              const SizedBox(height: 10),
              Row(children: [
                Expanded(
                    child: OutlinedButton.icon(
                        onPressed: _pickDate,
                        icon:
                            const Icon(Icons.calendar_today_outlined, size: 17),
                        label: Text(
                            _date == null ? 'Any date' : shortDate(_date!)),
                        style: OutlinedButton.styleFrom(
                            minimumSize: const Size(0, 48)))),
                const SizedBox(width: 9),
                SizedBox(
                    width: 112,
                    child: DropdownButtonFormField<int>(
                        initialValue: _seats,
                        decoration: const InputDecoration(labelText: 'Seats'),
                        items: List.generate(
                            8,
                            (index) => DropdownMenuItem(
                                value: index + 1, child: Text('${index + 1}'))),
                        onChanged: (value) {
                          if (value != null) setState(() => _seats = value);
                        })),
              ]),
              const SizedBox(height: 12),
              SizedBox(
                  width: double.infinity,
                  child: FilledButton.icon(
                      onPressed: _loading ? null : _runSearch,
                      icon: _loading
                          ? const SizedBox(
                              width: 17,
                              height: 17,
                              child: CircularProgressIndicator(strokeWidth: 2))
                          : const Icon(Icons.search),
                      label: Text(_loading ? 'Searching…' : 'Search rides'))),
            ])),
        if (_searched) ...[
          const SizedBox(height: 20),
          Row(children: [
            const Expanded(
                child: Text('Available rides',
                    style:
                        TextStyle(fontSize: 18, fontWeight: FontWeight.w800))),
            if (!_loading && _error == null)
              Text('${_rides.length} found',
                  style: const TextStyle(color: mutedInk, fontSize: 11))
          ]),
          const SizedBox(height: 11),
          if (_error != null) _ErrorBanner(_error!),
          if (_loading)
            const Padding(
                padding: EdgeInsets.all(22),
                child: Center(child: CircularProgressIndicator())),
          if (!_loading && _error == null && _rides.isEmpty)
            const EmptyState(
                icon: Icons.route_outlined,
                title: 'No rides for this route yet',
                message: 'Try another date or a nearby city.'),
          if (!_loading)
            ..._rides.map((ride) => Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child:
                    RideCard(ride: ride, onTap: () => widget.onRideTap(ride)))),
        ] else ...[
          const SizedBox(height: 27),
          const EmptyState(
              icon: Icons.map_outlined,
              title: 'Where would you like to go?',
              message:
                  'Add a start and destination to see available shared rides.'),
        ],
      ]);
}

class RideDetailsPage extends StatefulWidget {
  const RideDetailsPage(
      {super.key,
      required this.api,
      required this.rideId,
      required this.user,
      required this.onLogin,
      required this.onTrips,
      required this.onHome});
  final GoTogetherApi api;
  final int rideId;
  final AppUser? user;
  final LoginRequest onLogin;
  final VoidCallback onTrips;
  final VoidCallback onHome;

  @override
  State<RideDetailsPage> createState() => _RideDetailsPageState();
}

class _RideDetailsPageState extends State<RideDetailsPage> {
  Ride? _ride;
  bool _loading = true;
  bool _booking = false;
  String? _error;
  int _seats = 1;
  String _payment = 'cash';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final ride = await widget.api.rideDetails(widget.rideId);
      if (mounted) {
        setState(() {
          _ride = ride;
          _seats = ride.seatsAvailable > 0 ? 1 : 0;
        });
      }
    } on ApiException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _book() async {
    final ride = _ride;
    if (ride == null) return;
    var activeUser = widget.user;
    if (activeUser == null) {
      final session = await widget.onLogin();
      activeUser = session?.user;
    }
    if (activeUser == null || !mounted) return;
    if (activeUser.role != 'passenger') {
      showNotice(context, 'Bookings are available to passenger accounts.',
          error: true);
      return;
    }
    setState(() => _booking = true);
    try {
      final result = await widget.api.createBooking(
          rideId: ride.id, seats: _seats, paymentMethod: _payment);
      if (!mounted) return;
      await Navigator.of(context)
          .pushReplacement<void, void>(MaterialPageRoute<void>(
              builder: (_) => BookingConfirmationPage(
                    ride: ride,
                    seats: _seats,
                    bookingId: int.tryParse('${result['bookingId']}') ?? 0,
                    totalPrice: double.tryParse('${result['totalPrice']}') ??
                        ride.pricePerSeat * _seats,
                    onTrips: widget.onTrips,
                    onHome: widget.onHome,
                  )));
    } on ApiException catch (error) {
      if (mounted) showNotice(context, error.message, error: true);
    } finally {
      if (mounted) setState(() => _booking = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    if (_error != null || _ride == null) {
      return Scaffold(
          appBar: AppBar(title: const Text('Ride details')),
          body: Center(
              child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: EmptyState(
                      icon: Icons.error_outline,
                      title: 'This ride isn’t available',
                      message: _error ?? 'Try searching for another ride.',
                      action: OutlinedButton(
                          onPressed: _load, child: const Text('Try again'))))));
    }
    final ride = _ride!;
    return Scaffold(
        appBar: AppBar(title: const Text('Ride details')),
        bottomNavigationBar: SafeArea(
            top: false,
            child: Padding(
                padding: const EdgeInsets.fromLTRB(17, 9, 17, 12),
                child: FilledButton(
                    onPressed:
                        _booking || ride.seatsAvailable < 1 ? null : _book,
                    child: _booking
                        ? const SizedBox(
                            height: 18,
                            width: 18,
                            child: CircularProgressIndicator(strokeWidth: 2))
                        : const Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                                Text('Book this ride'),
                                SizedBox(width: 8),
                                Icon(Icons.arrow_forward, size: 17)
                              ])))),
        body: ListView(
            padding: const EdgeInsets.fromLTRB(18, 8, 18, 20),
            children: [
              Container(
                  height: 156,
                  decoration: BoxDecoration(
                      color: mint, borderRadius: BorderRadius.circular(20)),
                  child: Stack(children: [
                    Positioned(
                        top: 22,
                        right: 45,
                        child: Container(
                            width: 53,
                            height: 53,
                            decoration: const BoxDecoration(
                                color: Color(0xffefc56e),
                                shape: BoxShape.circle))),
                    Positioned(
                        left: -15,
                        right: -15,
                        bottom: -35,
                        child: Container(
                            height: 90,
                            decoration: const BoxDecoration(
                                color: Color(0xffa9cbb0),
                                borderRadius: BorderRadius.all(
                                    Radius.elliptical(200, 90))))),
                    const Positioned(
                        left: 17,
                        bottom: 15,
                        child: Text('A shared journey',
                            style: TextStyle(
                                color: forestDark,
                                fontSize: 11,
                                fontWeight: FontWeight.w700))),
                    Positioned(
                        right: 60,
                        bottom: 43,
                        child: Icon(Icons.directions_car,
                            size: 62,
                            color: forestDark.withValues(alpha: .88))),
                  ])),
              const SizedBox(height: 22),
              const Eyebrow('The route'),
              const SizedBox(height: 7),
              Text('${ride.origin}  →  ${ride.destination}',
                  style: const TextStyle(
                      fontSize: 27,
                      height: 1.15,
                      fontWeight: FontWeight.w800,
                      letterSpacing: -.8)),
              const SizedBox(height: 9),
              Row(children: [
                const Icon(Icons.calendar_today_outlined,
                    size: 15, color: forest),
                const SizedBox(width: 8),
                Expanded(
                    child: Text(dateAndTime(ride.departureAt),
                        style: const TextStyle(color: mutedInk, fontSize: 12)))
              ]),
              const SizedBox(height: 17),
              SoftCard(
                  child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                    const Eyebrow('Your driver'),
                    const SizedBox(height: 11),
                    Row(children: [
                      CircleAvatar(
                          radius: 23,
                          backgroundColor: mint,
                          child: Text(_initial(ride.driverName),
                              style: const TextStyle(
                                  color: forest, fontWeight: FontWeight.w800))),
                      const SizedBox(width: 12),
                      Expanded(
                          child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                            Text(ride.driverName,
                                style: const TextStyle(
                                    fontSize: 15, fontWeight: FontWeight.w800)),
                            const SizedBox(height: 3),
                            const Text('Verified GoTogether driver',
                                style: TextStyle(color: forest, fontSize: 10)),
                          ])),
                      const Icon(Icons.verified, color: forest, size: 19)
                    ]),
                  ])),
              const SizedBox(height: 12),
              SoftCard(
                  child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                    const Eyebrow('Journey details'),
                    const SizedBox(height: 12),
                    _InfoRow(
                        icon: Icons.event_seat_outlined,
                        label: '${ride.seatsAvailable} seats available'),
                    const SizedBox(height: 12),
                    _InfoRow(
                        icon: Icons.payments_outlined,
                        label:
                            '${money(ride.pricePerSeat)} per seat · pay directly'),
                    if (ride.notes.isNotEmpty) ...[
                      const SizedBox(height: 12),
                      _InfoRow(icon: Icons.notes, label: ride.notes)
                    ],
                  ])),
              const SizedBox(height: 12),
              SoftCard(
                  child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                    Row(children: [
                      const Expanded(
                          child: Text('Seats',
                              style: TextStyle(fontWeight: FontWeight.w700))),
                      DropdownButton<int>(
                          value: ride.seatsAvailable < 1 ? null : _seats,
                          items: List.generate(
                              ride.seatsAvailable.clamp(0, 8).toInt(),
                              (index) => DropdownMenuItem(
                                  value: index + 1,
                                  child: Text('${index + 1}'))),
                          onChanged: ride.seatsAvailable < 1
                              ? null
                              : (value) {
                                  if (value != null) {
                                    setState(() => _seats = value);
                                  }
                                })
                    ]),
                    const Divider(height: 18),
                    Row(children: [
                      const Expanded(
                          child: Text('Payment',
                              style: TextStyle(fontWeight: FontWeight.w700))),
                      DropdownButton<String>(
                          value: _payment,
                          items: const [
                            DropdownMenuItem(
                                value: 'cash', child: Text('Cash')),
                            DropdownMenuItem(
                                value: 'direct', child: Text('Direct')),
                          ],
                          onChanged: (value) {
                            if (value != null) setState(() => _payment = value);
                          })
                    ]),
                    const Divider(height: 18),
                    Row(children: [
                      const Expanded(
                          child:
                              Text('Total', style: TextStyle(color: mutedInk))),
                      Text(money(ride.pricePerSeat * _seats),
                          style: const TextStyle(
                              fontSize: 17,
                              color: forestDark,
                              fontWeight: FontWeight.w800))
                    ]),
                    const SizedBox(height: 7),
                    const Text('Payment is arranged directly with your driver.',
                        style: TextStyle(color: mutedInk, fontSize: 10)),
                  ])),
            ]));
  }
}

class _InfoRow extends StatelessWidget {
  const _InfoRow({required this.icon, required this.label});
  final IconData icon;
  final String label;
  @override
  Widget build(BuildContext context) =>
      Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(icon, size: 17, color: forest),
        const SizedBox(width: 10),
        Expanded(
            child: Text(label,
                style: const TextStyle(
                    color: mutedInk, fontSize: 12, height: 1.35))),
      ]);
}

class BookingConfirmationPage extends StatelessWidget {
  const BookingConfirmationPage(
      {super.key,
      required this.ride,
      required this.seats,
      required this.bookingId,
      required this.totalPrice,
      required this.onTrips,
      required this.onHome});
  final Ride ride;
  final int seats;
  final int bookingId;
  final double totalPrice;
  final VoidCallback onTrips;
  final VoidCallback onHome;

  void _goToTrips(BuildContext context) {
    onTrips();
    Navigator.of(context).popUntil((route) => route.isFirst);
  }

  void _goHome(BuildContext context) {
    onHome();
    Navigator.of(context).popUntil((route) => route.isFirst);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
      appBar: AppBar(title: const BrandLockup(compact: true)),
      body: SafeArea(
          child: Center(
              child: SingleChildScrollView(
                  padding: const EdgeInsets.all(20),
                  child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 460),
                      child: Column(children: [
                        Container(
                            width: 62,
                            height: 62,
                            decoration: const BoxDecoration(
                                color: forest, shape: BoxShape.circle),
                            child: const Icon(Icons.check,
                                color: Colors.white, size: 32)),
                        const SizedBox(height: 21),
                        const Eyebrow('All set'),
                        const SizedBox(height: 7),
                        const Text('You’re going\ntogether.',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                                fontSize: 35,
                                height: 1.03,
                                fontWeight: FontWeight.w800,
                                letterSpacing: -1.3)),
                        const SizedBox(height: 8),
                        const Text(
                            'Your seat is reserved. The journey feels closer already.',
                            textAlign: TextAlign.center,
                            style: TextStyle(color: mutedInk, fontSize: 12)),
                        const SizedBox(height: 20),
                        SoftCard(
                            child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                              Row(children: [
                                Expanded(
                                    child: _TicketPoint(
                                        label: 'FROM', city: ride.origin)),
                                const Icon(Icons.arrow_forward, color: forest),
                                const SizedBox(width: 12),
                                Expanded(
                                    child: _TicketPoint(
                                        label: 'TO', city: ride.destination))
                              ]),
                              const Divider(height: 27),
                              Text(dateAndTime(ride.departureAt),
                                  style: const TextStyle(
                                      color: mutedInk, fontSize: 11)),
                              const SizedBox(height: 5),
                              Text(
                                  '$seats ${seats == 1 ? 'seat' : 'seats'} · ${money(totalPrice)}',
                                  style: const TextStyle(
                                      fontWeight: FontWeight.w700,
                                      fontSize: 12)),
                              const SizedBox(height: 14),
                              Text('BOOKING #$bookingId',
                                  style: const TextStyle(
                                      color: mutedInk,
                                      fontSize: 9,
                                      letterSpacing: 1,
                                      fontWeight: FontWeight.w800)),
                            ])),
                        const SizedBox(height: 12),
                        const Text(
                            'Remember: payment is arranged directly with your driver.',
                            textAlign: TextAlign.center,
                            style: TextStyle(color: mutedInk, fontSize: 10)),
                        const SizedBox(height: 18),
                        SizedBox(
                            width: double.infinity,
                            child: FilledButton.icon(
                                onPressed: () => _goToTrips(context),
                                icon: const Icon(Icons.luggage_outlined),
                                label: const Text('See my trips'))),
                        TextButton(
                            onPressed: () => _goHome(context),
                            child: const Text('Back to home')),
                      ]))))));
}

class _TicketPoint extends StatelessWidget {
  const _TicketPoint({required this.label, required this.city});
  final String label;
  final String city;
  @override
  Widget build(BuildContext context) =>
      Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(label,
            style: const TextStyle(
                color: mutedInk,
                fontSize: 9,
                letterSpacing: 1,
                fontWeight: FontWeight.w800)),
        const SizedBox(height: 4),
        Text(city,
            style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
      ]);
}

class TripsPage extends StatefulWidget {
  const TripsPage(
      {super.key,
      required this.api,
      required this.user,
      required this.onLogin,
      required this.onFind});
  final GoTogetherApi api;
  final AppUser? user;
  final LoginRequest onLogin;
  final VoidCallback onFind;

  @override
  State<TripsPage> createState() => _TripsPageState();
}

class _TripsPageState extends State<TripsPage> {
  List<Booking> _bookings = [];
  List<Booking> _offeredBookings = [];
  Set<int> _pendingReviewIds = {};
  Set<int> _givenReviewIds = {};
  bool _loading = false;
  String? _error;
  String _filter = 'All';

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(covariant TripsPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.user?.id != widget.user?.id) _load();
  }

  Future<void> _load() async {
    if (widget.user == null || widget.user?.role == 'admin') {
      if (mounted) {
        setState(() {
          _bookings = [];
          _loading = false;
          _error = null;
        });
      }
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final items = await widget.api.myBookings();
      final reviews = await widget.api.myReviews();
      final pending = (reviews['pending'] as List? ?? const [])
          .map((item) => int.tryParse('${(item as Map)['booking_id']}') ?? 0)
          .where((id) => id > 0)
          .toSet();
      final given = (reviews['given'] as List? ?? const [])
          .map((item) => int.tryParse('${(item as Map)['booking_id']}') ?? 0)
          .where((id) => id > 0)
          .toSet();
      final offered = <Booking>[];
      if (widget.user?.role == 'driver') {
        for (final ride in await widget.api.myPublishedRides()) {
          for (final rawBooking in (ride['bookings'] as List? ?? const [])) {
            final booking = Map<String, dynamic>.from(rawBooking as Map);
            if (!['confirmed', 'completed'].contains(booking['status'])) {
              continue;
            }
            offered.add(Booking.fromJson({
              ...booking,
              'ride_id': ride['id'],
              'origin': booking['pickup_name'] ?? ride['origin'],
              'destination': booking['dropoff_name'] ?? ride['destination'],
              'departure_at': ride['departure_at'],
              'ride_status': ride['status'],
              'driver_id': widget.user?.id,
              'driver_name': booking['passenger_name'],
              'live_share_token': ride['live_share_token'],
              'is_driver_booking': true,
            }));
          }
        }
      }
      if (mounted) {
        setState(() {
          _bookings = items;
          _offeredBookings = offered;
          _pendingReviewIds = pending;
          _givenReviewIds = given;
        });
      }
    } on ApiException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _cancel(Booking booking) async {
    final accepted = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
              title: const Text('Cancel this booking?'),
              content: const Text(
                  'Any cash or direct refund should be arranged with the other traveller.'),
              actions: [
                TextButton(
                    onPressed: () => Navigator.pop(context, false),
                    child: const Text('Keep booking')),
                FilledButton(
                    onPressed: () => Navigator.pop(context, true),
                    child: const Text('Cancel booking'))
              ],
            ));
    if (accepted != true) return;
    try {
      await widget.api.cancelBooking(booking.id);
      if (mounted) {
        showNotice(context, 'Booking cancelled.');
        _load();
      }
    } on ApiException catch (error) {
      if (mounted) showNotice(context, error.message, error: true);
    }
  }

  Future<void> _rate(Booking booking) async {
    var rating = 5;
    var skill = 5;
    final comment = TextEditingController();
    const labels = {
      5: 'Outstanding',
      4: 'Very Good',
      3: 'Good',
      2: 'Disappointing',
      1: 'Very Disappointing'
    };
    final accepted = await showDialog<bool>(
        context: context,
        builder: (context) => StatefulBuilder(
              builder: (context, setDialogState) => AlertDialog(
                title: const Text('How was your trip?'),
                content: SingleChildScrollView(
                    child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                      const Text(
                          'Your review stays hidden until your trip partner reviews you too, or 14 days have passed.',
                          style: TextStyle(color: mutedInk, fontSize: 12)),
                      const SizedBox(height: 14),
                      DropdownButtonFormField<int>(
                          initialValue: rating,
                          decoration: const InputDecoration(
                              labelText: 'Overall rating'),
                          items: labels.entries
                              .map((entry) => DropdownMenuItem(
                                  value: entry.key,
                                  child: Text('${entry.key} — ${entry.value}')))
                              .toList(),
                          onChanged: (value) {
                            if (value != null) {
                              setDialogState(() => rating = value);
                            }
                          }),
                      if (!booking.isDriverBooking) ...[
                        const SizedBox(height: 10),
                        DropdownButtonFormField<int>(
                            initialValue: skill,
                            decoration: const InputDecoration(
                                labelText: 'Driving skill'),
                            items: const [5, 4, 3, 2, 1]
                                .map((value) => DropdownMenuItem(
                                    value: value, child: Text('$value / 5')))
                                .toList(),
                            onChanged: (value) {
                              if (value != null) {
                                setDialogState(() => skill = value);
                              }
                            }),
                      ],
                      const SizedBox(height: 10),
                      TextField(
                          controller: comment,
                          maxLength: 1000,
                          maxLines: 3,
                          decoration: const InputDecoration(
                              labelText: 'Written review *',
                              alignLabelWithHint: true)),
                    ])),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(context, false),
                      child: const Text('Cancel')),
                  FilledButton(
                      onPressed: () => Navigator.pop(context, true),
                      child: const Text('Submit review'))
                ],
              ),
            ));
    if (accepted != true) {
      comment.dispose();
      return;
    }
    if (comment.text.trim().isEmpty) {
      comment.dispose();
      if (mounted) {
        showNotice(context, 'Please add a written review.', error: true);
      }
      return;
    }
    try {
      final result = await widget.api.submitReview(
          bookingId: booking.id,
          rating: rating,
          drivingSkill: booking.isDriverBooking ? null : skill,
          comment: comment.text.trim());
      if (mounted) {
        showNotice(context, result['message']?.toString() ?? 'Review saved.');
        await _load();
      }
    } on ApiException catch (error) {
      if (mounted) showNotice(context, error.message, error: true);
    } finally {
      comment.dispose();
    }
  }

  Future<void> _report(Booking booking) async {
    String category = 'safety';
    final description = TextEditingController();
    const categories = {
      'safety': 'Safety concern',
      'no_show': 'No-show',
      'pricing_abuse': 'Pricing abuse',
      'harassment': 'Harassment',
      'fake_profile': 'Fake profile',
      'other': 'Other',
    };
    final accepted = await showDialog<bool>(
        context: context,
        builder: (context) => StatefulBuilder(
              builder: (context, setDialogState) => AlertDialog(
                title: const Text('Report a safety concern'),
                content: Column(mainAxisSize: MainAxisSize.min, children: [
                  DropdownButtonFormField<String>(
                      initialValue: category,
                      decoration: const InputDecoration(labelText: 'Reason'),
                      items: categories.entries
                          .map((entry) => DropdownMenuItem(
                              value: entry.key, child: Text(entry.value)))
                          .toList(),
                      onChanged: (value) {
                        if (value != null) {
                          setDialogState(() => category = value);
                        }
                      }),
                  const SizedBox(height: 10),
                  TextField(
                      controller: description,
                      maxLength: 2000,
                      maxLines: 4,
                      decoration: const InputDecoration(
                          labelText: 'What happened?',
                          alignLabelWithHint: true)),
                ]),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(context, false),
                      child: const Text('Cancel')),
                  FilledButton(
                      onPressed: () => Navigator.pop(context, true),
                      child: const Text('Send report'))
                ],
              ),
            ));
    if (accepted != true) {
      description.dispose();
      return;
    }
    try {
      await widget.api.reportSafety(
          reportedUserId: booking.targetUserId,
          rideId: booking.rideId,
          category: category,
          description: description.text.trim());
      if (mounted) {
        showNotice(context, 'Your report was sent to Trust & Safety.');
      }
    } on ApiException catch (error) {
      if (mounted) showNotice(context, error.message, error: true);
    } finally {
      description.dispose();
    }
  }

  Future<void> _copyTrackingLink(Booking booking) async {
    final shareToken = booking.liveShareToken;
    if (shareToken == null || shareToken.isEmpty) return;
    try {
      await widget.api.publicTripTracking(shareToken);
      final origin = widget.api.baseUrl.replaceFirst(RegExp(r'/api$'), '');
      await Clipboard.setData(ClipboardData(text: '$origin/track/$shareToken'));
      if (mounted) {
        showNotice(
            context, 'Live trip link copied. Share it with someone you trust.');
      }
    } on ApiException catch (error) {
      if (mounted) showNotice(context, error.message, error: true);
    }
  }

  Future<void> _changeRideStatus(Booking booking) async {
    final action = booking.rideStatus == 'in_progress' ? 'complete' : 'start';
    try {
      final result = await widget.api.changeRideStatus(booking.rideId, action);
      if (mounted) {
        showNotice(context, result['message']?.toString() ?? 'Ride updated.');
        await _load();
      }
    } on ApiException catch (error) {
      if (mounted) showNotice(context, error.message, error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (widget.user == null) return _signInEmpty(context);
    if (widget.user?.role == 'admin') {
      return const EmptyState(
          icon: Icons.luggage_outlined,
          title: 'Trips are for passenger and driver accounts',
          message: 'Use the web admin console to manage the community.');
    }
    final now = DateTime.now();
    final allBookings = [..._bookings, ..._offeredBookings];
    final filtered = allBookings.where((booking) {
      if (_filter == 'Upcoming') {
        return booking.status == 'confirmed' &&
            booking.departureAt.isAfter(now);
      }
      if (_filter == 'Past') {
        return booking.status == 'cancelled' ||
            booking.departureAt.isBefore(now);
      }
      return true;
    }).toList();
    return RefreshIndicator(
        onRefresh: _load,
        child: ListView(
            padding: const EdgeInsets.fromLTRB(18, 18, 18, 28),
            children: [
              const Eyebrow('All the good plans'),
              const SizedBox(height: 5),
              const Text('My trips',
                  style: TextStyle(
                      fontSize: 29,
                      fontWeight: FontWeight.w800,
                      letterSpacing: -1)),
              const SizedBox(height: 5),
              const Text('Your bookings and shared journeys, all in one place.',
                  style: TextStyle(color: mutedInk, fontSize: 12)),
              const SizedBox(height: 18),
              Wrap(
                  spacing: 7,
                  children: ['All', 'Upcoming', 'Past']
                      .map((tab) => ChoiceChip(
                          label: Text(tab),
                          selected: _filter == tab,
                          onSelected: (_) => setState(() => _filter = tab)))
                      .toList()),
              const SizedBox(height: 12),
              if (_loading)
                const Padding(
                    padding: EdgeInsets.all(30),
                    child: Center(child: CircularProgressIndicator())),
              if (_error != null) _ErrorBanner(_error!),
              if (!_loading && _error == null && filtered.isEmpty)
                EmptyState(
                    icon: Icons.luggage_outlined,
                    title: 'Your next trip starts here',
                    message:
                        'Find a ride and turn your plans into a shared journey.',
                    action: OutlinedButton.icon(
                        onPressed: widget.onFind,
                        icon: const Icon(Icons.search),
                        label: const Text('Find a ride'))),
              if (!_loading)
                ...filtered.map((booking) => Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: _BookingCard(
                        booking: booking,
                        onCancel: () => _cancel(booking),
                        canReview: _pendingReviewIds.contains(booking.id),
                        reviewSaved: _givenReviewIds.contains(booking.id),
                        onRate: () => _rate(booking),
                        onReport: () => _report(booking),
                        onShare: booking.liveShareToken == null
                            ? null
                            : () => _copyTrackingLink(booking),
                        onChangeRide: booking.isDriverBooking &&
                                booking.rideStatus != 'completed'
                            ? () => _changeRideStatus(booking)
                            : null))),
              if (!_loading)
                Align(
                    alignment: Alignment.centerRight,
                    child: TextButton.icon(
                        onPressed: _load,
                        icon: const Icon(Icons.refresh, size: 16),
                        label: const Text('Refresh'))),
            ]));
  }

  Widget _signInEmpty(BuildContext context) => Center(
      child: Padding(
          padding: const EdgeInsets.all(24),
          child: EmptyState(
              icon: Icons.luggage_outlined,
              title: 'Sign in to see your trips',
              message: 'Your confirmed bookings will be waiting here.',
              action: FilledButton(
                  onPressed: widget.onLogin,
                  child: const Text('Log in to continue')))));
}

class _BookingCard extends StatelessWidget {
  const _BookingCard(
      {required this.booking,
      required this.onCancel,
      required this.canReview,
      required this.reviewSaved,
      required this.onRate,
      required this.onReport,
      this.onShare,
      this.onChangeRide});
  final Booking booking;
  final VoidCallback onCancel;
  final bool canReview;
  final bool reviewSaved;
  final VoidCallback onRate;
  final VoidCallback onReport;
  final VoidCallback? onShare;
  final VoidCallback? onChangeRide;
  @override
  Widget build(BuildContext context) {
    final active = booking.status == 'confirmed' &&
        booking.departureAt.isAfter(DateTime.now());
    return SoftCard(
        padding: const EdgeInsets.all(14),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Container(
              width: 50,
              height: 60,
              decoration: BoxDecoration(
                  color: mint, borderRadius: BorderRadius.circular(13)),
              child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text(_month(booking.departureAt.month).toUpperCase(),
                        style: const TextStyle(
                            color: forest,
                            fontSize: 9,
                            fontWeight: FontWeight.w800)),
                    Text('${booking.departureAt.day}',
                        style: const TextStyle(
                            color: forestDark,
                            fontSize: 20,
                            height: 1.15,
                            fontWeight: FontWeight.w800)),
                    Text(_weekday(booking.departureAt.weekday),
                        style: const TextStyle(color: mutedInk, fontSize: 9)),
                  ])),
          const SizedBox(width: 11),
          Expanded(
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                Row(children: [
                  Expanded(
                      child: Text(
                          '${booking.origin}  →  ${booking.destination}',
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                              fontSize: 14, fontWeight: FontWeight.w800))),
                  const SizedBox(width: 5),
                  _Pill(booking.status, good: booking.status == 'confirmed')
                ]),
                const SizedBox(height: 4),
                Text(dateAndTime(booking.departureAt),
                    style: const TextStyle(color: mutedInk, fontSize: 10)),
                const SizedBox(height: 10),
                const Divider(height: 1),
                const SizedBox(height: 8),
                Text(
                    '${booking.seats} ${booking.seats == 1 ? 'seat' : 'seats'} · ${money(booking.totalPrice)} · ${booking.paymentMethod}',
                    style: const TextStyle(color: mutedInk, fontSize: 10)),
                if (canReview)
                  Align(
                      alignment: Alignment.centerLeft,
                      child: TextButton.icon(
                          onPressed: onRate,
                          icon: const Icon(Icons.star_outline, size: 15),
                          label: Text(booking.isDriverBooking
                              ? 'Rate passenger'
                              : 'Rate your driver'),
                          style:
                              TextButton.styleFrom(padding: EdgeInsets.zero))),
                if (reviewSaved && !canReview)
                  const Padding(
                      padding: EdgeInsets.only(top: 5),
                      child: Text('Your blind review is saved',
                          style: TextStyle(color: mutedInk, fontSize: 10))),
                if (onShare != null)
                  Align(
                      alignment: Alignment.centerLeft,
                      child: TextButton.icon(
                          onPressed: onShare,
                          icon: const Icon(Icons.share_location_outlined,
                              size: 15),
                          label: const Text('Copy live trip link'),
                          style:
                              TextButton.styleFrom(padding: EdgeInsets.zero))),
                Align(
                    alignment: Alignment.centerLeft,
                    child: TextButton.icon(
                        onPressed: onReport,
                        icon: const Icon(Icons.flag_outlined, size: 15),
                        label: const Text('Report a concern'),
                        style: TextButton.styleFrom(
                            padding: EdgeInsets.zero, foregroundColor: coral))),
                if (onChangeRide != null)
                  Align(
                      alignment: Alignment.centerLeft,
                      child: TextButton.icon(
                          onPressed: onChangeRide,
                          icon: const Icon(Icons.route_outlined, size: 15),
                          label: Text(booking.rideStatus == 'in_progress'
                              ? 'Complete ride'
                              : 'Start ride'),
                          style:
                              TextButton.styleFrom(padding: EdgeInsets.zero))),
                if (active)
                  Align(
                      alignment: Alignment.centerRight,
                      child: TextButton(
                          onPressed: onCancel,
                          style: TextButton.styleFrom(
                              foregroundColor: coral, padding: EdgeInsets.zero),
                          child: const Text('Cancel booking',
                              style: TextStyle(fontSize: 10)))),
              ])),
        ]));
  }
}

class ProfilePage extends StatelessWidget {
  const ProfilePage(
      {super.key,
      required this.user,
      required this.onLogin,
      required this.onLogout,
      required this.onTrips,
      required this.onFind,
      required this.onDriverTools});
  final AppUser? user;
  final LoginRequest onLogin;
  final VoidCallback onLogout;
  final VoidCallback onTrips;
  final VoidCallback onFind;
  final VoidCallback onDriverTools;

  @override
  Widget build(BuildContext context) =>
      ListView(padding: const EdgeInsets.fromLTRB(18, 18, 18, 30), children: [
        const Eyebrow('Your GoTogether'),
        const SizedBox(height: 5),
        const Text('Profile & settings',
            style: TextStyle(
                fontSize: 28, fontWeight: FontWeight.w800, letterSpacing: -1)),
        const SizedBox(height: 17),
        if (user == null)
          SoftCard(
              child: Column(children: [
            const CircleAvatar(
                radius: 28, backgroundColor: mint, child: GoMark(size: 36)),
            const SizedBox(height: 11),
            const Text('Make room for more journeys.',
                style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
            const SizedBox(height: 5),
            const Text(
                'Log in to keep your bookings and settings close at hand.',
                textAlign: TextAlign.center,
                style: TextStyle(color: mutedInk, fontSize: 11)),
            const SizedBox(height: 13),
            FilledButton(
                onPressed: onLogin,
                child: const Text('Log in or create account')),
          ]))
        else ...[
          SoftCard(
              child: Row(children: [
            CircleAvatar(
                radius: 28,
                backgroundColor: forest,
                child: Text(_initial(user!.name),
                    style: const TextStyle(
                        color: Colors.white,
                        fontSize: 21,
                        fontWeight: FontWeight.w800))),
            const SizedBox(width: 13),
            Expanded(
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                  _Pill(user!.role, good: true),
                  const SizedBox(height: 5),
                  Text(user!.name,
                      style: const TextStyle(
                          fontSize: 17, fontWeight: FontWeight.w800)),
                  Text(user!.email,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: mutedInk, fontSize: 11)),
                ])),
          ])),
          const SizedBox(height: 12),
          SoftCard(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Column(children: [
                if (user!.role != 'admin') ...[
                  _ProfileAction(
                      icon: Icons.luggage_outlined,
                      title: 'My trips',
                      subtitle: 'Bookings and upcoming journeys',
                      onTap: onTrips),
                  const Divider(height: 1, indent: 56),
                ],
                if (user!.role == 'driver') ...[
                  _ProfileAction(
                      icon: Icons.directions_car_outlined,
                      title: 'Driver tools',
                      subtitle: 'Verification and ride publishing',
                      onTap: onDriverTools),
                  const Divider(height: 1, indent: 56),
                ],
                if (user!.role != 'admin')
                  _ProfileAction(
                      icon: Icons.search,
                      title: 'Find a ride',
                      subtitle: 'See where the road can take you',
                      onTap: onFind),
                if (user!.role == 'admin')
                  const Padding(
                      padding: EdgeInsets.all(14),
                      child: Text(
                          'Driver approvals and community management remain available in the web admin console.',
                          style: TextStyle(
                              color: mutedInk, fontSize: 11, height: 1.4))),
              ])),
          const SizedBox(height: 12),
          const SoftCard(
              padding: EdgeInsets.all(16),
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Eyebrow('Travel kindly'),
                    SizedBox(height: 8),
                    Text(
                        'Confirm pickup details, respect your co-travellers and arrange payment directly with your driver.',
                        style: TextStyle(
                            color: mutedInk, fontSize: 11, height: 1.45)),
                  ])),
          const SizedBox(height: 9),
          OutlinedButton.icon(
              onPressed: onLogout,
              icon: const Icon(Icons.logout, size: 17),
              label: const Text('Log out')),
        ],
        const SizedBox(height: 19),
        const Center(
            child: Text('GoTogether · Share the journey',
                style: TextStyle(color: mutedInk, fontSize: 10))),
      ]);
}

class _ProfileAction extends StatelessWidget {
  const _ProfileAction(
      {required this.icon,
      required this.title,
      required this.subtitle,
      required this.onTap});
  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => ListTile(
        onTap: onTap,
        leading: Container(
            width: 36,
            height: 36,
            alignment: Alignment.center,
            decoration: BoxDecoration(
                color: mint, borderRadius: BorderRadius.circular(11)),
            child: Icon(icon, color: forest, size: 19)),
        title: Text(title,
            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
        subtitle: Text(subtitle,
            style: const TextStyle(fontSize: 10, color: mutedInk)),
        trailing: const Icon(Icons.chevron_right, color: mutedInk),
      );
}

class DriverToolsPage extends StatefulWidget {
  const DriverToolsPage({super.key, required this.api});
  final GoTogetherApi api;
  @override
  State<DriverToolsPage> createState() => _DriverToolsPageState();
}

class _DriverToolsPageState extends State<DriverToolsPage> {
  final _profileKey = GlobalKey<FormState>();
  final _rideKey = GlobalKey<FormState>();
  final _phone = TextEditingController();
  final _license = TextEditingController();
  final _make = TextEditingController();
  final _model = TextEditingController();
  final _plate = TextEditingController();
  final _notes = TextEditingController();
  final _origin = TextEditingController();
  final _destination = TextEditingController();
  final _price = TextEditingController();
  final _rideNotes = TextEditingController();
  String _documentNotes = '';
  String _status = 'not submitted';
  DateTime? _departure;
  int _seats = 3;
  bool _loadingProfile = true;
  bool _savingProfile = false;
  bool _publishing = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadProfile();
  }

  @override
  void dispose() {
    for (final controller in [
      _phone,
      _license,
      _make,
      _model,
      _plate,
      _notes,
      _origin,
      _destination,
      _price,
      _rideNotes
    ]) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _loadProfile() async {
    setState(() {
      _loadingProfile = true;
      _error = null;
    });
    try {
      final profile = await widget.api.driverProfile();
      if (profile != null && mounted) {
        _phone.text = profile['phone']?.toString() ?? '';
        _license.text = profile['license_number']?.toString() ?? '';
        _make.text = profile['vehicle_make']?.toString() ?? '';
        _model.text = profile['vehicle_model']?.toString() ?? '';
        _plate.text = profile['vehicle_plate']?.toString() ?? '';
        setState(() =>
            _status = profile['verification_status']?.toString() ?? 'pending');
      }
    } on ApiException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } finally {
      if (mounted) setState(() => _loadingProfile = false);
    }
  }

  Future<void> _saveProfile() async {
    if (!_profileKey.currentState!.validate()) return;
    setState(() => _savingProfile = true);
    try {
      final message = await widget.api.saveDriverProfile({
        'phone': _phone.text.trim(),
        'licenseNumber': _license.text.trim(),
        'vehicleMake': _make.text.trim(),
        'vehicleModel': _model.text.trim(),
        'vehiclePlate': _plate.text.trim(),
        'documentNotes': _documentNotes,
      });
      if (mounted) {
        showNotice(context, message);
        await _loadProfile();
      }
    } on ApiException catch (error) {
      if (mounted) showNotice(context, error.message, error: true);
    } finally {
      if (mounted) setState(() => _savingProfile = false);
    }
  }

  Future<void> _pickDeparture() async {
    final now = DateTime.now();
    final date = await showDatePicker(
        context: context,
        initialDate: _departure ?? now.add(const Duration(days: 1)),
        firstDate: DateTime(now.year, now.month, now.day),
        lastDate: now.add(const Duration(days: 365)));
    if (date == null || !mounted) return;
    final time = await showTimePicker(
        context: context,
        initialTime: TimeOfDay.fromDateTime(
            _departure ?? now.add(const Duration(hours: 2))));
    if (time == null || !mounted) return;
    setState(() => _departure =
        DateTime(date.year, date.month, date.day, time.hour, time.minute));
  }

  Future<void> _publishRide() async {
    if (!_rideKey.currentState!.validate()) return;
    if (_departure == null || !_departure!.isAfter(DateTime.now())) {
      showNotice(context, 'Choose a future departure date and time.',
          error: true);
      return;
    }
    setState(() => _publishing = true);
    try {
      final result = await widget.api.publishRide({
        'origin': _origin.text.trim(),
        'destination': _destination.text.trim(),
        'departureAt': _departure!.toUtc().toIso8601String(),
        'seatsTotal': _seats,
        'pricePerSeat': double.parse(_price.text),
        'currency': 'INR',
        'notes': _rideNotes.text.trim(),
      });
      if (mounted) {
        showNotice(
            context,
            result['message']?.toString() ??
                'Ride #${result['id']} published.');
        _origin.clear();
        _destination.clear();
        _price.clear();
        _rideNotes.clear();
        setState(() => _departure = null);
      }
    } on ApiException catch (error) {
      if (mounted) showNotice(context, error.message, error: true);
    } finally {
      if (mounted) setState(() => _publishing = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
      appBar: AppBar(title: const Text('Driver tools')),
      body: ListView(
          padding: const EdgeInsets.fromLTRB(17, 8, 17, 26),
          children: [
            const Eyebrow('Share your journey'),
            const SizedBox(height: 5),
            const Text('Offer a ride',
                style: TextStyle(
                    fontSize: 28,
                    fontWeight: FontWeight.w800,
                    letterSpacing: -1)),
            const SizedBox(height: 5),
            const Text(
                'A few details help your passengers plan with confidence.',
                style: TextStyle(color: mutedInk, fontSize: 12)),
            const SizedBox(height: 17),
            SoftCard(
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                  Row(children: [
                    const Expanded(
                        child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                          Eyebrow('Driver profile'),
                          SizedBox(height: 4),
                          Text('Tell us about you',
                              style: TextStyle(
                                  fontSize: 17, fontWeight: FontWeight.w800))
                        ])),
                    _Pill(_status, good: _status == 'verified')
                  ]),
                  const SizedBox(height: 7),
                  const Text(
                      'Profiles are reviewed before a driver can publish a ride.',
                      style: TextStyle(color: mutedInk, fontSize: 10)),
                  if (_error != null) ...[
                    const SizedBox(height: 10),
                    _ErrorBanner(_error!)
                  ],
                  if (_loadingProfile)
                    const Padding(
                        padding: EdgeInsets.all(18),
                        child: Center(child: CircularProgressIndicator()))
                  else ...[
                    const SizedBox(height: 13),
                    Form(
                        key: _profileKey,
                        child: Column(children: [
                          _driverField(_phone, 'Phone number',
                              keyboard: TextInputType.phone, required: true),
                          const SizedBox(height: 10),
                          _driverField(_license, 'Driving licence number',
                              required: true),
                          const SizedBox(height: 10),
                          Row(children: [
                            Expanded(
                                child: _driverField(_make, 'Vehicle make',
                                    required: true)),
                            const SizedBox(width: 9),
                            Expanded(
                                child: _driverField(_model, 'Model',
                                    required: true))
                          ]),
                          const SizedBox(height: 10),
                          _driverField(_plate, 'Vehicle registration',
                              required: true),
                          const SizedBox(height: 10),
                          TextFormField(
                              controller: _notes,
                              maxLines: 2,
                              decoration: const InputDecoration(
                                  labelText: 'Notes for the reviewer',
                                  alignLabelWithHint: true,
                                  helperText:
                                      'Do not include document scans or sensitive details.'),
                              onChanged: (value) => _documentNotes = value),
                          const SizedBox(height: 13),
                          SizedBox(
                              width: double.infinity,
                              child: OutlinedButton.icon(
                                  onPressed:
                                      _savingProfile ? null : _saveProfile,
                                  icon: _savingProfile
                                      ? const SizedBox(
                                          width: 16,
                                          height: 16,
                                          child: CircularProgressIndicator(
                                              strokeWidth: 2))
                                      : const Icon(Icons.send_outlined,
                                          size: 17),
                                  label: const Text('Submit driver profile'))),
                        ])),
                  ],
                ])),
            const SizedBox(height: 12),
            SoftCard(
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                  const Eyebrow('Your next drive'),
                  const SizedBox(height: 4),
                  const Text('Publish a ride',
                      style:
                          TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 5),
                  Text(
                      _status == 'verified'
                          ? 'Your profile is verified. Add a journey when you’re ready.'
                          : 'You can publish after your driver profile is verified.',
                      style: const TextStyle(color: mutedInk, fontSize: 10)),
                  const SizedBox(height: 13),
                  Form(
                      key: _rideKey,
                      child: Column(children: [
                        _driverField(_origin, 'From', required: true),
                        const SizedBox(height: 10),
                        _driverField(_destination, 'To', required: true),
                        const SizedBox(height: 10),
                        SizedBox(
                            width: double.infinity,
                            child: OutlinedButton.icon(
                                onPressed: _pickDeparture,
                                icon: const Icon(Icons.calendar_month_outlined,
                                    size: 17),
                                label: Text(_departure == null
                                    ? 'Choose departure date & time'
                                    : dateAndTime(_departure!)),
                                style: OutlinedButton.styleFrom(
                                    alignment: Alignment.centerLeft,
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 13),
                                    minimumSize: const Size(0, 49)))),
                        const SizedBox(height: 10),
                        Row(children: [
                          Expanded(
                              child: DropdownButtonFormField<int>(
                                  initialValue: _seats,
                                  decoration:
                                      const InputDecoration(labelText: 'Seats'),
                                  items: List.generate(
                                      8,
                                      (index) => DropdownMenuItem(
                                          value: index + 1,
                                          child: Text('${index + 1}'))),
                                  onChanged: (value) {
                                    if (value != null) {
                                      setState(() => _seats = value);
                                    }
                                  })),
                          const SizedBox(width: 10),
                          Expanded(
                              child: TextFormField(
                                  controller: _price,
                                  keyboardType:
                                      const TextInputType.numberWithOptions(
                                          decimal: true),
                                  decoration: const InputDecoration(
                                      labelText: 'Price per seat (₹)'),
                                  validator: (value) =>
                                      (double.tryParse(value ?? '') == null ||
                                              double.parse(value!) < 0)
                                          ? 'Enter a valid price.'
                                          : null))
                        ]),
                        const SizedBox(height: 10),
                        TextFormField(
                            controller: _rideNotes,
                            maxLines: 2,
                            maxLength: 1000,
                            decoration: const InputDecoration(
                                labelText: 'Note for passengers',
                                alignLabelWithHint: true)),
                        const SizedBox(height: 4),
                        SizedBox(
                            width: double.infinity,
                            child: FilledButton.icon(
                                onPressed: _status == 'verified' && !_publishing
                                    ? _publishRide
                                    : null,
                                icon: _publishing
                                    ? const SizedBox(
                                        width: 16,
                                        height: 16,
                                        child: CircularProgressIndicator(
                                            strokeWidth: 2))
                                    : const Icon(Icons.add_road),
                                label: const Text('Publish ride'))),
                      ])),
                ])),
          ]));

  Widget _driverField(TextEditingController controller, String label,
          {TextInputType keyboard = TextInputType.text,
          bool required = false}) =>
      TextFormField(
        controller: controller,
        keyboardType: keyboard,
        textCapitalization: keyboard == TextInputType.text
            ? TextCapitalization.words
            : TextCapitalization.none,
        decoration: InputDecoration(labelText: label),
        validator: required
            ? (value) => (value == null || value.trim().isEmpty)
                ? 'This field is required.'
                : null
            : null,
      );
}
