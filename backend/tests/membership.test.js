const test = require('node:test');
const assert = require('node:assert/strict');
const { plans, freeLimit } = require('../src/services/subscriptionService');
const { parseMedia } = require('../src/services/vehicleMediaService');

test('membership durations and free allowance are configurable', () => {
  const previous = process.env.FREE_RIDE_LIMIT;
  process.env.FREE_RIDE_LIMIT = '2';
  try {
    assert.deepEqual(plans().map(plan => plan.months), [1, 3, 6, 12]);
    assert.equal(freeLimit(), 2);
  } finally {
    if (previous === undefined) delete process.env.FREE_RIDE_LIMIT;
    else process.env.FREE_RIDE_LIMIT = previous;
  }
});

test('vehicle review requires distinct views and media links', () => {
  const views = ['front', 'rear', 'side', 'interior', 'condition'].map(category => ({
    category, kind: 'photo', url: 'https://media.example/' + category + '.jpg',
  }));
  assert.equal(parseMedia(views).length, 5);
  assert.throws(() => parseMedia(views.slice(0, 4)));
  assert.throws(() => parseMedia(views.map(view => ({ ...view, url: views[0].url }))));
});
