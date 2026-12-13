import { api, esc } from './state.js';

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
        attribution: '&copy; OpenStreetMap',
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
 * Attach autocomplete dropdown to a text input backed by /api/geo/autocomplete.
 */
export function attachAutocomplete(input, onSelect) {
  if (!input || input.dataset.acBound) return;
  input.dataset.acBound = '1';
  const wrap = input.closest('.ac-wrap') || input.parentElement;
  wrap.classList.add('ac-wrap');

  let listEl = null;
  let timer = null;

  const removeList = () => {
    if (listEl) {
      listEl.remove();
      listEl = null;
    }
  };

  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) {
      removeList();
      return;
    }
    timer = setTimeout(async () => {
      try {
        const res = await api(`/geo/autocomplete?q=${encodeURIComponent(q)}&limit=6`);
        const places = res.places || [];
        removeList();
        if (!places.length) return;
        listEl = document.createElement('div');
        listEl.className = 'ac-list';
        listEl.innerHTML = places
          .map(
            (p, idx) =>
              `<button type="button" class="ac-item" data-idx="${idx}"><b>${esc(p.name)}</b><small>${esc(p.address)}</small></button>`
          )
          .join('');
        listEl.addEventListener('click', (e) => {
          const btn = e.target.closest('.ac-item');
          if (!btn) return;
          const chosen = places[Number(btn.dataset.idx)];
          input.value = chosen.name;
          input.dataset.lat = chosen.lat;
          input.dataset.lng = chosen.lng;
          removeList();
          if (onSelect) onSelect(chosen);
        });
        wrap.appendChild(listEl);
      } catch {
        // Ignore autocomplete network errors
      }
    }, 180);
  });

  document.addEventListener('click', (e) => {
    if (!wrap.contains(e.target)) removeList();
  });
}
