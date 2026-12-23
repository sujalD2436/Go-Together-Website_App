require('dotenv').config();
const otpDb = require('./config/database');
const otpPool = typeof otpDb.execute === 'function' ? otpDb : otpDb.pool;
const { createEmailOtpRouter } = require('./routes/emailOtpRoutes');
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const db = require('./config/database');
const { auth } = require('./middleware/auth');
const { asyncRoute } = require('./utils/helpers');
const { sanitizeUser } = require('./services/authService');
const { computeExperience } = require('./services/experienceService');

const authRoutes = require('./routes/authRoutes');
const profileRoutes = require('./routes/profileRoutes');
const vehicleRoutes = require('./routes/vehicleRoutes');
const driverRoutes = require('./routes/driverRoutes');
const geoRoutes = require('./routes/geoRoutes');
const rideRoutes = require('./routes/rideRoutes');
const alertRoutes = require('./routes/alertRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const messageRoutes = require('./routes/messageRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const reviewRoutes = require('./routes/reviewRoutes');
const safetyRoutes = require('./routes/safetyRoutes');
const adminRoutes = require('./routes/adminRoutes');
const subscriptionRoutes = require('./routes/subscriptionRoutes');
const rideService = require('./services/rideService');
const rideAlertService = require('./services/rideAlertService');

rideService.registerAlertHook(rideAlertService.notifyMatchingAlerts);

const app = express();
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.WEB_ORIGIN ? process.env.WEB_ORIGIN.split(',') : true }));
app.use(express.json({ limit: '512kb' }));
app.use('/api/auth/email-otp', createEmailOtpRouter(otpPool));
app.use('/api/', rateLimit({ windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: true, legacyHeaders: false }));

app.get('/api/health', (req, res) => res.json({ status: 'ok', service: 'gotogether-api' }));
app.get('/api/ready', async (req, res) => {
  try {
    await db.query('SELECT booking_for FROM bookings LIMIT 1');
    await db.query('SELECT current_accuracy_m FROM rides LIMIT 1');
    res.json({ status: 'ready' });
  } catch {
    res.status(503).json({ status: 'unavailable' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/vehicles', vehicleRoutes);
app.use('/api/drivers', driverRoutes);
app.use('/api/geo', geoRoutes);
app.use('/api/rides', rideRoutes);
app.use('/api/rides', messageRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/safety', safetyRoutes);
app.use('/api/alerts', alertRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/subscriptions', subscriptionRoutes);

app.get('/api/me', auth, asyncRoute(async (req, res) => {
  const [driverRows] = await db.execute('SELECT verification_status FROM driver_profiles WHERE user_id = ?', [req.user.id]);
  const experience = computeExperience(req.user, driverRows[0] || null);
  res.json({ user: sanitizeUser(req.user), experience });
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'API route not found' }));

// Hosted builds serve the generated website alongside the API.
const webDir = path.resolve(__dirname, process.env.NODE_ENV === 'production' ? '../../web/dist' : '../../web');
app.use(express.static(webDir));
app.get('/track/:token', (req, res) => {
  res.redirect(`/#track/${encodeURIComponent(req.params.token)}`);
});

app.use((err, req, res, next) => {
  if (!err.status) console.error(err);
  if (res.headersSent) return next(err);
  const status = err.status || 500;
  res.status(status).json({
    error: status === 500 && process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
  });
});

if (require.main === module) {
  const port = Number(process.env.PORT || 4000);
  const host = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    console.error('JWT_SECRET must be set to a random string of at least 32 characters in backend/.env');
    process.exit(1);
  }
  app.listen(port, host, () => console.log(`GoTogether API listening on ${host}:${port}`));
}

module.exports = app;
