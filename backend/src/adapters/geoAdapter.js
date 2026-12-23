const photonBase = (process.env.PHOTON_BASE_URL || 'https://photon.komoot.io').replace(/\/$/, '');
const osrmBase = (process.env.OSRM_BASE_URL || 'https://router.project-osrm.org').replace(/\/$/, '');
const cache = new Map();

function haversineKm(lat1, lng1, lat2, lng2) {
  const rad = n => Number(n) * Math.PI / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

function providerError(message) {
  const error = new Error(message);
  error.status = 503;
  return error;
}

async function requestJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error('Provider unavailable');
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function photonPlace(feature) {
  const p = feature?.properties || {};
  const [lng, lat] = feature?.geometry?.coordinates || [];
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const name = p.name || p.city || p.town || p.village || p.suburb || 'Selected place';
  const address = [p.name, p.street, p.district, p.city || p.town || p.village, p.state, p.country]
    .filter((part, index, parts) => part && parts.indexOf(part) === index).join(', ');
  return { name: String(name).slice(0, 120), address: String(address || name).slice(0, 220), lat, lng, source: 'photon' };
}

async function geocodeSearch(query, limit = 6) {
  const q = String(query || '').trim();
  if (q.length < 3) return [];
  const count = Math.max(1, Math.min(10, Number(limit) || 6));
  const key = JSON.stringify([q.toLowerCase(), count]);
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return cached.value;
  try {
    const data = await requestJson(photonBase + '/api/?lang=en&limit=' + count + '&q=' + encodeURIComponent(q));
    const value = (data.features || []).map(photonPlace).filter(Boolean);
    if (cache.size >= 500) cache.delete(cache.keys().next().value);
    cache.set(key, { value, expires: Date.now() + 3600000 });
    return value;
  } catch {
    throw providerError('Location search is temporarily unavailable. Please try again.');
  }
}

async function reverseGeocode(latValue, lngValue) {
  const lat = Number(latValue);
  const lng = Number(lngValue);
  if (latValue == null || lngValue == null || !Number.isFinite(lat) || !Number.isFinite(lng) ||
      Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    const error = new Error('A valid map coordinate is required.');
    error.status = 400;
    throw error;
  }
  try {
    const data = await requestJson(photonBase + '/reverse?lat=' + lat + '&lon=' + lng + '&limit=1&lang=en');
    const place = photonPlace(data.features?.[0]);
    if (!place) throw new Error('No address');
    return place;
  } catch {
    throw providerError('Address lookup is temporarily unavailable. Try another point or try again later.');
  }
}

async function resolvePlace(place) {
  if (place && typeof place === 'object' && place.lat != null && place.lng != null &&
      Number.isFinite(Number(place.lat)) && Number.isFinite(Number(place.lng)) &&
      Math.abs(Number(place.lat)) <= 90 && Math.abs(Number(place.lng)) <= 180) {
    return { name: String(place.name || place.cityName || 'Selected place'), address: String(place.address || place.name || 'Selected place'), lat: Number(place.lat), lng: Number(place.lng) };
  }
  const text = typeof place === 'string' ? place : place?.name || place?.cityName || '';
  const results = await geocodeSearch(text, 1);
  if (!results.length) {
    const error = new Error('Location not found. Select a suggested place or map point.');
    error.status = 400;
    throw error;
  }
  return results[0];
}

async function getRouteAlternatives(rawWaypoints) {
  if (!Array.isArray(rawWaypoints) || rawWaypoints.length < 2) throw new Error('At least origin and destination are required');
  const resolved = [];
  for (const waypoint of rawWaypoints) resolved.push(await resolvePlace(waypoint));
  const coordinates = resolved.map(p => p.lng + ',' + p.lat).join(';');
  let data;
  try {
    data = await requestJson(osrmBase + '/route/v1/driving/' + coordinates + '?alternatives=true&overview=full&geometries=geojson');
  } catch {
    throw providerError('Route planning is temporarily unavailable. Please try again.');
  }
  if (!Array.isArray(data.routes) || !data.routes.length) {
    throw providerError('No route is currently available for these locations.');
  }
  const alternatives = data.routes.slice(0, 3).map((route, index) => {
    const distanceKm = Number((route.distance / 1000).toFixed(1));
    const durationMin = Math.max(1, Math.round(route.duration / 60));
    const coords = route.geometry?.coordinates || [];
    const step = Math.max(1, Math.ceil(coords.length / 120));
    const polyline = coords.filter((_, i) => i % step === 0 || i === coords.length - 1).map(([lng, lat]) => [lat, lng]);
    let distance = 0;
    let seconds = 0;
    const stops = resolved.map((place, i) => {
      if (i > 0) {
        distance += Number(route.legs?.[i - 1]?.distance || 0);
        seconds += Number(route.legs?.[i - 1]?.duration || 0);
      }
      return { ...place, stopOrder: i, distanceFromStartKm: Number((distance / 1000).toFixed(2)), etaOffsetMin: Math.round(seconds / 60) };
    });
    return { id: 'osrm-' + index, summary: index === 0 ? 'Suggested route' : 'Alternative route ' + index, distanceKm, durationMin, polyline, stops, source: 'osrm' };
  });
  return { resolvedWaypoints: resolved, alternatives };
}

module.exports = { haversineKm, geocodeSearch, reverseGeocode, resolvePlace, getRouteAlternatives };
