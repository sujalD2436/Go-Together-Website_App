const express = require('express');
const { auth, allow } = require('../middleware/auth');
const { asyncRoute } = require('../utils/helpers');
const profileService = require('../services/profileService');

const router = express.Router();

router.post('/profile', auth, allow('passenger', 'driver'), asyncRoute(async (req, res) => {
  const result = await profileService.saveDriverProfile(req.user.id, req.body || {});
  res.status(201).json(result);
}));

router.get('/profile', auth, allow('passenger', 'driver'), asyncRoute(async (req, res) => {
  const profile = await profileService.getDriverProfile(req.user.id);
  res.json({ profile });
}));

module.exports = router;
