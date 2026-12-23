const test = require('node:test');
const assert = require('node:assert/strict');
const { estimatePricing, segmentSeatPrice } = require('../src/services/pricingService');

test('two-wheeler estimates use the lower per-kilometre rate', () => {
  const bike = estimatePricing(100, 'two_wheeler');
  const car = estimatePricing(100, 'four_wheeler');
  assert.equal(bike.recommendedPrice, 120);
  assert.equal(car.recommendedPrice, 260);
  assert.ok(bike.minPrice < car.minPrice);
  assert.ok(bike.maxPrice < car.maxPrice);
});

test('existing callers retain four-wheeler pricing by default', () => {
  assert.deepEqual(estimatePricing(100), estimatePricing(100, 'four_wheeler'));
});

test('segment fares use the difference between stop prices', () => {
  assert.equal(segmentSeatPrice({ price_from_start: 40 }, { price_from_start: 120 }, 120), 80);
});
