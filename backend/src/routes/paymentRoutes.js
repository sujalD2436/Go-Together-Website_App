const express = require('express');
const { auth, allow } = require('../middleware/auth');
const { asyncRoute } = require('../utils/helpers');
const paymentService = require('../services/paymentService');

const router = express.Router();

router.post('/quote', auth, asyncRoute(async (req, res) => {
  const quote = await paymentService.getBookingQuote(req.body || {});
  res.json({ quote });
}));

router.get('/wallet', auth, asyncRoute(async (req, res) => {
  const data = await paymentService.getWalletAndLedger(req.user.id);
  res.json(data);
}));

router.post('/wallet/topup', auth, asyncRoute(async (req, res) => {
  const result = await paymentService.topupWallet(req.user.id, req.body?.amount);
  res.json(result);
}));

router.post('/payouts', auth, allow('passenger', 'driver'), asyncRoute(async (req, res) => {
  const result = await paymentService.requestPayout(req.user.id, req.body || {});
  res.status(201).json(result);
}));

router.get('/receipts/:bookingId', auth, asyncRoute(async (req, res) => {
  const result = await paymentService.getBookingReceipt(req.user.id, Number(req.params.bookingId));
  res.json(result);
}));

module.exports = router;
