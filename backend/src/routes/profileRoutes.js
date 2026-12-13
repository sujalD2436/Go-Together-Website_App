const express = require('express');
const { auth } = require('../middleware/auth');
const { asyncRoute } = require('../utils/helpers');
const profileService = require('../services/profileService');

const router = express.Router();

router.get('/me', auth, asyncRoute(async (req, res) => {
  const data = await profileService.getMyFullProfile(req.user.id);
  res.json(data);
}));

router.put('/me', auth, asyncRoute(async (req, res) => {
  const data = await profileService.updateMyProfile(req.user.id, req.body || {});
  res.json(data);
}));

router.post('/gov-id', auth, asyncRoute(async (req, res) => {
  const result = await profileService.submitGovId(req.user.id, req.body || {});
  res.status(201).json(result);
}));

router.get('/:id', asyncRoute(async (req, res) => {
  const data = await profileService.getPublicProfile(Number(req.params.id));
  res.json(data);
}));

module.exports = router;
