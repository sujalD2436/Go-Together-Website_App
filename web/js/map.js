import { api, esc, openModal, closeModal } from './state.js';

const mapInstances = new WeakMap();

/**
 * Render an interactive Leaflet route map with stops, alternatives, and optional live vehicle pin.
 * Falls back cleanly to a proportional SVG route map when Leaflet CDN is unavailable.
 */
export function renderRouteMap(container, { routes = [], selectedIndex = 0, stops = [], livePoint = null } = {}) {
  if (!container) return;

  const existing = mapInstances.get(container);
  if (existing && typeof existing.remove === 'function') {
    existing.remove();
    mapInstances.delete(container);
  }
  container.innerHTML = '';

  const allPoints = [];
  routes.forEach((r) => (r.polyline || []).forEach((pt) => allPoints.push(pt)));
  stops.forEach((s) => {
    if (s.lat != null && s.lng != null) allPoints.push([Number(s.lat), Number(s.lng)]);
  });
  if (livePoint && livePoint.lat != null && livePoint.lng != null) {
    allPoints.push([Number(livePoint.lat), Number(livePoint.lng)]);
  }

  if (!allPoints.length) {
    container.innerHTML = '<div class="loading-card">Enter origin and destination to preview the route on the map.</div>';
    return;
  }

  if (window.L) {
    try {
      const map = window.L.map(container, { zoomControl: true, scrollWheelZoom: false });
      mapInstances.set(container, map);
      window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>',
        maxZoom: 18,
      }).addTo(map);

      routes.forEach((r, idx) => {
        if (!r.polyline || !r.polyline.length) return;
        const isSelected = idx === selectedIndex;
        window.L.polyline(r.polyline, {
          color: isSelected ? '#19745e' : '#94a3b8',
          weight: isSelected ? 5 : 3,
          opacity: isSelected ? 0.92 : 0.65,
          dashArray: isSelected ? null : '6 6',
        }).addTo(map);
      });

      stops.forEach((s, idx) => {
        if (s.lat == null || s.lng == null) return;
        const color = idx === 0 ? '#19745e' : idx === stops.length - 1 ? '#da7e61' : '#efb45f';
        window.L.circleMarker([Number(s.lat), Number(s.lng)], {
          radius: idx === 0 || idx === stops.length - 1 ? 8 : 6,
          color: '#fff',
          weight: 2,
          fillColor: color,
          fillOpacity: 1,
        })
          .bindPopup(`<b>${esc(s.name || s.city_name)}</b>${s.price_from_start ? `<br>₹${s.price_from_start} from start` : ''}`)
          .addTo(map);
      });

      if (livePoint && livePoint.lat != null && livePoint.lng != null) {
        window.L.circleMarker([Number(livePoint.lat), Number(livePoint.lng)], {
          radius: 10,
          color: '#172c27',
          weight: 3,
          fillColor: '#efb45f',
          fillOpacity: 1,
        })
          .bindPopup('<b>Live Driver Location</b>')
          .addTo(map);
      }

      map.fitBounds(allPoints, { padding: [26, 26] });
      setTimeout(() => map.invalidateSize(), 120);
      return;
    } catch {
      // Fallback to SVG map below
    }
  }

  // Deterministic SVG fallback map
  const lats = allPoints.map((p) => p[0]);
  const lngs = allPoints.map((p) => p[1]);
  const minLat = Math.min(...lats) - 0.12;
  const maxLat = Math.max(...lats) + 0.12;
  const minLng = Math.min(...lngs) - 0.12;
  const maxLng = Math.max(...lngs) + 0.12;
  const proj = ([lat, lng]) => {
    const x = 30 + ((lng - minLng) / (maxLng - minLng || 1)) * 540;
    const y = 230 - ((lat - minLat) / (maxLat - minLat || 1)) * 190;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  };

  const paths = routes
    .map((r, idx) => {
      const pts = (r.polyline || []).map(proj).join(' ');
      if (!pts) return '';
      const active = idx === selectedIndex;
      return `<polyline points="${pts}" fill="none" stroke="${active ? '#19745e' : '#94a3b8'}" stroke-width="${active ? 4.5 : 2.5}" ${active ? '' : 'stroke-dasharray="6 5"'} stroke-linecap="round" stroke-linejoin="round" />`;
    })
    .join('');

  const pins = stops
    .map((s, idx) => {
      if (s.lat == null || s.lng == null) return '';
      const [x, y] = proj([Number(s.lat), Number(s.lng)]).split(',');
      const fill = idx === 0 ? '#19745e' : idx === stops.length - 1 ? '#da7e61' : '#efb45f';
      return `<g><circle cx="${x}" cy="${y}" r="7" fill="${fill}" stroke="#fff" stroke-width="2"/><text x="${Number(x) + 10}" y="${Number(y) + 4}" font-size="11" font-weight="700" fill="#172c27">${esc(s.name || s.city_name)}</text></g>`;
    })
    .join('');

  let liveMarker = '';
  if (livePoint && livePoint.lat != null && livePoint.lng != null) {
    const [lx, ly] = proj([Number(livePoint.lat), Number(livePoint.lng)]).split(',');
    liveMarker = `<circle cx="${lx}" cy="${ly}" r="9" fill="#efb45f" stroke="#172c27" stroke-width="3"/>`;
  }

  container.innerHTML = `<svg class="svg-map" viewBox="0 0 600 260" preserveAspectRatio="xMidYMid meet">${paths}${pins}${liveMarker}</svg>`;
}

/**
 * Attach an accessible place dropdown backed by /api/geo/autocomplete.
 */
export function attachAutocomplete(input, onSelect) {
  if (!input || input.dataset.acBound) return;
  input.dataset.acBound = '1';
  const wrap = input.closest('.ac-wrap') || input.parentElement;
  wrap.classList.add('ac-wrap');
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false');

  let listEl = null;
  let timer = null;
  let activeIndex = -1;
  let requestVersion = 0;
  let controller = null;

  const removeList = () => {
    if (listEl) {
      listEl.remove();
      listEl = null;
    }
    activeIndex = -1;
    input.setAttribute('aria-expanded', 'false');
  };

  const acceptPlace = (place) => {
    input.value = place.name;
    input.dataset.lat = place.lat;
    input.dataset.lng = place.lng;
    removeList();
    if (onSelect) onSelect(place);
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };

  const renderList = (places, message = '') => {
    removeList();
    listEl = document.createElement('div');
    listEl.className = 'ac-list';
    listEl.setAttribute('role', 'listbox');
    listEl.id = `place-options-${Math.random().toString(36).slice(2, 9)}`;
    input.setAttribute('aria-controls', listEl.id);
    const items = places.map((place, idx) =>
      `<button type="button" class="ac-item" role="option" aria-selected="false" data-idx="${idx}"><b>${esc(place.name)}</b><small>${esc(place.address)}</small></button>`
    ).join('');
    listEl.innerHTML = `${message ? `<p class="ac-message">${esc(message)}</p>` : ''}${items}<button type="button" class="ac-map-action">⌖ Choose on map</button>`;
    listEl.addEventListener('click', (event) => {
      const mapButton = event.target.closest('.ac-map-action');
      if (mapButton) {
        removeList();
        openLocationPicker(input, acceptPlace);
        return;
      }
      const option = event.target.closest('.ac-item');
      if (!option) return;
      const chosen = places[Number(option.dataset.idx)];
      if (chosen) acceptPlace(chosen);
    });
    wrap.appendChild(listEl);
    input.setAttribute('aria-expanded', 'true');
  };

  input.addEventListener('focus', () => {
    if (input.value.trim().length < 2) renderList([], 'Type a place or choose a point on the map.');
  });

  input.addEventListener('input', () => {
    delete input.dataset.lat;
    delete input.dataset.lng;
    clearTimeout(timer);
    if (controller) controller.abort();
    const version = ++requestVersion;
    const q = input.value.trim();
    if (q.length < 2) {
      renderList([], q ? 'Enter at least two characters for suggestions.' : 'Type a place or choose a point on the map.');
      return;
    }
    renderList([], 'Searching places…');
    timer = setTimeout(async () => {
      controller = new AbortController();
      try {
        const res = await api(`/geo/autocomplete?q=${encodeURIComponent(q)}&limit=6`, { signal: controller.signal });
        if (version !== requestVersion || q !== input.value.trim()) return;
        const places = res.places || [];
        renderList(places, places.length ? '' : 'No matches found. Try the map picker.');
      } catch (error) {
        if (error.name === 'AbortError' || version !== requestVersion) return;
        renderList([], 'Suggestions are unavailable right now. You can still choose on the map.');
      }
    }, 450);
  });

  input.addEventListener('keydown', (event) => {
    if (!listEl) return;
    const options = [...listEl.querySelectorAll('.ac-item')];
    if (event.key === 'ArrowDown' && options.length) {
      event.preventDefault();
      activeIndex = (activeIndex + 1) % options.length;
      options.forEach((option, idx) => option.setAttribute('aria-selected', String(idx === activeIndex)));
      options[activeIndex].focus();
    } else if (event.key === 'Escape') {
      removeList();
    }
  });

  wrap.addEventListener('keydown', (event) => {
    if (!listEl || !event.target.matches('.ac-item')) return;
    const options = [...listEl.querySelectorAll('.ac-item')];
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      activeIndex = (activeIndex + direction + options.length) % options.length;
      options.forEach((option, idx) => option.setAttribute('aria-selected', String(idx === activeIndex)));
      options[activeIndex].focus();
    } else if (event.key === 'Escape') {
      removeList();
      input.focus();
    }
  });

  document.addEventListener('click', (e) => {
    if (!wrap.contains(e.target)) removeList();
  });
}

function openLocationPicker(input, onSelect) {
  const title = input.name === 'origin' ? 'Choose your starting point' : 'Choose your destination';
  const body = openModal(title, `<p class="muted">Click the map to drop a pin, or use your current location.</p><div id="locationPickerMap" class="map-picker-map" role="application" aria-label="Pick a location on the map"></div><p id="locationPickerStatus" class="map-picker-status" aria-live="polite">Click anywhere on the map to choose a location.</p><div class="map-picker-actions"><button type="button" class="button button-outline" id="locateMe">📍 Use my current location</button><button type="button" class="button button-primary" id="useMapLocation" disabled>Use this location</button></div>`);
  const mapEl = body.querySelector('#locationPickerMap');
  const status = body.querySelector('#locationPickerStatus');
  const useButton = body.querySelector('#useMapLocation');
  if (!window.L) {
    status.textContent = 'The map library did not load. Check your internet connection.';
    return;
  }

  const hasPoint = Boolean(input.dataset.lat && input.dataset.lng);
  const start = hasPoint ? [Number(input.dataset.lat), Number(input.dataset.lng)] : [20.5937, 78.9629];
  const map = window.L.map(mapEl, { scrollWheelZoom: false }).setView(start, hasPoint ? 13 : 5);
  window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  }).addTo(map);
  setTimeout(() => map.invalidateSize(), 120);

  let marker = null;
  let selectedPlace = null;
  let version = 0;

  const pick = async (latlng) => {
    const current = ++version;
    selectedPlace = null;
    useButton.disabled = true;
    status.textContent = 'Finding the nearest address…';
    if (marker) marker.remove();
    marker = window.L.circleMarker(latlng, { radius: 9, color: '#fff', weight: 3, fillColor: '#19745e', fillOpacity: 1 }).addTo(map);
    try {
      const result = await api(`/geo/reverse?lat=${latlng.lat}&lng=${latlng.lng}`);
      if (current !== version) return;
      selectedPlace = { ...result.place, lat: latlng.lat, lng: latlng.lng };
      status.textContent = `${selectedPlace.name} · ${selectedPlace.address}`;
      useButton.disabled = false;
    } catch (error) {
      if (current === version) status.textContent = error.message;
    }
  };
  map.on('click', ({ latlng }) => pick(latlng));

  const locate = () => {
    if (!navigator.geolocation) { status.textContent = 'This browser cannot share location.'; return; }
    status.textContent = 'Getting your location…';
    const before = version;
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (!mapEl.isConnected || before !== version) return;
      const point = { lat: coords.latitude, lng: coords.longitude };
      map.setView(point, coords.accuracy < 200 ? 16 : 13);
      pick(point);
    }, (error) => {
      if (before === version) status.textContent = `Could not get location (${error.code}: ${error.message}). Click the map instead.`;
    }, { enableHighAccuracy: false, timeout: 20000, maximumAge: 60000 });
  };
  body.querySelector('#locateMe').addEventListener('click', locate);
  if (input.name === 'origin' && !hasPoint) locate();

  useButton.addEventListener('click', () => {
    if (!selectedPlace) return;
    onSelect(selectedPlace);
    map.remove();
    closeModal();
  });
}