const test = require('node:test');
const assert = require('node:assert/strict');
const { resolvePlace, getRouteAlternatives } = require('../src/adapters/geoAdapter');

test('selected coordinates are preserved', async () => {
  const point = await resolvePlace({ name: 'Pickup', lat: 18.5, lng: 73.8 });
  assert.equal(point.lat, 18.5);
  assert.equal(point.lng, 73.8);
});

test('unresolved places do not receive invented coordinates', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => { throw new Error('offline'); };
  try {
    await assert.rejects(resolvePlace('Unknown place'), { status: 503 });
    await assert.rejects(getRouteAlternatives([
      { name: 'A', lat: 18.5, lng: 73.8 },
      { name: 'B', lat: 19.0, lng: 72.8 },
    ]), { status: 503 });
  } finally {
    global.fetch = originalFetch;
  }
});
