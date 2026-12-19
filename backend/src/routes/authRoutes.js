const express = require('express');
const { auth } = require('../middleware/auth');
const { asyncRoute } = require('../utils/helpers');
const authService = require('../services/authService');
const { getOAuthConfig } = require('../adapters/oauthAdapter');

const router = express.Router();

router.get('/config', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(getOAuthConfig());
});

router.post('/register', asyncRoute(async (req, res) => {
  const result = await authService.registerEmail(req.body || {});
  res.status(201).json(result);
}));

router.post('/login', asyncRoute(async (req, res) => {
  const result = await authService.loginEmail(req.body || {});
  res.json(result);
}));

router.post('/otp/request', asyncRoute(async (req, res) => {
  const result = await authService.requestOtp(req.body || {});
  res.json(result);
}));

router.post('/otp/login', asyncRoute(async (req, res) => {
  const result = await authService.loginWithPhoneOtp(req.body || {});
  res.json(result);
}));

router.post('/verify-contact', auth, asyncRoute(async (req, res) => {
  const result = await authService.verifyContactForUser(req.user.id, req.body || {});
  res.json(result);
}));

router.post('/oauth', asyncRoute(async (req, res) => {
  const result = await authService.loginWithOAuth(req.body || {});
  res.json(result);
}));

module.exports = router;
