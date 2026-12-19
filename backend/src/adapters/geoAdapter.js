const KNOWN_PLACES = [
  { name: 'Pune', state: 'Maharashtra', country: 'India', lat: 18.5204, lng: 73.8567, address: 'Pune, Maharashtra' },
  { name: 'Mumbai', state: 'Maharashtra', country: 'India', lat: 19.0760, lng: 72.8777, address: 'Mumbai, Maharashtra' },
  { name: 'Lonavala', state: 'Maharashtra', country: 'India', lat: 18.7557, lng: 73.4091, address: 'Lonavala, Maharashtra' },
  { name: 'Khopoli', state: 'Maharashtra', country: 'India', lat: 18.7855, lng: 73.3461, address: 'Khopoli, Maharashtra' },
  { name: 'Navi Mumbai', state: 'Maharashtra', country: 'India', lat: 19.0330, lng: 73.0297, address: 'Vashi / Navi Mumbai, Maharashtra' },
  { name: 'Thane', state: 'Maharashtra', country: 'India', lat: 19.2183, lng: 72.9781, address: 'Thane, Maharashtra' },
  { name: 'Nashik', state: 'Maharashtra', country: 'India', lat: 19.9975, lng: 73.7898, address: 'Nashik, Maharashtra' },
  { name: 'Igatpuri', state: 'Maharashtra', country: 'India', lat: 19.6967, lng: 73.5625, address: 'Igatpuri, Maharashtra' },
  { name: 'Shirdi', state: 'Maharashtra', country: 'India', lat: 19.7645, lng: 74.4762, address: 'Shirdi, Maharashtra' },
  { name: 'Satara', state: 'Maharashtra', country: 'India', lat: 17.6805, lng: 74.0183, address: 'Satara, Maharashtra' },
  { name: 'Kolhapur', state: 'Maharashtra', country: 'India', lat: 16.7050, lng: 74.2433, address: 'Kolhapur, Maharashtra' },
  { name: 'Solapur', state: 'Maharashtra', country: 'India', lat: 17.6599, lng: 75.9064, address: 'Solapur, Maharashtra' },
  { name: 'Chhatrapati Sambhajinagar', state: 'Maharashtra', country: 'India', lat: 19.8762, lng: 75.3433, address: 'Aurangabad, Maharashtra' },
  { name: 'Nagpur', state: 'Maharashtra', country: 'India', lat: 21.1458, lng: 79.0882, address: 'Nagpur, Maharashtra' },
  { name: 'Delhi', state: 'Delhi', country: 'India', lat: 28.6139, lng: 77.2090, address: 'New Delhi, Delhi' },
  { name: 'Gurugram', state: 'Haryana', country: 'India', lat: 28.4595, lng: 77.0266, address: 'Gurugram, Haryana' },
  { name: 'Manesar', state: 'Haryana', country: 'India', lat: 28.3526, lng: 76.9420, address: 'Manesar, Haryana' },
  { name: 'Neemrana', state: 'Rajasthan', country: 'India', lat: 27.9889, lng: 76.3883, address: 'Neemrana, Rajasthan' },
  { name: 'Jaipur', state: 'Rajasthan', country: 'India', lat: 26.9124, lng: 75.7873, address: 'Jaipur, Rajasthan' },
  { name: 'Udaipur', state: 'Rajasthan', country: 'India', lat: 24.5854, lng: 73.7125, address: 'Udaipur, Rajasthan' },
  { name: 'Agra', state: 'Uttar Pradesh', country: 'India', lat: 27.1767, lng: 78.0081, address: 'Agra, Uttar Pradesh' },
  { name: 'Noida', state: 'Uttar Pradesh', country: 'India', lat: 28.5355, lng: 77.3910, address: 'Noida, Uttar Pradesh' },
  { name: 'Mathura', state: 'Uttar Pradesh', country: 'India', lat: 27.4924, lng: 77.6737, address: 'Mathura, Uttar Pradesh' },
  { name: 'Lucknow', state: 'Uttar Pradesh', country: 'India', lat: 26.8467, lng: 80.9462, address: 'Lucknow, Uttar Pradesh' },
  { name: 'Kanpur', state: 'Uttar Pradesh', country: 'India', lat: 26.4499, lng: 80.3319, address: 'Kanpur, Uttar Pradesh' },
  { name: 'Chandigarh', state: 'Chandigarh', country: 'India', lat: 30.7333, lng: 76.7794, address: 'Chandigarh' },
  { name: 'Ambala', state: 'Haryana', country: 'India', lat: 30.3782, lng: 76.7767, address: 'Ambala, Haryana' },
  { name: 'Ludhiana', state: 'Punjab', country: 'India', lat: 30.9010, lng: 75.8573, address: 'Ludhiana, Punjab' },
  { name: 'Amritsar', state: 'Punjab', country: 'India', lat: 31.6340, lng: 74.8723, address: 'Amritsar, Punjab' },
  { name: 'Bengaluru', state: 'Karnataka', country: 'India', lat: 12.9716, lng: 77.5946, address: 'Bengaluru, Karnataka' },
  { name: 'Ramanagara', state: 'Karnataka', country: 'India', lat: 12.7150, lng: 77.2814, address: 'Ramanagara, Karnataka' },
  { name: 'Mandya', state: 'Karnataka', country: 'India', lat: 12.5218, lng: 76.8951, address: 'Mandya, Karnataka' },
  { name: 'Mysuru', state: 'Karnataka', country: 'India', lat: 12.2958, lng: 76.6394, address: 'Mysuru, Karnataka' },
  { name: 'Belagavi', state: 'Karnataka', country: 'India', lat: 15.8497, lng: 74.4977, address: 'Belagavi, Karnataka' },
  { name: 'Hubballi', state: 'Karnataka', country: 'India', lat: 15.3647, lng: 75.1240, address: 'Hubballi, Karnataka' },
  { name: 'Hyderabad', state: 'Telangana', country: 'India', lat: 17.3850, lng: 78.4867, address: 'Hyderabad, Telangana' },
  { name: 'Chennai', state: 'Tamil Nadu', country: 'India', lat: 13.0827, lng: 80.2707, address: 'Chennai, Tamil Nadu' },
  { name: 'Vellore', state: 'Tamil Nadu', country: 'India', lat: 12.9165, lng: 79.1325, address: 'Vellore, Tamil Nadu' },
  { name: 'Hosur', state: 'Tamil Nadu', country: 'India', lat: 12.7409, lng: 77.8253, address: 'Hosur, Tamil Nadu' },
  { name: 'Coimbatore', state: 'Tamil Nadu', country: 'India', lat: 11.0168, lng: 76.9558, address: 'Coimbatore, Tamil Nadu' },
  { name: 'Kochi', state: 'Kerala', country: 'India', lat: 9.9312, lng: 76.2673, address: 'Kochi, Kerala' },
  { name: 'Ahmedabad', state: 'Gujarat', country: 'India', lat: 23.0225, lng: 72.5714, address: 'Ahmedabad, Gujarat' },
  { name: 'Vadodara', state: 'Gujarat', country: 'India', lat: 22.3072, lng: 73.1812, address: 'Vadodara, Gujarat' },
  { name: 'Surat', state: 'Gujarat', country: 'India', lat: 21.1702, lng: 72.8311, address: 'Surat, Gujarat' },
  { name: 'Kolkata', state: 'West Bengal', country: 'India', lat: 22.5726, lng: 88.3639, address: 'Kolkata, West Bengal' },
  { name: 'Durgapur', state: 'West Bengal', country: 'India', lat: 23.5204, lng: 87.3119, address: 'Durgapur, West Bengal' },
  { name: 'Goa (Panaji)', state: 'Goa', country: 'India', lat: 15.4909, lng: 73.8278, address: 'Panaji, Goa' },
  { name: 'Paris', state: 'Ile-de-France', country: 'France', lat: 48.8566, lng: 2.3522, address: 'Paris, France' },
  { name: 'Lyon', state: 'Auvergne-Rhone-Alpes', country: 'France', lat: 45.7640, lng: 4.8357, address: 'Lyon, France' },
  { name: 'London', state: 'England', country: 'UK', lat: 51.5072, lng: -0.1276, address: 'London, United Kingdom' },
  { name: 'Manchester', state: 'England', country: 'UK', lat: 53.4808, lng: -2.2426, address: 'Manchester, United Kingdom' },
];

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in kilometres.
 */
function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = toRad(Number(lat2) - Number(lat1));
  const dLng = toRad(Number(lng2) - Number(lng1));
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(Number(lat1))) * Math.cos(toRad(Number(lat2))) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function deterministicFallbackCoords(name) {
  let hash = 0;
  const s = String(name || 'City').toLowerCase().trim();
  for (let i = 0; i < s.length; i += 1) {
    hash = (hash * 31 + s.charCodeAt(i)) % 100000;
  }
  const lat = 18.0 + (hash % 1100) / 100;
  const lng = 72.5 + ((Math.floor(hash / 1100) * 17) % 1000) / 100;
  return { name: String(name).trim(), address: String(name).trim(), lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)), source: 'synthetic' };
}

const photonCache = new Map();
const PHOTON_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

function cachePhoton(key, value) {
  photonCache.set(key, { value, expiresAt: Date.now() + PHOTON_CACHE_TTL_MS });
  if (photonCache.size > 500) {
    for (const [cacheKey, item] of photonCache) {
      if (item.expiresAt <= Date.now() || photonCache.size > 450) photonCache.delete(cacheKey);
      if (photonCache.size <= 450) break;
    }
  }
}

function photonPlace(feature) {
  const properties = feature?.properties || {};
  const [lng, lat] = feature?.geometry?.coordinates || [];
  if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) return null;
  const locality = properties.name || properties.city || properties.town || properties.village || properties.suburb || 'Selected place';
  const address = [
    properties.name,
    properties.street,
    properties.district,
    properties.city || properties.town || properties.village,
    properties.state,
    properties.country,
  ].filter((part, index, parts) => part && parts.indexOf(part) === index).join(', ');
  return {
    name: String(locality).slice(0, 120),
    address: String(address || locality).slice(0, 220),
    lat: Number(Number(lat).toFixed(6)),
    lng: Number(Number(lng).toFixed(6)),
    source: 'photon',
  };
}

async function photonRequest(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    return await fetch(url, {
      headers: { 'User-Agent': 'GoTogether/1.0 (local carpooling website)' },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Search-as-you-type through Photon (OpenStreetMap data), backed by the local
 * directory so common demo cities keep working when the network is unavailable.
 */
async function geocodeSearch(query, limit = 6) {
  const q = String(query || '').trim();
  if (!q) return [];
  const lower = q.toLowerCase();

  const localMatches = KNOWN_PLACES.filter((p) => p.name.toLowerCase().includes(lower))
    .slice(0, limit)
    .map((p) => ({ name: p.name, address: p.address, lat: p.lat, lng: p.lng, source: 'local' }));

  if (localMatches.length >= limit || q.length < 3) {
    return localMatches;
  }

  const cacheKey = `search:${lower}:${limit}`;
  const cached = photonCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return [...localMatches, ...cached.value.filter((place) => !localMatches.some((local) => local.name.toLowerCase() === place.name.toLowerCase()))].slice(0, limit);
  }

  try {
    const url = `https://photon.komoot.io/api/?limit=${limit}&lang=en&q=${encodeURIComponent(q)}`;
    const resp = await photonRequest(url);
    if (resp.ok) {
      const data = await resp.json();
      const remote = (data.features || []).map(photonPlace).filter(Boolean);
      cachePhoton(cacheKey, remote);
      const merged = [...localMatches];
      for (const r of remote) {
        if (!merged.some((m) => m.name.toLowerCase() === r.name.toLowerCase())) {
          merged.push(r);
        }
      }
      return merged.slice(0, limit);
    }
  } catch {
    // Offline or timeout fallback
  }

  return localMatches;
}

async function reverseGeocode(latValue, lngValue) {
  const lat = Number(latValue);
  const lng = Number(lngValue);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    const err = new Error('A valid map coordinate is required.');
    err.status = 400;
    throw err;
  }

  const cacheKey = `reverse:${lat.toFixed(5)}:${lng.toFixed(5)}`;
  const cached = photonCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const url = `https://photon.komoot.io/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&limit=1&lang=en`;
  const response = await photonRequest(url);
  if (!response.ok) throw new Error('The map provider could not find an address for this point.');
  const data = await response.json();
  const place = photonPlace((data.features || [])[0]);
  if (!place) throw new Error('No address was found for that map point. Try another nearby spot.');
  cachePhoton(cacheKey, place);
  return place;
}

async function resolvePlace(place) {
  if (place && Number.isFinite(Number(place.lat)) && Number.isFinite(Number(place.lng))) {
    return {
      name: String(place.name || place.cityName || 'Point').trim(),
      address: String(place.address || place.name || 'Point').trim(),
      lat: Number(place.lat),
      lng: Number(place.lng),
    };
  }
  const text = typeof place === 'string' ? place : place?.name || place?.cityName || '';
  const results = await geocodeSearch(text, 1);
  if (results.length) return results[0];
  return deterministicFallbackCoords(text);
}

function buildFallbackPolyline(stops, curveOffset = 0) {
  const coords = [];
  for (let i = 0; i < stops.length - 1; i += 1) {
    const a = stops[i];
    const b = stops[i + 1];
    const steps = 8;
    for (let s = 0; s < steps; s += 1) {
      const t = s / steps;
      const arch = Math.sin(t * Math.PI) * curveOffset;
      coords.push([
        Number((a.lat + (b.lat - a.lat) * t + arch).toFixed(5)),
        Number((a.lng + (b.lng - a.lng) * t - arch * 0.6).toFixed(5)),
      ]);
    }
  }
  const last = stops[stops.length - 1];
  coords.push([Number(last.lat.toFixed(5)), Number(last.lng.toFixed(5))]);
  return coords;
}

function computeStopOffsets(resolvedStops, totalDistanceKm, totalDurationMin) {
  const rawSegs = [];
  let rawTotal = 0;
  for (let i = 0; i < resolvedStops.length - 1; i += 1) {
    const d = Math.max(1, haversineKm(resolvedStops[i].lat, resolvedStops[i].lng, resolvedStops[i + 1].lat, resolvedStops[i + 1].lng));
    rawSegs.push(d);
    rawTotal += d;
  }
  let cumKm = 0;
  return resolvedStops.map((stop, idx) => {
    if (idx > 0) {
      cumKm += (rawSegs[idx - 1] / (rawTotal || 1)) * totalDistanceKm;
    }
    const distanceFromStartKm = Number(cumKm.toFixed(2));
    const etaOffsetMin = Math.round((distanceFromStartKm / (totalDistanceKm || 1)) * totalDurationMin);
    return {
      ...stop,
      stopOrder: idx,
      distanceFromStartKm,
      etaOffsetMin,
    };
  });
}

/**
 * Fetch route alternatives (polyline, distance, duration, stop metrics) using OSRM
 * with deterministic curved Haversine fallback when offline.
 */
async function getRouteAlternatives(rawWaypoints) {
  const resolved = [];
  for (const wp of rawWaypoints) {
    resolved.push(await resolvePlace(wp));
  }
  if (resolved.length < 2) {
    throw new Error('At least origin and destination are required');
  }

  let alternatives = [];

  try {
    const coordStr = resolved.map((p) => `${p.lng},${p.lat}`).join(';');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const url = `https://router.project-osrm.org/route/v1/driving/${coordStr}?alternatives=true&overview=full&geometries=geojson`;
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (resp.ok) {
      const data = await resp.json();
      if (Array.isArray(data.routes) && data.routes.length) {
        alternatives = data.routes.slice(0, 3).map((route, idx) => {
          const distanceKm = Number((route.distance / 1000).toFixed(1));
          const durationMin = Math.max(15, Math.round(route.duration / 60));
          const rawCoords = route.geometry?.coordinates || [];
          // Downsample large OSRM polylines to <= 120 points for fast storage & rendering
          const step = Math.max(1, Math.floor(rawCoords.length / 100));
          const polyline = rawCoords
            .filter((_, i) => i % step === 0 || i === rawCoords.length - 1)
            .map(([lng, lat]) => [Number(lat.toFixed(5)), Number(lng.toFixed(5))]);
          return {
            id: `osrm-${idx}`,
            summary: idx === 0 ? 'Fastest expressway route' : `Alternative highway route ${idx}`,
            distanceKm,
            durationMin,
            polyline,
            stops: computeStopOffsets(resolved, distanceKm, durationMin),
            source: 'osrm',
          };
        });
      }
    }
  } catch {
    // Fallback below
  }

  if (!alternatives.length) {
    let straightKm = 0;
    for (let i = 0; i < resolved.length - 1; i += 1) {
      straightKm += haversineKm(resolved[i].lat, resolved[i].lng, resolved[i + 1].lat, resolved[i + 1].lng);
    }
    const baseKm = Math.max(15, Number((straightKm * 1.22).toFixed(1)));
    const baseMin = Math.max(25, Math.round((baseKm / 62) * 60));
    const altKm = Number((baseKm * 1.09).toFixed(1));
    const altMin = Math.round(baseMin * 1.12);

    alternatives = [
      {
        id: 'route-fast',
        summary: `Fastest via ${resolved[0].name}–${resolved[resolved.length - 1].name} Highway`,
        distanceKm: baseKm,
        durationMin: baseMin,
        polyline: buildFallbackPolyline(resolved, 0.08),
        stops: computeStopOffsets(resolved, baseKm, baseMin),
        source: 'estimated',
      },
      {
        id: 'route-scenic',
        summary: 'Alternate state highway (fewer tolls)',
        distanceKm: altKm,
        durationMin: altMin,
        polyline: buildFallbackPolyline(resolved, -0.11),
        stops: computeStopOffsets(resolved, altKm, altMin),
        source: 'estimated',
      },
    ];
  }

  return { resolvedWaypoints: resolved, alternatives };
}

module.exports = {
  KNOWN_PLACES,
  haversineKm,
  geocodeSearch,
  reverseGeocode,
  resolvePlace,
  getRouteAlternatives,
};
