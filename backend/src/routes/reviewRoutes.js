const express = require('express');
const { auth } = require('../middleware/auth');
const { asyncRoute } = require('../utils/helpers');
const reviewService = require('../services/reviewService');

const router = express.Router();

router.get('/my', auth, asyncRoute(async (req, res) => {
  const data = await reviewService.listMyReviews(req.user.id);
  res.json(data);
}));

router.post('/', auth, asyncRoute(async (req, res) => {
  const result = await reviewService.submitReview(req.user.id, req.body || {});
  res.status(201).json(result);
}));

module.exports = router;
