const db = require('./config/database');

const DEMO_EMAIL = 'demo.driver@gotogether.local';
const DEMO_NAME = 'GoTogether Demo Driver';
const DEMO_VEHICLE_PLATE = 'GT-DEMO-01';

const demoRoutes = [
  {
    origin: 'Pune',
    destination: 'Mumbai',
    daysAhead: 1,
    hourUtc: 4,
    minutes: 30,
    distanceKm: 150,
    durationMin: 210,
    price: 480,
    summary: 'Expressway · Lonavala stopover',
    stops: [
      { name: 'Pune', lat: 18.5204, lng: 73.8567, etaMin: 0, distanceKm: 0, price: 0 },
      { name: 'Lonavala', lat: 18.7546, lng: 73.4062, etaMin: 90, distanceKm: 65, price: 210 },
      { name: 'Mumbai', lat: 19.0760, lng: 72.8777, etaMin: 210, distanceKm: 150, price: 480 },
    ],
  },
  {
    origin: 'Delhi',
    destination: 'Jaipur',
    daysAhead: 2,
    hourUtc: 5,
    minutes: 0,
    distanceKm: 280,
    durationMin: 300,
    price: 790,
    summary: 'Highway ride · Gurugram stopover',
    stops: [
      { name: 'Delhi', lat: 28.6139, lng: 77.2090, etaMin: 0, distanceKm: 0, price: 0 },
      { name: 'Gurugram', lat: 28.4595, lng: 77.0266, etaMin: 45, distanceKm: 30, price: 100 },
      { name: 'Jaipur', lat: 26.9124, lng: 75.7873, etaMin: 300, distanceKm: 280, price: 790 },
    ],
  },
  {
    origin: 'Bengaluru',
    destination: 'Mysuru',
    daysAhead: 3,
    hourUtc: 3,
    minutes: 0,
    distanceKm: 145,
    durationMin: 180,
    price: 350,
    summary: 'Easy morning ride · Mandya stopover',
    stops: [
      { name: 'Bengaluru', lat: 12.9716, lng: 77.5946, etaMin: 0, distanceKm: 0, price: 0 },
      { name: 'Mandya', lat: 12.5220, lng: 76.8950, etaMin: 105, distanceKm: 100, price: 240 },
      { name: 'Mysuru', lat: 12.2958, lng: 76.6394, etaMin: 180, distanceKm: 145, price: 350 },
    ],
  },
];

function mysqlDateTime(value) {
  return value.toISOString().slice(0, 19).replace('T', ' ');
}

function departureDate(route) {
  const value = new Date();
  value.setUTCDate(value.getUTCDate() + route.daysAhead);
  value.setUTCHours(route.hourUtc, route.minutes, 0, 0);
  return value;
}

async function ensureDemoDriver(conn) {
  const [users] = await conn.execute('SELECT id FROM users WHERE email = ? LIMIT 1', [DEMO_EMAIL]);
  let userId;

  if (users.length) {
    userId = users[0].id;
    await conn.execute(
      `UPDATE users
       SET name = ?, role = 'driver', status = 'active', email_verified = TRUE,
           phone_verified = TRUE, rating_avg = 4.9, rating_count = 28,
           completed_rides_count = 34, bio = ?
       WHERE id = ?`,
      [DEMO_NAME, 'Fictional local demo profile for the GoTogether website walkthrough.', userId]
    );
  } else {
    const [result] = await conn.execute(
      `INSERT INTO users (
         name, email, role, status, email_verified, phone_verified,
         rating_avg, rating_count, completed_rides_count, bio
       ) VALUES (?, ?, 'driver', 'active', TRUE, TRUE, 4.9, 28, 34, ?)`,
      [DEMO_NAME, DEMO_EMAIL, 'Fictional local demo profile for the GoTogether website walkthrough.']
    );
    userId = result.insertId;
  }

  await conn.execute(
    `INSERT INTO driver_profiles (
       user_id, phone, license_number, vehicle_make, vehicle_model,
       vehicle_plate, document_notes, verification_status
     ) VALUES (?, '+91 90000 00001', 'GT-DEMO-LICENSE', 'GoTogether', 'Comet', ?,
               'Fictional local demo profile; no real identity documents are stored.', 'verified')
     ON DUPLICATE KEY UPDATE
       phone = VALUES(phone), license_number = VALUES(license_number),
       vehicle_make = VALUES(vehicle_make), vehicle_model = VALUES(vehicle_model),
       vehicle_plate = VALUES(vehicle_plate), document_notes = VALUES(document_notes),
       verification_status = 'verified'`,
    [userId, DEMO_VEHICLE_PLATE]
  );

  const [vehicles] = await conn.execute(
    'SELECT id FROM vehicles WHERE user_id = ? AND license_plate = ? LIMIT 1',
    [userId, DEMO_VEHICLE_PLATE]
  );
  if (vehicles.length) return { userId, vehicleId: vehicles[0].id };

  const [vehicleResult] = await conn.execute(
    `INSERT INTO vehicles (user_id, make, model, year, color, license_plate, vehicle_type, seats_capacity, is_default)
     VALUES (?, 'GoTogether', 'Comet', 2024, 'Forest green', ?, 'sedan', 4, TRUE)`,
    [userId, DEMO_VEHICLE_PLATE]
  );
  return { userId, vehicleId: vehicleResult.insertId };
}

async function seedRoute(conn, driverId, vehicleId, route) {
  const departureAt = departureDate(route);
  const arrivalAt = new Date(departureAt.getTime() + route.durationMin * 60000);
  const notes = `GoTogether demo data: ${route.origin} to ${route.destination}. Fictional sample listing.`;
  const [existing] = await conn.execute(
    `SELECT id FROM rides
     WHERE driver_id = ? AND origin = ? AND destination = ? AND status = 'published'
       AND departure_at > UTC_TIMESTAMP() AND notes = ?
     ORDER BY departure_at ASC LIMIT 1`,
    [driverId, route.origin, route.destination, notes]
  );
  if (existing.length) return { created: false, rideId: existing[0].id };

  const [rideResult] = await conn.execute(
    `INSERT INTO rides (
       driver_id, vehicle_id, origin, origin_address, origin_lat, origin_lng,
       destination, dest_address, dest_lat, dest_lng, departure_at, arrival_at,
       distance_km, duration_min, route_summary, seats_total, seats_available,
       price_per_seat, recommended_price, currency, max_2_in_back, luggage_size,
       booking_mode, ladies_only, notes, status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 3, 3, ?, ?, 'INR', TRUE, 'medium', 'instant', FALSE, ?, 'published')`,
    [
      driverId, vehicleId,
      route.origin, route.origin, route.stops[0].lat, route.stops[0].lng,
      route.destination, route.destination,
      route.stops.at(-1).lat, route.stops.at(-1).lng,
      mysqlDateTime(departureAt), mysqlDateTime(arrivalAt),
      route.distanceKm, route.durationMin, route.summary,
      route.price, route.price, notes,
    ]
  );

  for (let index = 0; index < route.stops.length; index += 1) {
    const stop = route.stops[index];
    const stopArrival = new Date(departureAt.getTime() + stop.etaMin * 60000);
    await conn.execute(
      `INSERT INTO ride_stops (
         ride_id, stop_order, city_name, address, lat, lng, arrival_at,
         distance_from_start_km, price_from_start
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        rideResult.insertId, index, stop.name, stop.name, stop.lat, stop.lng,
        mysqlDateTime(stopArrival), stop.distanceKm, stop.price,
      ]
    );
  }

  return { created: true, rideId: rideResult.insertId };
}

async function main() {
  require('dotenv').config();
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Demo records are disabled when NODE_ENV=production.');
  }

  const seeded = await db.withTransaction(async (conn) => {
    const { userId, vehicleId } = await ensureDemoDriver(conn);
    const routes = [];
    for (const route of demoRoutes) routes.push(await seedRoute(conn, userId, vehicleId, route));
    return routes;
  });

  const created = seeded.filter((item) => item.created).length;
  console.log(`Demo data ready: ${created} new ride(s), ${seeded.length - created} already available.`);
  console.log('These listings use fictional local demo data and contain no real identity documents.');
}

main()
  .catch((error) => {
    console.error(`Could not seed GoTogether demo data: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => db.end());
