const express = require('express');
const { asyncRoute } = require('../utils/helpers');
const { geocodeSearch } = require('../adapters/geoAdapter');

const router = express.Router();

router.get('/autocomplete', asyncRoute(async (req, res) => {
  const q = String(req.query.q || '').trim();
  const limit = Math.min(10, Math.max(1, Number(req.query.limit) || 6));
  const places = await geocodeSearch(q, limit);
  res.json({ places });
}));

module.exports = router;
