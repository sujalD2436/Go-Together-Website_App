// Explicitly invoked local MySQL integration check. Creates and removes its own database.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const mysql = require('mysql2/promise');
require('dotenv').config();

async function main() {
  const host = process.env.DB_HOST || '127.0.0.1';
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
    throw new Error('Integration check requires a local MySQL server.');
  }
  const name = 'gotogether_check_' + Date.now() + '_' + Math.floor(Math.random() * 100000);
  const connection = await mysql.createConnection({
    host, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '', multipleStatements: true,
  });
  let created = false;
  let db;
  try {
    await connection.query('CREATE DATABASE `' + name + '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
    created = true;
    await connection.query('USE `' + name + '`');
    const schema = await fs.readFile(path.join(__dirname, '../../database/schema.sql'), 'utf8');
    await connection.query(schema.split(/\r?\n/).slice(2).join('\n'));
    process.env.DB_NAME = name;
    process.env.FREE_RIDE_LIMIT = '2';
    db = require('../src/config/database');
    await require('../src/db/migrate').runMigrations();
    const subscriptions = require('../src/services/subscriptionService');
    const media = require('../src/services/vehicleMediaService');
    const [driver] = await db.execute("INSERT INTO users (name, email, role) VALUES ('Driver', 'driver@example.test', 'driver')");
    const [passenger] = await db.execute("INSERT INTO users (name, email, role) VALUES ('Passenger', 'passenger@example.test', 'passenger')");
    const [ride] = await db.execute(
      "INSERT INTO rides (driver_id, origin, destination, departure_at, seats_total, seats_available, price_per_seat) VALUES (?, 'A', 'B', DATE_ADD(UTC_TIMESTAMP(), INTERVAL 2 DAY), 4, 4, 100)",
      [driver.insertId]
    );
    for (let i = 0; i < 2; i++) {
      await db.execute(
        "INSERT INTO bookings (ride_id, passenger_id, seats, total_price, payment_method, status) VALUES (?, ?, 1, 100, 'cash', 'completed')",
        [ride.insertId, passenger.insertId]
      );
    }
    assert.equal((await subscriptions.overview(passenger.insertId)).remaining, 0);
    await assert.rejects(subscriptions.requireAllowance(db, passenger.insertId), { status: 402 });
    const request = await subscriptions.requestPlan(passenger.insertId, 3);
    await subscriptions.decideRequest(request.id, 'approved');
    assert.ok((await subscriptions.overview(passenger.insertId)).activeUntil);
    await subscriptions.requireAllowance(db, passenger.insertId);
    const views = media.parseMedia(['front','rear','side','interior','condition'].map(category => ({
      category, kind: 'photo', url: 'https://media.example/' + category + '.jpg',
    })));
    const profiles = require('../src/services/profileService');
    const updated = await profiles.updateMyProfile(passenger.insertId, {
      bio: 'Integration profile', chattiness: 'bla', prefMusic: 'depends',
    });
    assert.equal(updated.user.bio, 'Integration profile');
    assert.equal(updated.user.chattiness, 'bla');
    assert.equal((await profiles.getMyFullProfile(passenger.insertId)).user.pref_music, 'depends');
    const profile = await profiles.saveDriverProfile(driver.insertId, {
      licenseNumber: 'TEST-LICENSE', vehicleMake: 'Test', vehicleModel: 'Test',
      vehiclePlate: 'TEST-123', vehicleType: 'motorcycle', media: views,
    });
    assert.equal(profile.profile.media.length, 5);
    assert.equal(profile.profile.vehicle_type, 'motorcycle');
    assert.equal((await media.listMedia(db, driver.insertId)).length, 5);
    console.log('Membership, allowance, migration and media integration checks passed.');
  } finally {
    if (db) await db.end();
    try {
      if (created) await connection.query('DROP DATABASE `' + name + '`');
    } finally { await connection.end(); }
  }
}
main().catch(error => { console.error('Integration check failed:', error.message); process.exitCode = 1; });
