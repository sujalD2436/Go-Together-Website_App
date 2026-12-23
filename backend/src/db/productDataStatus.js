const db = require('../config/database');
const tables = [
  'users', 'driver_profiles', 'vehicles', 'rides', 'ride_stops', 'bookings',
  'reviews', 'reports', 'trip_messages', 'notifications', 'subscription_requests',
  'subscriptions', 'driver_vehicle_media',
];
async function main() {
  const [[identity]] = await db.query('SELECT DATABASE() AS name');
  console.log('MySQL: ' + (process.env.DB_HOST || '127.0.0.1') + ':' + (process.env.DB_PORT || 3306));
  console.log('Database: ' + identity.name);
  const [rows] = await db.query('SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()');
  const available = new Set(rows.map(row => row.name));
  for (const table of tables) {
    if (!available.has(table)) { console.log(table + ': missing'); continue; }
    const [[count]] = await db.query('SELECT COUNT(*) AS total FROM ' + table);
    console.log(table + ': ' + count.total);
  }
}
main().catch(error => { console.error('Database check failed: ' + (error.code || error.message)); process.exitCode = 1; })
  .finally(() => db.end());
