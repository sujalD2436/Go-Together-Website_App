const express = require('express');
const { auth, allow } = require('../middleware/auth');
const { asyncRoute } = require('../utils/helpers');
const bookingService = require('../services/bookingService');
const paymentService = require('../services/paymentService');

const router = express.Router();

router.post('/', auth, allow('passenger', 'driver'), asyncRoute(async (req, res) => {
  const result = await bookingService.createBooking(req.user.id, req.body || {});
  res.status(201).json(result);
}));

router.get('/my', auth, allow('passenger', 'driver'), asyncRoute(async (req, res) => {
  const bookings = await bookingService.getMyBookings(req.user.id);
  res.json({ bookings });
}));

router.post('/:id/respond', auth, allow('passenger', 'driver'), asyncRoute(async (req, res) => {
  const result = await bookingService.respondToBooking(req.user.id, Number(req.params.id), req.body || {});
  res.json(result);
}));

router.post('/:id/verify-pin', auth, allow('passenger', 'driver'), asyncRoute(async (req, res) => {
  const result = await paymentService.verifyStartPin(req.user.id, Number(req.params.id), req.body?.pin);
  res.json(result);
}));

router.post('/:id/cancel', auth, allow('passenger', 'driver'), asyncRoute(async (req, res) => {
  const result = await bookingService.cancelBooking(req.user.id, Number(req.params.id), req.body || {});
  res.json(result);
}));

module.exports = router;
