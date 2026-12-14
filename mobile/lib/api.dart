import 'dart:convert';

import 'package:http/http.dart' as http;

const apiBaseUrl = String.fromEnvironment(
  'API_BASE_URL',
  defaultValue: 'http://10.0.2.2:4000/api',
);

class ApiException implements Exception {
  const ApiException(this.message, {this.statusCode});

  final String message;
  final int? statusCode;

  @override
  String toString() => message;
}

class GoTogetherApi {
  GoTogetherApi({String? baseUrl})
      : baseUrl = (baseUrl ?? apiBaseUrl).replaceAll(RegExp(r'/+$'), '');

  final String baseUrl;
  String token = '';

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        if (token.isNotEmpty) 'Authorization': 'Bearer $token',
      };

  Uri _uri(String path, [Map<String, String>? query]) {
    final uri = Uri.parse('$baseUrl${path.startsWith('/') ? path : '/$path'}');
    return query == null ? uri : uri.replace(queryParameters: query);
  }

  Future<Map<String, dynamic>> get(
    String path, {
    Map<String, String>? query,
  }) async {
    final response =
        await _send(() => http.get(_uri(path, query), headers: _headers));
    return _decode(response);
  }

  Future<Map<String, dynamic>> post(
    String path, [
    Map<String, dynamic> body = const {},
  ]) async {
    final response = await _send(() => http.post(
          _uri(path),
          headers: _headers,
          body: jsonEncode(body),
        ));
    return _decode(response);
  }

  Future<http.Response> _send(Future<http.Response> Function() request) async {
    try {
      return await request().timeout(const Duration(seconds: 18));
    } on ApiException {
      rethrow;
    } catch (_) {
      throw const ApiException(
        'Could not connect to GoTogether. Check that the API is running and the phone can reach this computer.',
      );
    }
  }

  Map<String, dynamic> _decode(http.Response response) {
    Map<String, dynamic> data;
    try {
      final decoded = jsonDecode(response.body);
      data = decoded is Map<String, dynamic>
          ? decoded
          : Map<String, dynamic>.from(decoded as Map);
    } catch (_) {
      data = <String, dynamic>{};
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(
        data['error']?.toString() ?? 'The request could not be completed.',
        statusCode: response.statusCode,
      );
    }
    return data;
  }

  Future<AppSession> login(String email, String password) async {
    final data =
        await post('/auth/login', {'email': email, 'password': password});
    return AppSession.fromJson(data);
  }

  Future<AppSession> register({
    required String name,
    required String email,
    required String password,
    required String role,
  }) async {
    final data = await post('/auth/register', {
      'name': name,
      'email': email,
      'password': password,
      'role': role,
    });
    return AppSession.fromJson(data);
  }

  Future<List<Ride>> searchRides({
    required String origin,
    required String destination,
    required int seats,
    DateTime? date,
  }) async {
    final query = <String, String>{
      'origin': origin,
      'destination': destination,
      'seats': '$seats',
      if (date != null)
        'date': '${date.year.toString().padLeft(4, '0')}-'
            '${date.month.toString().padLeft(2, '0')}-'
            '${date.day.toString().padLeft(2, '0')}',
    };
    final data = await get('/rides/search', query: query);
    final items = data['rides'] as List? ?? const [];
    return items
        .map((item) => Ride.fromJson(Map<String, dynamic>.from(item as Map)))
        .toList();
  }

  Future<Ride> rideDetails(int id) async {
    final data = await get('/rides/$id');
    return Ride.fromJson(Map<String, dynamic>.from(data['ride'] as Map));
  }

  Future<Map<String, dynamic>> createBooking({
    required int rideId,
    required int seats,
    required String paymentMethod,
  }) =>
      post('/bookings', {
        'rideId': rideId,
        'seats': seats,
        'paymentMethod': paymentMethod,
      });

  Future<List<Booking>> myBookings() async {
    final data = await get('/bookings/my');
    final items = data['bookings'] as List? ?? const [];
    return items
        .map((item) => Booking.fromJson(Map<String, dynamic>.from(item as Map)))
        .toList();
  }

  Future<Map<String, dynamic>> myReviews() => get('/reviews/my');

  Future<List<Map<String, dynamic>>> myPublishedRides() async {
    final data = await get('/rides/my');
    return (data['rides'] as List? ?? const [])
        .map((item) => Map<String, dynamic>.from(item as Map))
        .toList();
  }

  Future<Map<String, dynamic>> submitReview({
    required int bookingId,
    required int rating,
    required int? drivingSkill,
    required String comment,
  }) =>
      post('/reviews', {
        'bookingId': bookingId,
        'rating': rating,
        if (drivingSkill != null) 'drivingSkill': drivingSkill,
        'comment': comment,
      });

  Future<Map<String, dynamic>> reportSafety({
    required int? reportedUserId,
    required int? rideId,
    required String category,
    required String description,
  }) =>
      post('/safety/reports', {
        if (reportedUserId != null) 'reportedUserId': reportedUserId,
        if (rideId != null) 'rideId': rideId,
        'category': category,
        'description': description,
      });

  Future<Map<String, dynamic>> publicTripTracking(String shareToken) =>
      get('/safety/track/$shareToken');

  Future<Map<String, dynamic>> shareLiveLocation({
    required int rideId,
    required double latitude,
    required double longitude,
  }) =>
      post('/safety/track/$rideId/location', {
        'lat': latitude,
        'lng': longitude,
      });

  Future<Map<String, dynamic>> changeRideStatus(int rideId, String action) =>
      post('/rides/$rideId/$action');

  Future<void> cancelBooking(int id) async {
    await post('/bookings/$id/cancel');
  }

  Future<Map<String, dynamic>?> driverProfile() async {
    final data = await get('/drivers/profile');
    return data['profile'] == null
        ? null
        : Map<String, dynamic>.from(data['profile'] as Map);
  }

  Future<String> saveDriverProfile(Map<String, dynamic> profile) async {
    final data = await post('/drivers/profile', profile);
    return data['message']?.toString() ??
        'Driver profile submitted for review.';
  }

  Future<Map<String, dynamic>> publishRide(Map<String, dynamic> ride) =>
      post('/rides', ride);
}

class AppUser {
  const AppUser({
    required this.id,
    required this.name,
    required this.email,
    required this.role,
  });

  final Object? id;
  final String name;
  final String email;
  final String role;

  factory AppUser.fromJson(Map<String, dynamic> json) => AppUser(
        id: json['id'],
        name: json['name']?.toString() ?? 'GoTogether member',
        email: json['email']?.toString() ?? '',
        role: json['role']?.toString() ?? 'passenger',
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'email': email,
        'role': role,
      };
}

class AppSession {
  const AppSession({required this.token, required this.user});

  final String token;
  final AppUser user;

  factory AppSession.fromJson(Map<String, dynamic> json) => AppSession(
        token: json['token']?.toString() ?? '',
        user: AppUser.fromJson(Map<String, dynamic>.from(json['user'] as Map)),
      );

  Map<String, dynamic> toJson() => {'token': token, 'user': user.toJson()};
}

DateTime parseApiDate(Object? value) {
  var raw = value?.toString().trim() ?? '';
  if (raw.isEmpty) return DateTime.now();
  raw = raw.replaceFirst(' ', 'T');
  final hasZone =
      raw.endsWith('Z') || RegExp(r'[+-]\d{2}:?\d{2}$').hasMatch(raw);
  if (!hasZone) raw = '${raw}Z';
  return DateTime.parse(raw).toLocal();
}

class Ride {
  const Ride({
    required this.id,
    required this.origin,
    required this.destination,
    required this.departureAt,
    required this.seatsAvailable,
    required this.seatsTotal,
    required this.pricePerSeat,
    required this.driverName,
    required this.notes,
    required this.status,
  });

  final int id;
  final String origin;
  final String destination;
  final DateTime departureAt;
  final int seatsAvailable;
  final int seatsTotal;
  final double pricePerSeat;
  final String driverName;
  final String notes;
  final String status;

  factory Ride.fromJson(Map<String, dynamic> json) => Ride(
        id: int.tryParse('${json['id']}') ?? 0,
        origin: json['origin']?.toString() ?? '',
        destination: json['destination']?.toString() ?? '',
        departureAt: parseApiDate(json['departure_at']),
        seatsAvailable: int.tryParse('${json['seats_available']}') ?? 0,
        seatsTotal: int.tryParse('${json['seats_total']}') ??
            (int.tryParse('${json['seats_available']}') ?? 0),
        pricePerSeat: double.tryParse('${json['price_per_seat']}') ?? 0,
        driverName: json['driver_name']?.toString() ?? 'GoTogether driver',
        notes: json['notes']?.toString() ?? '',
        status: json['status']?.toString() ?? 'published',
      );
}

class Booking {
  const Booking({
    required this.id,
    required this.seats,
    required this.totalPrice,
    required this.paymentMethod,
    required this.status,
    required this.origin,
    required this.destination,
    required this.departureAt,
    required this.driverName,
    required this.rideId,
    required this.targetUserId,
    required this.liveShareToken,
    required this.rideStatus,
    required this.isDriverBooking,
  });

  final int id;
  final int seats;
  final double totalPrice;
  final String paymentMethod;
  final String status;
  final String origin;
  final String destination;
  final DateTime departureAt;
  final String driverName;
  final int rideId;
  final int? targetUserId;
  final String? liveShareToken;
  final String rideStatus;
  final bool isDriverBooking;

  factory Booking.fromJson(Map<String, dynamic> json) => Booking(
        id: int.tryParse('${json['id']}') ?? 0,
        seats: int.tryParse('${json['seats']}') ?? 1,
        totalPrice: double.tryParse('${json['total_price']}') ?? 0,
        paymentMethod: json['payment_method']?.toString() ?? 'cash',
        status: json['status']?.toString() ?? 'confirmed',
        origin: json['origin']?.toString() ?? '',
        destination: json['destination']?.toString() ?? '',
        departureAt: parseApiDate(json['departure_at']),
        driverName: json['driver_name']?.toString() ?? 'GoTogether driver',
        rideId: int.tryParse('${json['ride_id']}') ?? 0,
        targetUserId: int.tryParse(
            '${json['is_driver_booking'] == true ? json['passenger_id'] : json['driver_id']}'),
        liveShareToken: json['live_share_token']?.toString(),
        rideStatus: json['ride_status']?.toString() ?? '',
        isDriverBooking: json['is_driver_booking'] == true,
      );
}
