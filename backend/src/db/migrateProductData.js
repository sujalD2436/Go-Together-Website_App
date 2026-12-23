const fs = require('node:fs/promises');
const path = require('node:path');
const db = require('../config/database');

const columns = {
  bookings: {
    booking_for: "ENUM('self','other') NOT NULL DEFAULT 'self'",
    recipient_name: 'VARCHAR(120) NULL',
    recipient_contact: 'VARCHAR(190) NULL',
    offered_price_per_seat: 'DECIMAL(10,2) NULL',
    tip_amount: 'DECIMAL(10,2) NOT NULL DEFAULT 0',
  },
  rides: {
    current_accuracy_m: 'DECIMAL(10,2) NULL',
    location_observed_at: 'DATETIME NULL',
  },
};

async function migrateProductData() {
  const host = process.env.DB_HOST || '127.0.0.1';
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
    throw new Error('This local migration only runs against a local MySQL server.');
  }
  const [existing] = await db.query(
    'SELECT TABLE_NAME AS t, COLUMN_NAME AS c, COLUMN_TYPE AS type FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()'
  );
  const tables = new Set(existing.map(row => row.t));
  for (const [table, fields] of Object.entries(columns)) {
    if (!tables.has(table)) throw new Error('Missing base table: ' + table);
    for (const [name, definition] of Object.entries(fields)) {
      if (!existing.some(row => row.t === table && row.c === name)) {
        await db.query('ALTER TABLE ' + table + ' ADD COLUMN ' + name + ' ' + definition);
        console.log('Added ' + table + '.' + name);
      }
    }
  }
  const enums = [
    ['vehicles', 'vehicle_type', ['hatchback','sedan','suv','mpv','ev','luxury','motorcycle','scooter'], "NOT NULL DEFAULT 'sedan'"],
    ['reports', 'category', ['safety','no_show','pricing_abuse','harassment','fake_profile','other','spam','repeated_cancellation','malicious_content'], "NOT NULL DEFAULT 'other'"],
  ];
  for (const [table, column, values, suffix] of enums) {
    const current = existing.find(row => row.t === table && row.c === column);
    if (!current) throw new Error('Missing base column: ' + table + '.' + column);
    const old = [...current.type.matchAll(/'([^']+)'/g)].map(match => match[1]);
    if (!old.length || old.some(value => !values.includes(value))) throw new Error('Unexpected values in ' + table + '.' + column);
    if (values.some(value => !old.includes(value))) {
      await db.query('ALTER TABLE ' + table + ' MODIFY COLUMN ' + column + " ENUM('" + values.join("','") + "') " + suffix);
      console.log('Extended ' + table + '.' + column);
    }
  }
  const schema = await fs.readFile(path.join(__dirname, '../../../database/schema.sql'), 'utf8');
  for (const table of ['subscription_requests', 'subscriptions', 'driver_vehicle_media']) {
    if (tables.has(table)) continue;
    const match = schema.match(new RegExp('CREATE TABLE IF NOT EXISTS ' + table + ' \\([\\s\\S]*?\\n\\);'));
    if (!match) throw new Error('Missing schema definition: ' + table);
    await db.query(match[0]);
    console.log('Created ' + table);
  }
}

if (require.main === module) {
  migrateProductData().then(() => console.log('Product data migration complete.'))
    .catch(error => { console.error(error.message); process.exitCode = 1; })
    .finally(() => db.end());
}
module.exports = { migrateProductData };
