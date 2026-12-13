const express = require('express');
const { auth } = require('../middleware/auth');
const { asyncRoute } = require('../utils/helpers');
const rideAlertService = require('../services/rideAlertService');

const router = express.Router();

router.get('/', auth, asyncRoute(async (req, res) => {
  const alerts = await rideAlertService.listAlerts(req.user.id);
  res.json({ alerts });
}));

router.post('/', auth, asyncRoute(async (req, res) => {
  const alert = await rideAlertService.createAlert(req.user.id, req.body || {});
  res.status(201).json({ alert });
}));

router.delete('/:id', auth, asyncRoute(async (req, res) => {
  const result = await rideAlertService.deleteAlert(req.user.id, Number(req.params.id));
  res.json(result);
}));

module.exports = router;
