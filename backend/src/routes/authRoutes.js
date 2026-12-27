const express = require('express');
const { auth } = require('../middleware/auth');
const { asyncRoute } = require('../utils/helpers');
const authService = require('../services/authService');
const rateLimit = require('express-rate-limit');

const router = express.Router();

router.post('/register', asyncRoute(async (req, res) => {
  const result = await authService.registerEmail(req.body || {});
  res.status(201).json(result);
}));

router.post('/login', asyncRoute(async (req, res) => {
  const result = await authService.loginEmail(req.body || {});
  res.json(result);
}));

router.use('/otp', rateLimit({ windowMs: 15 * 60 * 1000, limit: 20 }));

router.post('/otp/request', asyncRoute(async (req, res) => {
  const result = await authService.requestOtp(req.body || {});
  res.json(result);
}));

router.post('/otp/login', asyncRoute(async (req, res) => {
  const result = await authService.loginWithEmailOtp(req.body || {});
  res.json(result);
}));

router.post('/verify-contact', auth, asyncRoute(async (req, res) => {
  const result = await authService.verifyContactForUser(req.user.id, req.body || {});
  res.json(result);
}));

router.get('/config', (req, res) => {
  res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || '' });
});

router.post('/google', asyncRoute(async (req, res) => {
  res.json(await authService.loginWithGoogle((req.body || {}).idToken));
}));

module.exports = router;
