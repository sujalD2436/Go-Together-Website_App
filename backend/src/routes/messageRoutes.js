const express = require('express');
const { auth } = require('../middleware/auth');
const { asyncRoute } = require('../utils/helpers');
const messagingService = require('../services/messagingService');

const router = express.Router();

router.get('/:rideId/questions', asyncRoute(async (req, res) => {
  const questions = await messagingService.listQuestions(Number(req.params.rideId));
  res.json({ questions });
}));

router.post('/:rideId/questions', auth, asyncRoute(async (req, res) => {
  const question = await messagingService.askQuestion(Number(req.params.rideId), req.user.id, req.body?.questionText);
  res.status(201).json({ question });
}));

router.post('/:rideId/questions/:qid/answer', auth, asyncRoute(async (req, res) => {
  const question = await messagingService.answerQuestion(
    Number(req.params.rideId),
    Number(req.params.qid),
    req.user.id,
    req.body?.answerText
  );
  res.json({ question });
}));

router.get('/:rideId/chat', auth, asyncRoute(async (req, res) => {
  const messages = await messagingService.listTripMessages(Number(req.params.rideId), req.user.id);
  res.json({ messages });
}));

router.post('/:rideId/chat', auth, asyncRoute(async (req, res) => {
  const message = await messagingService.sendTripMessage(Number(req.params.rideId), req.user.id, req.body || {});
  res.status(201).json({ message });
}));

module.exports = router;
