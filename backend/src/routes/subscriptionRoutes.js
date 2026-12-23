const express = require('express');
const { auth, allow } = require('../middleware/auth');
const { asyncRoute } = require('../utils/helpers');
const subscriptions = require('../services/subscriptionService');
const router = express.Router();

router.get('/plans', (req, res) => res.json({ plans: subscriptions.plans(), freeLimit: subscriptions.freeLimit() }));
router.get('/my', auth, asyncRoute(async (req, res) => {
  res.json(await subscriptions.overview(req.user.id));
}));
router.post('/requests', auth, asyncRoute(async (req, res) => {
  res.status(201).json(await subscriptions.requestPlan(req.user.id, req.body.months));
}));
router.get('/requests', auth, allow('admin'), asyncRoute(async (req, res) => {
  res.json({ requests: await subscriptions.pendingRequests() });
}));
router.post('/requests/:id/decision', auth, allow('admin'), asyncRoute(async (req, res) => {
  res.json(await subscriptions.decideRequest(Number(req.params.id), req.body.decision));
}));
module.exports = router;
