const express = require('express');
const { auth } = require('../middleware/auth');
const { asyncRoute } = require('../utils/helpers');
const notificationService = require('../services/notificationService');

const router = express.Router();

router.get('/stream', auth, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  notificationService.subscribeSse(req.user.id, res);
});

router.get('/', auth, asyncRoute(async (req, res) => {
  const result = await notificationService.listNotifications(req.user.id);
  res.json(result);
}));

router.post('/read', auth, asyncRoute(async (req, res) => {
  const id = req.body?.id ? Number(req.body.id) : null;
  const result = await notificationService.markRead(req.user.id, id);
  res.json(result);
}));

module.exports = router;
