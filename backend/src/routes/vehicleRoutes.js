const express = require('express');
const { auth, allow } = require('../middleware/auth');
const { asyncRoute } = require('../utils/helpers');
const profileService = require('../services/profileService');

const router = express.Router();

router.get('/', auth, asyncRoute(async (req, res) => {
  const vehicles = await profileService.listVehicles(req.user.id);
  res.json({ vehicles });
}));

router.post('/', auth, allow('passenger', 'driver', 'admin'), asyncRoute(async (req, res) => {
  const vehicle = await profileService.createVehicle(req.user.id, req.body || {});
  res.status(201).json({ vehicle });
}));

router.put('/:id', auth, asyncRoute(async (req, res) => {
  const vehicle = await profileService.updateVehicle(req.user.id, Number(req.params.id), req.body || {});
  res.json({ vehicle });
}));

router.delete('/:id', auth, asyncRoute(async (req, res) => {
  const result = await profileService.deleteVehicle(req.user.id, Number(req.params.id));
  res.json(result);
}));

module.exports = router;
