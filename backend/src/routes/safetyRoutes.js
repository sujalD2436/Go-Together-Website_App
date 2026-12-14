const express = require('express');
const { auth } = require('../middleware/auth');
const { asyncRoute } = require('../utils/helpers');
const safetyService = require('../services/safetyService');

const router = express.Router();

router.get('/track/:token', asyncRoute(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const data = await safetyService.getPublicLiveTrip(req.params.token);
  res.json(data);
}));

router.post('/track/:rideId/location', auth, asyncRoute(async (req, res) => {
  const result = await safetyService.updateLiveLocation(req.user.id, Number(req.params.rideId), req.body || {});
  res.json(result);
}));

router.post('/reports', auth, asyncRoute(async (req, res) => {
  const result = await safetyService.createReport(req.user.id, req.body || {});
  res.status(201).json(result);
}));

module.exports = router;
