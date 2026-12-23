import { API_BASE } from './js/state.js';
/** @param {string} id @returns {any} */
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const money = value => `₹${Number(value || 0).toLocaleString('en-IN')}`;
const readUser = () => { try { return JSON.parse(localStorage.getItem('gt_user') || 'null'); } catch { return null; } };
let token = localStorage.getItem('gt_token') || '';
let user = readUser();
let authMode = 'login';
let currentRide = null;
let tripItems = [];
let offeredTripItems = [];
let tripReviewData = { pending: [], given: [] };
let tripView = 'booked';
let tripViewUserKey = '';
let tripFilter = 'all';
let toastTimer;
let driverVerified = false;
let trackRefreshTimer = null;
let oauthConfig = { googleClientId: '', appleClientId: '', sandboxEnabled: false };
let oauthConfigLoaded = false;
const mediaCategories = ['front', 'rear', 'side', 'interior', 'condition', 'extra'];

function initMediaFields() {
  const labels = {front:'Front', rear:'Rear', side:'Side', interior:'Interior or seat', condition:'Condition', extra:'Additional view (optional)'};
  $('mediaFields').innerHTML = mediaCategories.map(category => `<div class="media-row">
    <label class="form-field">${labels[category]} link<input type="url" name="mediaUrl_${category}" placeholder="https://…" ${category === 'extra' ? '' : 'required'}></label>
    <label class="form-field">Format<select name="mediaKind_${category}"><option value="photo">Photo</option><option value="video">Video</option></select></label>
  </div>`).join('');
}

async function loadPlans() {
  $('plansContent').innerHTML = '<div class="loading-card">Loading membership options…</div>';
  try {
    const data = await api(user ? '/subscriptions/my' : '/subscriptions/plans');
    const pending = (data.requests || []).some(request => request.status === 'pending');
    const summary = user
      ? `<p class="muted">${Number(data.remaining)} free rides remaining of ${Number(data.freeLimit)}. ${data.activeUntil ? 'Membership active until ' + esc(fmtDate(data.activeUntil, {time:false})) + '.' : 'No active membership.'}</p>`
      : `<p class="muted">The first ${Number(data.freeLimit)} rides are free. Sign in to view your allowance.</p>`;
    $('plansContent').innerHTML = `<section class="panel-card">${summary}<p class="muted">Membership covers ride access. Ride fares are still paid directly to the driver.</p></section>
      <div class="plan-grid">${(data.plans || []).map(plan => `<article class="panel-card"><h2>${Number(plan.months)} month${Number(plan.months) === 1 ? '' : 's'}</h2>
      <p>${plan.price == null ? 'Price available on request' : money(plan.price)}</p>
      <button class="button button-primary" data-plan-request="${Number(plan.months)}" ${pending ? 'disabled' : ''}>${pending ? 'Request under review' : 'Request membership'}</button></article>`).join('')}</div>
      ${(data.requests || []).length ? '<section class="panel-card"><h2>Request history</h2>' + data.requests.map(r => `<p>${Number(r.months)} months · ${esc(r.status)}</p>`).join('') + '</section>' : ''}`;
  } catch (error) {
    $('plansContent').innerHTML = `<div class="empty-state"><p>${esc(error.message)}</p><button class="button button-outline" id="retryPlans">Try again</button></div>`;
  }
}

async function requestPlan(months) {
  if (!user) { showScreen('auth'); notify('Sign in to request membership.'); return; }
  try {
    await api('/subscriptions/requests', {method:'POST', body:JSON.stringify({months})});
    notify('Membership request sent for review.', 'success');
    await loadPlans();
  } catch (error) { notify(error.message, 'error'); }
}

async function loadPlanQueue() {
  $('planQueue').textContent = 'Loading requests…';
  try {
    const data = await api('/subscriptions/requests');
    $('planQueue').innerHTML = (data.requests || []).map(r => `<article class="admin-queue-row"><div><b>${esc(r.name)}</b><small>${Number(r.months)} months · ${r.quoted_price == null ? 'No price set' : money(r.quoted_price)}</small></div>
      <div class="admin-driver-actions"><button class="button button-primary button-small" data-plan-decision="approved" data-id="${Number(r.id)}">Grant complimentary access</button>
      <button class="button button-outline button-small" data-plan-decision="declined" data-id="${Number(r.id)}">Decline</button></div></article>`).join('') || '<p class="muted">No pending membership requests.</p>';
  } catch (error) { $('planQueue').textContent = error.message; }
}

async function decidePlan(id, decision) {
  try {
    await api('/subscriptions/requests/' + Number(id) + '/decision', {method:'POST', body:JSON.stringify({decision})});
    notify('Membership request updated.', 'success');
    await loadPlanQueue();
  } catch (error) { notify(error.message, 'error'); }
}

function fmtDate(value, options = {}) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value || 'Time to be confirmed') : date.toLocaleString('en-IN', {
    weekday: options.weekday || 'short', day: 'numeric', month: 'short',
    ...(options.time === false ? {} : {hour:'numeric', minute:'2-digit'})
  });
}

async function api(path, options = {}) {
  const headers = {'Content-Type':'application/json', ...(options.headers || {})};
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {...options, headers});
  } catch {
    const error = new Error('Could not connect to GoTogether. Please check your connection and try again.');
    error.networkError = true;
    throw error;
  }
  const data = await response.json().catch(() => ({error:'The server returned an unreadable response.'}));
  if (!response.ok) {
    const error = new Error(data.error || 'That request could not be completed.');
    error.status = response.status;
    throw error;
  }
  return data;
}

function notify(message, kind = 'info') {
  const toast = $('toast');
  toast.textContent = message;
  toast.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3600);
}

function setAccount() {
  $('headerAuth').textContent = user ? (user.name || 'My profile') : 'Log in';
  $('headerAuth').classList.toggle('button-primary', !!user);
  $('headerAuth').classList.toggle('button-dark', !user);
  $('accountName').textContent = user ? user.name : '';
  $('adminNav').classList.toggle('hidden', user?.role !== 'admin');
}

function setNavState(screen) {
  const navScreen = ({details:'search', confirmation:'trips', offer:'profile'})[screen] || screen;
  document.querySelectorAll('[data-screen]').forEach(button => {
    const selected = button.getAttribute('data-screen') === navScreen;
    button.classList.toggle('active', selected);
    if (button.matches('[role="tab"]')) button.setAttribute('aria-selected', String(selected));
  });
}

function showScreen(screen) {
  if (!$( `screen-${screen}` )) screen = 'home';
  if (screen !== 'trips' && locationWatch) stopLocationSharing();
  if (screen !== 'track' && trackRefreshTimer) { clearTimeout(trackRefreshTimer); trackRefreshTimer = null; }
  document.querySelectorAll('.screen').forEach(section => section.classList.toggle('active', section.id === `screen-${screen}`));
  setNavState(screen);
  window.scrollTo({top:0, behavior:'smooth'});
  if (screen === 'profile') { renderProfile(); loadProfileEditor(); }
  if (screen === 'plans') loadPlans();
  if (screen === 'trips') loadTrips();
  if (screen === 'offer') loadDriverProfile();
  if (screen === 'track') loadTrackFromLocation();
  if (screen === 'admin' && user?.role === 'admin') { loadAdmin(); loadPlanQueue(); }
  if (screen === 'admin' && user?.role !== 'admin') {
    showScreen('auth');
    notify('Please log in with an administrator account to open this area.');
  }
}

function syncSearchForms(source) {
  const target = source.id === 'searchForm' ? $('quickSearchForm') : $('searchForm');
  const data = new FormData(source);
  ['origin','destination','date','seats','vehicleCategory'].forEach(key => {
    if (target.elements[key]) {
      target.elements[key].value = data.get(key) || (key === 'seats' ? '1' : '');
      if (source.elements[key]?.dataset.lat && source.elements[key]?.dataset.lng) {
        target.elements[key].dataset.lat = source.elements[key].dataset.lat;
        target.elements[key].dataset.lng = source.elements[key].dataset.lng;
      } else {
        delete target.elements[key].dataset.lat;
        delete target.elements[key].dataset.lng;
      }
    }
  });
}

function formQuery(form) {
  const data = new FormData(form);
  const query = new URLSearchParams();
  ['origin','destination','date','seats','vehicleCategory'].forEach(key => { if (data.get(key)) query.set(key, String(data.get(key))); });
  const coordinateParams = { origin: ['originLat', 'originLng'], destination: ['destLat', 'destLng'] };
  Object.entries(coordinateParams).forEach(([fieldName, [latParam, lngParam]]) => {
    const field = form.elements[fieldName];
    if (field?.dataset.lat && field?.dataset.lng) {
      query.set(latParam, field.dataset.lat);
      query.set(lngParam, field.dataset.lng);
    }
  });
  return {data, query};
}

async function searchRides(event) {
  if (event) event.preventDefault();
  const form = event?.currentTarget || $('searchForm');
  if (form.id === 'searchForm') syncSearchForms(form); else syncSearchForms(form);
  const {data, query} = formQuery(form);
  showScreen('search');
  $('resultsSummary').textContent = `${data.get('origin')} to ${data.get('destination')}${data.get('date') ? ` · ${fmtDate(`${data.get('date')}T12:00:00`, {time:false})}` : ''}`;
  $('resultCount').textContent = 'Finding shared rides…';
  $('results').innerHTML = '<div class="loading-card">Looking for a good match…</div>';
  try {
    const result = await api(`/rides/search?${query.toString()}`);
    const rides = Array.isArray(result.rides) ? result.rides : [];
    $('resultCount').textContent = `${rides.length} ${rides.length === 1 ? 'ride' : 'rides'} found`;
    $('results').innerHTML = rides.length ? rides.map(renderRideCard).join('') : `<div class="empty-state"><span class="empty-icon">⌕</span><h3>No rides for this route yet</h3><p>Try a nearby date or another starting point.</p><button class="button button-outline" data-screen="home">Change route</button></div>`;
  } catch (error) {
    $('resultCount').textContent = 'Could not load rides';
    $('results').innerHTML = `<div class="empty-state"><span class="empty-icon">!</span><h3>We couldn’t find rides right now</h3><p>${esc(error.message)}</p><button class="button button-outline" id="retrySearch">Try again</button></div>`;
  }
}

function renderRideCard(ride) {
  const date = new Date(ride.departure_at);
  const time = Number.isNaN(date.getTime()) ? 'Time TBC' : date.toLocaleTimeString('en-IN', {hour:'numeric',minute:'2-digit'});
  return `<article class="ride-card">
    <div class="ride-card-top"><span class="ride-time">${esc(fmtDate(ride.departure_at, {time:false}))}</span><span class="seats-badge">${Number(ride.seats_available)} ${Number(ride.seats_available) === 1 ? 'seat' : 'seats'} left</span></div>
    <div class="ride-route"><div class="route-point"><strong>${esc(time)}</strong><span>${esc(ride.origin)}</span></div><div class="route-path"><i></i><span></span><i></i></div><div class="route-point route-end"><strong>${esc(ride.destination)}</strong><span>Shared arrival</span></div></div>
    <div class="ride-card-bottom"><div class="driver-mini"><span class="avatar avatar-small">${esc((ride.driver_name || 'G').trim().charAt(0).toUpperCase())}</span><span>Ride with <b>${esc(ride.driver_name || 'GoTogether driver')}</b></span></div><div class="ride-price"><strong>${money(ride.price_per_seat)}</strong><small>per seat</small></div></div>
    <button class="button button-outline card-action" data-action="details" data-ride-id="${Number(ride.id)}">View ride details <span>→</span></button>
  </article>`;
}

async function openRide(id) {
  showScreen('details');
  $('rideDetail').innerHTML = '<div class="loading-card">Loading ride details…</div>';
  try {
    const data = await api(`/rides/${Number(id)}`);
    currentRide = data.ride;
    if (!currentRide) throw new Error('Ride details were not included in the response.');
    renderRideDetails(currentRide);
  } catch (error) {
    currentRide = null;
    $('rideDetail').innerHTML = `<div class="empty-state"><span class="empty-icon">!</span><h3>This ride isn’t available</h3><p>${esc(error.message)}</p><button class="button button-outline" data-screen="search">Back to rides</button></div>`;
  }
}

function renderRideDetails(ride) {
  const available = Math.max(0, Number(ride.seats_available) || 0);
  const options = Array.from({length:Math.min(available, 8)}, (_, index) => `<option value="${index + 1}">${index + 1} ${index === 0 ? 'seat' : 'seats'}</option>`).join('');
  const verified = ride.gov_id_status === 'verified' || (
    ride.driver_verification_status === 'verified' && (ride.email_verified || ride.phone_verified)
  );
  const verificationLabel = verified ? '✓ Verified driver' : 'Driver verification pending';
  const verificationClass = verified ? 'verified-label' : 'muted';
  $('rideDetail').innerHTML = `<div class="detail-layout">
    <div class="detail-main"><div class="detail-photo"><span class="photo-sun"></span><span class="photo-road"></span><span class="photo-label">A shared journey</span><span class="photo-car"><i></i><i></i></span></div>
      <div class="detail-route"><p class="eyebrow">THE ROUTE</p><h1 id="detailTitle">${esc(ride.origin)} <span>→</span><br>${esc(ride.destination)}</h1><div class="detail-date"><span>▣</span> ${esc(fmtDate(ride.departure_at))}</div></div>
      <div class="detail-section"><div class="driver-profile"><span class="avatar avatar-large">${esc((ride.driver_name || 'G').trim().charAt(0).toUpperCase())}</span><div><small>YOUR DRIVER</small><h2>${esc(ride.driver_name || 'GoTogether driver')}</h2><span class="${verificationClass}">${verificationLabel}</span></div></div></div>
      <div class="detail-section"><p class="eyebrow">THE DETAILS</p><div class="detail-facts"><div><span>⌑</span><b>${available} seats available</b></div><div><span>↗</span><b>Meet at an agreed pickup point</b></div><div><span>♡</span><b>A little company for the road</b></div></div><p class="ride-notes">${esc(ride.notes || 'No extra notes from the driver. Send a booking request to join this shared journey.')}</p><button class="button button-outline button-small" data-action="report" data-ride-id="${Number(ride.id)}" data-user-id="${Number(ride.driver_id)}">Report this ride or driver</button></div>
    </div>
    <aside class="booking-card"><p class="eyebrow">MAKE IT YOUR PLAN</p><div class="booking-price"><strong>${money(ride.price_per_seat)}</strong><span>per seat</span></div><div class="booking-available">${available} ${available === 1 ? 'seat' : 'seats'} still available</div><form id="bookForm" class="stack-form"><label class="form-field">Seats<select name="seats" ${available < 1 ? 'disabled' : ''}>${options || '<option value="0">No seats available</option>'}</select></label><label class="form-field">Who is travelling?<select name="bookingFor"><option value="self">Myself</option><option value="other">Someone else</option></select></label><div class="stack-form" id="recipientFields" hidden><label class="form-field">Traveller name<input name="recipientName" maxlength="120" disabled></label><label class="form-field">Traveller email or phone<input name="recipientContact" maxlength="190" disabled></label><p class="muted">With their permission, enter contact details for the driver. You can view and share the trip link from Trips.</p></div><label class="form-field">Offer per seat (optional)<input name="offeredPrice" type="number" min="${Math.max(30, Math.ceil(Number(ride.price_per_seat) * 0.8))}" max="${Math.floor(Number(ride.price_per_seat) * 1.2)}" step="0.01" placeholder="Listed price"></label><label class="form-field">Optional driver tip (₹)<input name="tipAmount" type="number" min="0" max="500" step="0.01" placeholder="0"></label><p class="muted">Offers and tips require driver approval. Pay the driver in cash.</p><div class="booking-total"><span>Total for your seats</span><strong id="bookingTotal">${money(ride.price_per_seat)}</strong></div><button class="button button-primary button-wide" type="submit" ${available < 1 ? 'disabled' : ''}>${available ? 'Book this ride' : 'Fully booked'} <span>→</span></button></form><p class="payment-note">Payment is arranged directly with your driver. GoTogether doesn’t process payments.</p></aside>
  </div>`;
  const form = $('bookForm');
  form.elements.bookingFor.addEventListener('change', () => {
    const other = form.elements.bookingFor.value === 'other';
    $('recipientFields').hidden = !other;
    ['recipientName', 'recipientContact'].forEach(name => {
      form.elements[name].disabled = !other;
      form.elements[name].required = other;
    });
  });
  const updateTotal = () => {
    const unit = Number(form.elements.offeredPrice.value || ride.price_per_seat);
    const subtotal = unit * Number(form.elements.seats.value);
    const tip = Number(form.elements.tipAmount.value || 0);
    form.elements.tipAmount.max = String(Math.min(500, subtotal * 0.5));
    $('bookingTotal').textContent = money(subtotal + tip);
  };
  form.addEventListener('input', updateTotal);
  updateTotal();
  form.addEventListener('submit', bookCurrentRide);
}

function trackingUrl(shareToken) {
  const serverOrigin = API_BASE.replace(/\/api\/?$/, '');
  return `${serverOrigin}/track/${encodeURIComponent(shareToken)}`;
}

function showModal(title, content) {
  $('modalRoot').innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="modal-card" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="modal-head"><h3>${esc(title)}</h3><button class="close-btn" type="button" data-action="close-modal" aria-label="Close">×</button></div>${content}</section></div>`;
}

function closeModal() { $('modalRoot').innerHTML = ''; }

function openReviewForm(bookingId, isDriver) {
  if (!user) { showScreen('auth'); return; }
  const ratings = ['5 — Outstanding', '4 — Very Good', '3 — Good', '2 — Disappointing', '1 — Very Disappointing'];
  showModal('How was your trip?', `<p class="muted">Your review stays hidden until your trip partner reviews you too, or 14 days have passed.</p><form id="reviewForm" class="stack-form" data-booking-id="${Number(bookingId)}" data-driver="${Boolean(isDriver)}"><label class="form-field">Overall rating<select name="rating" required>${ratings.map((label, i) => `<option value="${5-i}">${label}</option>`).join('')}</select></label>${isDriver ? '' : '<label class="form-field">Driving skill<select name="drivingSkill" required><option value="5">5 — Excellent</option><option value="4">4 — Very good</option><option value="3">3 — Good</option><option value="2">2 — Needs improvement</option><option value="1">1 — Unsafe</option></select></label>'}<label class="form-field">Written review<textarea name="comment" maxlength="1000" rows="4" required placeholder="Share a helpful detail about your journey"></textarea></label><button class="button button-primary button-wide" type="submit">Submit blind review</button></form>`);
}

function openReportForm(rideId, reportedUserId) {
  if (!user) { showScreen('auth'); notify('Log in to send a safety report.'); return; }
  showModal('Report a safety concern', `<p class="muted">Reports go to the GoTogether Trust &amp; Safety team. Include only details that help us investigate.</p><form id="reportForm" class="stack-form" data-ride-id="${Number(rideId) || ''}" data-user-id="${Number(reportedUserId) || ''}"><label class="form-field">Reason<select name="category" required><option value="safety">Safety concern</option><option value="no_show">No-show</option><option value="pricing_abuse">Pricing abuse</option><option value="harassment">Harassment</option><option value="fake_profile">Fake profile</option><option value="spam">Spam</option><option value="repeated_cancellation">Repeated booking cancellations</option><option value="malicious_content">Malicious content</option><option value="other">Other</option></select></label><label class="form-field">What happened?<textarea name="description" maxlength="2000" rows="5" required placeholder="Describe the concern"></textarea></label><button class="button button-primary button-wide" type="submit">Send report</button></form>`);
}

async function loadTrackFromLocation() {
  const match = window.location.hash.match(/^#track\/([^/?#]+)/);
  if (!match) {
    $('trackContent').innerHTML = '<div class="empty-state"><h2>Tracking link unavailable</h2><p>Open the complete trip sharing link to see its status.</p></div>';
    return;
  }
  await loadPublicTrack(decodeURIComponent(match[1]));
}

async function loadPublicTrack(shareToken) {
  $('trackContent').innerHTML = '<div class="loading-card">Checking the shared trip…</div>';
  try {
    const response = await fetch(`${API_BASE}/safety/track/${encodeURIComponent(shareToken)}`, { headers: { 'Cache-Control': 'no-cache' } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'This tracking link is unavailable.');
    const trip = data.trip;
    const hasLocation = trip.current_lat != null && trip.current_lng != null;
    const observed = new Date(trip.location_observed_at || trip.last_location_at).getTime();
    const locationFresh = Number.isFinite(observed) && Date.now() - observed < 90000;
    const statusText = trip.status === 'in_progress' ? 'Journey in progress' : trip.status === 'completed' ? 'Journey completed' : 'Journey is scheduled';
    $('trackContent').innerHTML = `<div class="track-card panel-card"><p class="eyebrow">LIVE TRIP SHARING</p><h1>${esc(statusText)}</h1><p class="track-route">${esc(trip.origin)} <span>→</span> ${esc(trip.destination)}</p><div class="track-driver"><span class="avatar avatar-large">${esc((trip.driver_name || 'G').trim().charAt(0).toUpperCase())}</span><div><b>${esc(trip.driver_name || 'GoTogether driver')}</b><small>${esc([trip.vehicle_make, trip.vehicle_model, trip.vehicle_plate].filter(Boolean).join(' · ') || 'Vehicle details unavailable')}</small></div></div>${hasLocation ? `<div id="trackMap" class="map-box map-box-tall" aria-label="Driver's latest shared location"></div><p class="muted">${locationFresh ? 'Current location' : 'Last known location'} · ${esc(fmtDate(trip.location_observed_at || trip.last_location_at))}${trip.current_accuracy_m != null ? ` · accuracy ±${Math.round(trip.current_accuracy_m)} m` : ''}</p>` : '<div class="track-location-empty">The driver has not shared a live location yet.</div>'}<p class="track-safety">This read-only page shows trip details and the driver’s latest shared location.</p></div>`;
    if (hasLocation && window.L) {
      const point = [Number(trip.current_lat), Number(trip.current_lng)];
      const map = window.L.map('trackMap').setView(point, 12);
      window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
      window.L.marker(point).addTo(map).bindPopup('Latest shared location').openPopup();
    }
    if (trip.status === 'in_progress') trackRefreshTimer = setTimeout(() => loadPublicTrack(shareToken), 20000);
  } catch (error) {
    $('trackContent').innerHTML = `<div class="empty-state"><h2>Tracking link unavailable</h2><p>${esc(error.message)}</p></div>`;
  }
}

let locationWatch = null;

function stopLocationSharing() {
  if (!locationWatch) return;
  navigator.geolocation.clearWatch(locationWatch.id);
  window.clearInterval(locationWatch.timer);
  locationWatch = null;
  document.querySelectorAll('[data-action="share-location"]').forEach(button => {
    button.textContent = 'Share my location';
  });
  notify('Location sharing stopped.');
}

function shareCurrentLocation(rideId) {
  if (locationWatch?.rideId === Number(rideId)) { stopLocationSharing(); return; }
  if (!navigator.geolocation) { notify('Location sharing is unavailable in this browser.', 'error'); return; }
  if (locationWatch) stopLocationSharing();
  const session = { rideId: Number(rideId), id: 0, timer: 0, position: null, busy: false, lastSent: 0, lastError: 0 };
  locationWatch = session;
  async function publish() {
    if (locationWatch !== session || !session.position || session.busy || Date.now() - session.lastSent < 12000) return;
    const position = session.position;
    if (Date.now() - position.timestamp > 60000) return;
    session.busy = true;
    try {
      await api('/safety/track/' + session.rideId + '/location', {method:'POST', body:JSON.stringify({
        lat: position.coords.latitude, lng: position.coords.longitude,
        accuracy: position.coords.accuracy, observedAt: new Date(position.timestamp).toISOString(),
      })});
      session.lastSent = Date.now();
      document.querySelectorAll('[data-action="share-location"]').forEach(button => {
        if (Number(button.getAttribute('data-ride-id')) === session.rideId) button.textContent = 'Stop sharing location';
      });
    } catch (error) {
      if (Date.now() - session.lastError > 30000) { notify(error.message || 'Location could not be shared. Retrying.', 'error'); session.lastError = Date.now(); }
    } finally { session.busy = false; }
  }
  notify('Allow location access to share your position for this trip.');
  session.id = navigator.geolocation.watchPosition(position => {
    session.position = position;
    publish();
  }, error => {
    if (error.code === 1) { stopLocationSharing(); notify('Location permission was denied.', 'error'); }
    else if (Date.now() - session.lastError > 30000) { notify('Waiting for a current location.', 'error'); session.lastError = Date.now(); }
  }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  session.timer = window.setInterval(publish, 15000);
}

window.addEventListener('pagehide', () => {
  if (locationWatch) {
    navigator.geolocation.clearWatch(locationWatch.id);
    window.clearInterval(locationWatch.timer);
    locationWatch = null;
  }
});

async function bookCurrentRide(event) {
  event.preventDefault();
  if (!user) { showScreen('auth'); notify('Log in with a passenger account to book this ride.'); return; }
  if (user.role !== 'passenger') { notify('Bookings are available to passenger accounts.'); return; }
  if (!currentRide) return;
  const form = new FormData(event.currentTarget);
  const seats = Number(form.get('seats'));
  const bookingFor = String(form.get('bookingFor') || 'self');
  const submit = event.currentTarget.querySelector('[type="submit"]');
  submit.disabled = true;
  submit.innerHTML = 'Confirming…';
  try {
    const result = await api('/bookings', {method:'POST', body:JSON.stringify({
      rideId: Number(currentRide.id), seats, paymentMethod: 'cash', bookingFor,
      offeredPricePerSeat: form.get('offeredPrice'), tipAmount: form.get('tipAmount'),
      recipientName: form.get('recipientName'), recipientContact: form.get('recipientContact'),
    })});
    showConfirmation(result, currentRide, seats);
  } catch (error) {
    notify(error.message, 'error');
    submit.disabled = false;
    submit.innerHTML = 'Book this ride <span>→</span>';
    if (error.status === 402) showScreen('plans');
  }
}

function showConfirmation(result, ride, seats) {
  const total = result.totalPrice ?? Number(ride.price_per_seat) * seats;
  $('confirmationContent').innerHTML = `<div class="confirmation-card"><div class="confirmation-check">✓</div><p class="eyebrow">${result.status === 'pending_approval' ? 'REQUEST SENT' : 'ALL SET'}, ${esc((user?.name || 'TRAVELLER').split(' ')[0].toUpperCase())}</p><h1 id="confirmationTitle">${result.status === 'pending_approval' ? 'Request sent.' : 'You’re going<br><em>together.</em>'}</h1><p class="confirmation-copy">${result.status === 'pending_approval' ? 'Your request is awaiting the driver’s response.' : 'Your seat is reserved. The journey feels closer already.'}</p><div class="confirmation-ticket"><div class="ticket-route"><div><small>FROM</small><b>${esc(ride.origin)}</b></div><span>→</span><div><small>TO</small><b>${esc(ride.destination)}</b></div></div><div class="ticket-divider"></div><div class="ticket-meta"><span>${esc(fmtDate(ride.departure_at))}</span><span>${seats} ${seats === 1 ? 'seat' : 'seats'} · ${money(total)}</span></div><div class="ticket-id">BOOKING #${Number(result.bookingId)}</div></div><p class="payment-note">Remember: payment is arranged directly with your driver.</p><div class="confirmation-actions"><button class="button button-primary" data-screen="trips">See my trips <span>→</span></button><button class="button button-outline" data-screen="home">Back to home</button></div></div>`;
  showScreen('confirmation');
}

async function respondToBookingRequest(id, action) {
  if (!['accept', 'decline'].includes(action)) return;
  try {
    await api(`/bookings/${Number(id)}/respond`, {method: 'POST', body: JSON.stringify({action})});
    notify(action === 'accept' ? 'Booking request accepted.' : 'Booking request declined.', 'success');
    await loadTrips();
  } catch (error) {
    notify(error.message, 'error');
  }
}

function emptyTripState() {
  if (!user) return `<div class="empty-state"><span class="empty-icon">⌑</span><h3>Sign in to see your trips</h3><p>Your confirmed bookings will be waiting here.</p><button class="button button-primary" data-screen="auth">Log in to continue</button></div>`;
  return `<div class="empty-state"><span class="empty-icon">⌑</span><h3>Your next trip starts here</h3><p>Find a ride and turn your plans into a shared journey.</p><button class="button button-primary" data-screen="home">Find a ride <span>→</span></button></div>`;
}

async function loadTrips() {
  if (!user) { tripItems = []; $('bookings').innerHTML = emptyTripState(); return; }
  $('bookings').innerHTML = '<div class="loading-card">Gathering your trips…</div>';
  try {
    const [data, reviews] = await Promise.all([api('/bookings/my'), api('/reviews/my')]);
    tripItems = Array.isArray(data.bookings) ? data.bookings : [];
    tripReviewData = reviews || { pending: [], given: [] };
    offeredTripItems = [];
    if (user.role === 'driver') {
      const rides = await api('/rides/my');
      offeredTripItems = (rides.rides || []).flatMap(ride => (ride.bookings || [])
        .filter(booking => ['confirmed', 'completed', 'pending_approval'].includes(booking.status))
        .map(booking => ({
          ...booking, ride_id: ride.id, origin: booking.pickup_name || ride.origin,
          destination: booking.dropoff_name || ride.destination, departure_at: ride.departure_at,
          ride_status: ride.status, live_share_token: ride.live_share_token,
          is_driver_booking: true,
        })));
    }
    const userKey = `${user.id}:${user.role}`;
    if (tripViewUserKey !== userKey) {
      tripView = user.role === 'driver' ? 'offered' : 'booked';
      tripViewUserKey = userKey;
    }
    document.querySelectorAll('[data-trip-view]').forEach(tab => tab.classList.toggle('active', tab.getAttribute('data-trip-view') === tripView));
    renderTrips();
  } catch (error) {
    $('bookings').innerHTML = `<div class="empty-state"><h3>We couldn’t load your trips</h3><p>${esc(error.message)}</p><button class="button button-outline" id="refreshTripsInline">Try again</button></div>`;
  }
}

function renderTrips() {
  const now = Date.now();
  let items = tripView === 'offered' ? offeredTripItems : tripItems;
  if (tripFilter === 'upcoming') items = items.filter(item => ['confirmed', 'pending_approval'].includes(item.status) && new Date(item.departure_at).getTime() >= now);
  if (tripFilter === 'past') items = items.filter(item => ['completed', 'cancelled', 'declined', 'expired'].includes(item.status) || new Date(item.departure_at).getTime() < now);
  if (!items.length) { $('bookings').innerHTML = emptyTripState(); return; }
  const pendingIds = new Set((tripReviewData.pending || []).map(item => Number(item.booking_id)));
  const givenByBooking = new Map((tripReviewData.given || []).map(item => [Number(item.booking_id), item]));
  $('bookings').innerHTML = items.map(item => {
    const date = new Date(item.departure_at);
    const past = !Number.isNaN(date.getTime()) && date.getTime() < now;
    const status = String(item.status || 'confirmed');
    const bookingId = Number(item.id);
    const isDriver = Boolean(item.is_driver_booking);
    const alreadyReviewed = givenByBooking.get(bookingId);
    const reviewAction = pendingIds.has(bookingId)
      ? `<button class="button button-primary button-small" data-action="review" data-booking-id="${bookingId}" data-driver="${isDriver}">Leave a review</button>`
      : alreadyReviewed ? `<span class="review-pending-note">${alreadyReviewed.is_published ? 'Review published' : 'Your blind review is saved'}</span>` : '';
    const trackingAction = item.live_share_token && ['confirmed', 'completed'].includes(status)
      ? `<a class="button button-outline button-small" href="${trackingUrl(item.live_share_token)}" target="_blank" rel="noopener">Live trip link</a>` : '';
    const reportAction = ['confirmed', 'completed'].includes(status)
      ? `<button class="button button-outline button-small" data-action="report" data-ride-id="${Number(item.ride_id || item.rideId || 0)}" data-user-id="${Number(isDriver ? item.passenger_id : item.driver_id || 0)}">Report a concern</button>` : '';
    const requestActions = isDriver && status === 'pending_approval'
      ? `<button class="button button-primary button-small" data-action="booking-response" data-booking-id="${bookingId}" data-response="accept">Accept request</button><button class="button button-outline button-small" data-action="booking-response" data-booking-id="${bookingId}" data-response="decline">Decline</button>` : '';
    const driverActions = isDriver && status === 'confirmed' && item.ride_status !== 'completed'
      ? `<button class="button button-outline button-small" data-action="ride-status" data-ride-id="${Number(item.ride_id)}" data-next="${item.ride_status === 'in_progress' ? 'complete' : 'start'}">${item.ride_status === 'in_progress' ? 'Complete ride' : 'Start ride'}</button><button class="button button-outline button-small" data-action="share-location" data-ride-id="${Number(item.ride_id)}">Share my location</button>` : '';
    return `<article class="trip-card"><div class="trip-date-tile"><span>${esc(Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-IN',{month:'short'}).toUpperCase())}</span><b>${esc(Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-IN',{day:'2-digit'}))}</b><small>${esc(Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-IN',{weekday:'short'}))}</small></div><div class="trip-body"><div class="trip-header"><div><div class="trip-route-title">${esc(item.origin)} <span>→</span> ${esc(item.destination)}</div><div class="trip-date-text">${esc(fmtDate(item.departure_at))}</div></div><span class="status-pill ${status === 'confirmed' ? 'status-positive' : 'status-muted'}">${esc(status)}</span></div><div class="trip-footer"><span>${Number(item.seats)} ${Number(item.seats) === 1 ? 'seat' : 'seats'} · ${money(item.total_price)} · ${esc(item.payment_method || 'direct')}</span><span>${isDriver ? `Passenger ${esc(item.passenger_name || 'GoTogether member')}` : `Driver ${esc(item.driver_name || 'GoTogether member')}`}</span></div>${isDriver && (Number(item.tip_amount) > 0 || item.offered_price_per_seat != null) ? `<p class="muted">Offer: ${item.offered_price_per_seat == null ? 'Listed price' : money(item.offered_price_per_seat) + ' per seat'} · Tip ${money(item.tip_amount)}</p>` : ''}${isDriver && item.booking_for === 'other' ? `<p class="muted">Traveller contact: ${esc(item.recipient_contact)}</p>` : ''}<div class="trip-actions">${reviewAction}${trackingAction}${reportAction}${requestActions}${driverActions}${status === 'confirmed' && !past && !isDriver ? `<button class="text-button cancel-button" data-action="cancel" data-booking-id="${bookingId}">Cancel booking</button>` : ''}</div></div></article>`;
  }).join('');
}

function renderProfile() {
  if (!user) {
    $('profileContent').innerHTML = `<div class="profile-guest panel-card"><span class="avatar avatar-large">g</span><div><p class="eyebrow">YOUR GO TOGETHER ACCOUNT</p><h2>Make room for more journeys.</h2><p class="muted">Log in to keep your bookings and settings close at hand.</p><button class="button button-primary" data-screen="auth">Log in or create account <span>→</span></button></div></div>`;
    return;
  }
  const initial = (user.name || 'G').trim().charAt(0).toUpperCase();
  $('profileContent').innerHTML = `<div class="profile-layout"><section class="profile-card panel-card"><div class="profile-person"><span class="avatar avatar-large">${esc(initial)}</span><div><span class="status-pill status-positive">${esc(user.role)}</span><h2>${esc(user.name)}</h2><p>${esc(user.email)}</p></div></div><div class="profile-divider"></div><div class="profile-stat-row"><div><small>MEMBER SINCE</small><b>Your GoTogether journey</b></div><button class="text-button" id="logoutButton">Log out <span>↗</span></button></div></section><section class="profile-menu panel-card"><p class="eyebrow">YOUR TOOLS</p><button class="profile-menu-item" data-screen="trips"><span class="menu-icon">▣</span><span><b>My trips</b><small>Bookings and upcoming journeys</small></span><i>→</i></button><button class="profile-menu-item" data-screen="search"><span class="menu-icon">⌕</span><span><b>Find a ride</b><small>See where the road can take you</small></span><i>→</i></button>${user.role === 'driver' ? `<button class="profile-menu-item" data-screen="offer"><span class="menu-icon">↗</span><span><b>Driver tools</b><small>Profile, verification and ride publishing</small></span><i>→</i></button>` : ''}${user.role === 'admin' ? `<button class="profile-menu-item" data-screen="admin"><span class="menu-icon">⌘</span><span><b>Admin console</b><small>Manage drivers, rides and bookings</small></span><i>→</i></button>` : ''}<div class="settings-note"><b>Travel kindly.</b><span>Respect your co-travellers, confirm pickup details and arrange payment directly.</span></div></section></div>`;
  $('logoutButton').addEventListener('click', logout);
}

async function loadProfileEditor() {
  const editor = $('profileEditor');
  editor.hidden = true;
  if (!user) return;
  try {
    const data = await api('/profile/me');
    if (!user) return;
    const form = $('profileEditForm');
    const fields = {
      name: 'name', bio: 'bio', avatarUrl: 'avatar_url', gender: 'gender',
      dateOfBirth: 'date_of_birth', chattiness: 'chattiness',
      prefMusic: 'pref_music', prefSmoking: 'pref_smoking', prefPets: 'pref_pets',
    };
    Object.entries(fields).forEach(([field, key]) => {
      const value = data.user[key];
      form.elements[field].value = field === 'dateOfBirth' ? String(value || '').slice(0, 10) : value || '';
    });
    editor.hidden = false;
  } catch (error) { notify(error.message, 'error'); }
}

async function saveProfileEditor(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    const data = await api('/profile/me', { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
    user = data.user;
    localStorage.setItem('gt_user', JSON.stringify(user));
    setAccount();
    renderProfile();
    notify('Profile saved to your account.', 'success');
  } catch (error) { notify(error.message, 'error'); }
  finally { submit.disabled = false; }
}

function logout() {
  token = '';
  user = null;
  localStorage.removeItem('gt_token');
  localStorage.removeItem('gt_user');
  setAccount();
  showScreen('home');
  notify('You’re logged out. See you next time.', 'success');
}

function setAuthMode(mode) {
  authMode = mode;
  const register = mode === 'register';
  const otp = mode === 'otp';
  if (!otp) {
    $('otpCodeWrap').classList.add('hidden');
    $('otpCodeInput').value = '';
    $('authForm').elements.otpCode.required = false;
  }
  $('loginTab').classList.toggle('active', mode === 'login');
  $('registerTab').classList.toggle('active', register);
  $('otpTab').classList.toggle('active', otp);
  $('loginTab').setAttribute('aria-selected', String(mode === 'login'));
  $('registerTab').setAttribute('aria-selected', String(register));
  $('otpTab').setAttribute('aria-selected', String(otp));
  $('nameWrap').classList.toggle('hidden', !register);
  $('roleWrap').classList.toggle('hidden', !register);
  $('emailWrap').classList.toggle('hidden', otp);
  $('passwordWrap').classList.toggle('hidden', otp);
  $('otpWrap').classList.toggle('hidden', !otp);
  $('authForm').elements.email.required = !otp;
  $('authForm').elements.password.required = !otp;
  $('authForm').elements.email.disabled = otp;
  $('authForm').elements.password.disabled = otp;
  $('authForm').elements.name.required = register;
  $('authForm').elements.name.disabled = !register;
  $('authForm').elements.role.disabled = !register;
  $('authForm').elements.phone.required = otp;
  $('authForm').elements.phone.disabled = !otp;
  $('authForm').elements.otpCode.disabled = !otp;
  $('authForm').elements.otpName.disabled = !otp;
  $('authForm').elements.otpCode.required = otp && !$('otpCodeWrap').classList.contains('hidden');
  $('authForm').elements.password.autocomplete = register ? 'new-password' : 'current-password';
  $('authTitle').textContent = register ? 'Let’s get going.' : otp ? 'Quick phone sign-in.' : 'Good to see you.';
  $('authHint').textContent = register
    ? 'Create an account and find your next shared journey.'
    : otp ? 'Enter your mobile number and verify the 6-digit code.' : 'Log in and pick up where your journey left off.';
  $('authSubmit').innerHTML = `${register ? 'Create my account' : otp ? 'Verify OTP & continue' : 'Log in'} <span>→</span>`;
}

async function requestPhoneOtp() {
  const phone = $('otpPhone').value.trim();
  if (!phone) {
    notify('Enter your phone number first, including its country code.', 'error');
    $('otpPhone').focus();
    return;
  }
  const button = $('requestOtpBtn');
  button.disabled = true;
  button.textContent = 'Requesting code…';
  try {
    const result = await api('/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify({ identifier: phone, channel: 'phone', purpose: 'login' }),
    });
    $('otpCodeWrap').classList.remove('hidden');
    $('authForm').elements.otpCode.required = true;
    if (result.devOtp) {
      $('otpCodeInput').value = result.devOtp;
      notify(`Development OTP: ${result.devOtp}. It was not sent as an SMS.`, 'success');
    } else {
      $('otpCodeInput').value = '';
      notify(result.message || 'The verification code was sent to your phone.', 'success');
    }
    $('otpCodeInput').focus();
  } catch (error) {
    notify(error.message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'Send 6-digit OTP';
  }
}

async function submitAuth(event) {
  event.preventDefault();
  if (authMode === 'otp' && $('otpCodeWrap').classList.contains('hidden')) {
    notify('Request a verification code before continuing.', 'error');
    return;
  }
  const form = event.currentTarget;
  const values = Object.fromEntries(new FormData(form));
  const button = $('authSubmit');
  button.disabled = true;
  button.textContent = authMode === 'register' ? 'Creating your account…' : authMode === 'otp' ? 'Verifying your number…' : 'Logging you in…';
  try {
    let result;
    if (authMode === 'otp') {
      result = await api('/auth/otp/login', {
        method: 'POST',
        body: JSON.stringify({ phone: values.phone, code: values.otpCode, name: values.otpName }),
      });
    } else {
      const body = {email:values.email, password:values.password};
      if (authMode === 'register') { body.name = values.name; body.role = values.role; }
      result = await api(`/auth/${authMode === 'login' ? 'login' : 'register'}`, {method:'POST', body:JSON.stringify(body)});
    }
    token = result.token;
    user = result.user;
    localStorage.setItem('gt_token', token);
    localStorage.setItem('gt_user', JSON.stringify(user));
    setAccount();
    form.reset();
    setAuthMode('login');
    showScreen('home');
    notify(`Welcome, ${user.name}.`, 'success');
  } catch (error) {
    notify(error.message, 'error');
  } finally {
    button.disabled = false;
    $('authSubmit').innerHTML = `${authMode === 'register' ? 'Create my account' : authMode === 'otp' ? 'Verify OTP & continue' : 'Log in'} <span>→</span>`;
  }
}

function loadProviderScript(src, isReady) {
  if (isReady()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-provider-src="${src}"]`);
    if (existing) {
      existing.addEventListener('load', resolve, { once: true });
      existing.addEventListener('error', reject, { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.dataset.providerSrc = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error('The sign-in provider script could not be loaded.'));
    document.head.appendChild(script);
  });
}

async function completeOAuth(provider, payload) {
  const result = await api('/auth/oauth', {
    method: 'POST',
    body: JSON.stringify({ provider, ...payload }),
  });
  token = result.token;
  user = result.user;
  localStorage.setItem('gt_token', token);
  localStorage.setItem('gt_user', JSON.stringify(user));
  closeModal();
  setAccount();
  showScreen('home');
  notify(result.sandbox ? `${provider === 'google' ? 'Google' : 'Apple'} demo sign-in complete.` : `Signed in with ${provider === 'google' ? 'Google' : 'Apple'}.`, 'success');
}

function openOAuthDemo(provider) {
  const label = provider === 'google' ? 'Google' : 'Apple';
  const safeProvider = esc(provider);
  showModal(`Continue with ${label} · local demo`, `<p class="muted">Provider credentials are not configured, so this uses a local demo identity. No ${label} account is contacted or verified.</p><form id="oauthDemoForm" class="stack-form" data-provider="${safeProvider}"><label class="form-field">Demo name<input name="name" required maxlength="120" value="${label} Demo Member" autocomplete="name"></label><label class="form-field">Demo email<input name="email" type="email" required value="demo.${safeProvider}@gotogether.local" autocomplete="email"></label><button class="button button-primary button-wide" type="submit">Continue in demo mode <span>→</span></button></form>`);
  $('oauthDemoForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      await completeOAuth(form.dataset.provider, { email: values.email, name: values.name });
    } catch (error) {
      notify(error.message, 'error');
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  });
}

async function configureOAuthButtons() {
  try {
    oauthConfig = await api('/auth/config');
    oauthConfigLoaded = true;
  } catch {
    // The local demo flow remains available; the API reports any connection issue on submit.
  }

  if (oauthConfig.googleClientId) {
    try {
      await loadProviderScript('https://accounts.google.com/gsi/client', () => Boolean(window.google?.accounts?.id));
      window.google.accounts.id.initialize({
        client_id: oauthConfig.googleClientId,
        callback: (response) => {
          if (!response?.credential) { notify('Google did not return an identity token.', 'error'); return; }
          completeOAuth('google', { idToken: response.credential }).catch((error) => notify(error.message, 'error'));
        },
      });
      const slot = $('googleOAuthSlot');
      slot.innerHTML = '<div id="googleSignInControl"></div>';
      window.google.accounts.id.renderButton($('googleSignInControl'), {
        theme: 'outline', size: 'large', shape: 'rectangular', text: 'continue_with', width: Math.min(360, Math.max(190, slot.clientWidth)),
      });
    } catch {
      notify('Google sign-in could not load. Check the client ID and your internet connection.', 'error');
    }
  }

  if (oauthConfig.appleClientId) {
    try {
      await loadProviderScript('https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js', () => Boolean(window.AppleID?.auth));
      window.AppleID.auth.init({
        clientId: oauthConfig.appleClientId,
        scope: 'name email',
        redirectURI: window.location.origin,
        usePopup: true,
      });
    } catch {
      notify('Apple sign-in could not load. Check the Services ID and registered website domain.', 'error');
    }
  }
}

async function handleOAuthClick(provider) {
  if (!oauthConfigLoaded) {
    try {
      oauthConfig = await api('/auth/config');
      oauthConfigLoaded = true;
    } catch (error) {
      notify(error.message, 'error');
      return;
    }
  }
  if (provider === 'google' && oauthConfig.googleClientId) {
    notify('Use the Google sign-in button above to continue.');
    return;
  }
  if (provider === 'apple' && oauthConfig.appleClientId) {
    if (!window.AppleID?.auth) {
      notify('Apple sign-in is still loading. Please try again in a moment.', 'error');
      return;
    }
    try {
      const response = await window.AppleID.auth.signIn();
      const firstName = response.user?.name?.firstName || '';
      const lastName = response.user?.name?.lastName || '';
      await completeOAuth('apple', {
        idToken: response.authorization?.id_token,
        email: response.user?.email,
        name: [firstName, lastName].filter(Boolean).join(' '),
      });
    } catch (error) {
      if (error?.error === 'popup_closed_by_user') return;
      notify(error.message || 'Apple sign-in could not be completed.', 'error');
    }
    return;
  }
  if (!oauthConfig.sandboxEnabled) {
    notify(`${provider === 'google' ? 'Google' : 'Apple'} sign-in has not been configured for this server.`, 'error');
    return;
  }
  openOAuthDemo(provider);
}

function setDriverForm(profile) {
  const form = $('driverForm');
  if (profile) {
    const fields = {phone:'phone',licenseNumber:'license_number',vehicleMake:'vehicle_make',vehicleModel:'vehicle_model',vehiclePlate:'vehicle_plate',vehicleType:'vehicle_type'};
    Object.entries(fields).forEach(([field, key]) => { if (profile[key] != null) form.elements[field].value = profile[key]; });
  }
  for (const item of profile?.media || []) {
    const url = form.elements['mediaUrl_' + item.category];
    const kind = form.elements['mediaKind_' + item.category];
    if (url && kind) { url.value = item.url; kind.value = item.kind; }
  }
  const state = profile?.verification_status || 'not submitted';
  driverVerified = state === 'verified';
  $('verificationBadge').textContent = state === 'verified' ? 'Verified' : state === 'pending' ? 'Under review' : state === 'rejected' ? 'Needs update' : 'Not submitted';
  $('verificationBadge').className = `status-pill ${driverVerified ? 'status-positive' : state === 'pending' ? 'status-pending' : ''}`;
  $('publishHelp').textContent = driverVerified ? 'Your profile is verified. You can publish a ride whenever you’re ready.' : 'You can publish rides after your driver profile is verified.';
  $('rideForm').querySelector('[type="submit"]').disabled = !driverVerified;
}

async function loadDriverProfile() {
  if (user?.role !== 'driver') {
    $('driverProfileCard').innerHTML = `<div class="empty-state"><h3>Driver tools are for driver accounts</h3><p>Log in with a driver account to manage your profile and offer a ride.</p></div>`;
    $('rideForm').querySelector('[type="submit"]').disabled = true;
    return;
  }
  try {
    const data = await api('/drivers/profile');
    setDriverForm(data.profile);
  } catch (error) {
    setDriverForm(null);
    if (!error.networkError) notify(error.message, 'error');
  }
}

async function submitDriverProfile(event) {
  event.preventDefault();
  if (user?.role !== 'driver') { notify('Log in with a driver account to submit a profile.', 'error'); return; }
  const form = /** @type {any} */ (Object.fromEntries(new FormData(event.currentTarget)));
  form.media = mediaCategories.filter(category => form['mediaUrl_' + category]).map(category => ({
    category, kind: form['mediaKind_' + category], url: form['mediaUrl_' + category],
  }));
  try {
    const result = await api('/drivers/profile', {method:'POST', body:JSON.stringify(form)});
    notify(result.message || 'Driver profile submitted for review.', 'success');
    await loadDriverProfile();
  } catch (error) { notify(error.message, 'error'); }
}

async function submitRide(event) {
  event.preventDefault();
  if (user?.role !== 'driver') { notify('Log in with a driver account to offer a ride.', 'error'); return; }
  const form = event.currentTarget;
  const formValues = Object.fromEntries(new FormData(form));
  const values = {
    ...formValues,
    departureAt: new Date(String(formValues.departureAt)).toISOString(),
    seatsTotal: Number(formValues.seatsTotal),
    pricePerSeat: Number(formValues.pricePerSeat),
  };
  try {
    const result = await api('/rides', {method:'POST', body:JSON.stringify(values)});
    notify(`Ride #${result.id} is published.`, 'success');
    form.reset();
    setDateMinimums();
  } catch (error) { notify(error.message, 'error'); }
}

function setDateMinimums() {
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2,'0');
  const dd = String(today.getDate()).padStart(2,'0');
  $('searchForm').elements.date.min = `${yyyy}-${mm}-${dd}`;
  $('quickSearchForm').elements.date.min = `${yyyy}-${mm}-${dd}`;
  today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
  $('rideForm').elements.departureAt.min = today.toISOString().slice(0,16);
}

async function loadAdmin() {
  if (user?.role !== 'admin') { showScreen('auth'); notify('Sign in with an administrator account to load this dashboard.'); return; }
  $('adminContent').innerHTML = '<div class="loading-card">Loading community overview…</div>';
  try {
    const [overview, drivers, govIds, openReports, investigatingReports, promos, rides, bookings] = await Promise.all([
      api('/admin/overview'), api('/admin/drivers?status=pending'), api('/admin/gov-ids?status=pending'),
      api('/admin/reports?status=open'), api('/admin/reports?status=investigating'), api('/admin/promos'), api('/admin/rides'), api('/admin/bookings')
    ]);
    const reports = [...(openReports.reports || []), ...(investigatingReports.reports || [])];
    $('adminContent').innerHTML = `<div class="admin-stat-grid admin-stat-grid-wide"><article><span>Community</span><strong>${Number(overview.users) || 0}</strong><small>members</small></article><article><span>Published rides</span><strong>${Number(overview.rides) || 0}</strong><small>all statuses</small></article><article><span>Bookings</span><strong>${Number(overview.bookings) || 0}</strong><small>seats shared</small></article><article><span>Driver queue</span><strong>${Number(overview.pendingDrivers) || 0}</strong><small>profiles awaiting review</small></article><article><span>ID queue</span><strong>${Number(overview.pendingGovIds) || 0}</strong><small>identity checks</small></article><article><span>Safety queue</span><strong>${Number(overview.openReports) || 0}</strong><small>open reports</small></article><article><span>Platform fees</span><strong>${money(overview.platformFees)}</strong><small>collected</small></article><article><span>Gross volume</span><strong>${money(overview.grossVolume)}</strong><small>confirmed bookings</small></article></div><div class="admin-sections admin-sections-wide"><section class="panel-card"><div class="card-heading"><div><p class="eyebrow">READY FOR REVIEW</p><h2>Driver profiles</h2></div><span class="status-pill">${drivers.drivers.length} pending</span></div><div>${drivers.drivers.length ? drivers.drivers.map(renderAdminDriver).join('') : '<p class="muted">No driver profiles are waiting for review.</p>'}</div></section><section class="panel-card"><div class="card-heading"><div><p class="eyebrow">IDENTITY CHECKS</p><h2>Government IDs</h2></div><span class="status-pill">${govIds.users.length} pending</span></div><div class="admin-list">${govIds.users.length ? govIds.users.map(renderGovId).join('') : '<p class="muted">No identity checks are waiting.</p>'}</div></section><section class="panel-card"><div class="card-heading"><div><p class="eyebrow">TRUST &amp; SAFETY</p><h2>Reports and disputes</h2></div><span class="status-pill">${reports.length} active</span></div><div class="admin-list">${reports.length ? reports.map(renderAdminReport).join('') : '<p class="muted">No open reports.</p>'}</div></section><section class="panel-card"><p class="eyebrow">PROMOTIONS</p><h2>Promo code manager</h2><form id="promoCreateForm" class="promo-form"><label class="form-field">Code<input name="code" required maxlength="40" placeholder="WELCOME50"></label><label class="form-field">Discount type<select name="discountType"><option value="fixed">Fixed ₹</option><option value="percent">Percent</option></select></label><label class="form-field">Discount value<input name="discountValue" required type="number" min="1" step="0.01"></label><label class="form-field">Minimum order<input name="minOrder" type="number" min="0" value="0"></label><button class="button button-primary button-small" type="submit">Create promo</button></form><div class="admin-list">${(promos.promos || []).map(renderPromo).join('') || '<p class="muted">No promo codes yet.</p>'}</div></section><section class="panel-card"><p class="eyebrow">THE COMMUNITY</p><h2>Recent rides</h2><div class="admin-list">${(rides.rides || []).slice(0,20).map(r => `<div class="admin-row"><b>${esc(r.origin)} <span>→</span> ${esc(r.destination)}</b><small>${esc(r.driver_name)} · ${esc(r.status)}</small></div>`).join('') || '<p class="muted">No rides yet.</p>'}</div></section><section class="panel-card"><p class="eyebrow">SEATS SHARED</p><h2>Recent bookings</h2><div class="admin-list">${(bookings.bookings || []).slice(0,20).map(b => `<div class="admin-row"><b>#${Number(b.id)} · ${esc(b.passenger_name || 'Passenger')}</b><small>${esc(b.origin)} <span>→</span> ${esc(b.destination)} · ${esc(b.status)} · ${money(b.total_price)}</small></div>`).join('') || '<p class="muted">No bookings yet.</p>'}</div></section></div>`;
  } catch (error) {
    $('adminContent').innerHTML = `<div class="empty-state"><h3>The dashboard couldn’t load</h3><p>${esc(error.message)}</p><button class="button button-outline" id="retryAdmin">Try again</button></div>`;
  }
}

function renderGovId(item) {
  const doc = /^https:\/\//i.test(item.gov_id_doc_url || '') ? `<a href="${esc(item.gov_id_doc_url)}" target="_blank" rel="noopener">View document</a>` : '<span class="muted">No document link</span>';
  return `<article class="admin-queue-row"><div><b>${esc(item.name)}</b><small>${esc(item.email)} · ${esc(item.gov_id_type || 'ID')} · ${esc(item.gov_id_number_masked || 'Number not provided')}</small><small>${doc}</small></div><div class="admin-driver-actions"><button class="button button-primary button-small" data-action="gov-id" data-user-id="${Number(item.id)}" data-status="verified">Approve</button><button class="button button-outline button-small" data-action="gov-id" data-user-id="${Number(item.id)}" data-status="rejected">Reject</button></div></article>`;
}

function renderAdminReport(report) {
  const route = report.origin && report.destination ? `${report.origin} → ${report.destination}` : 'Member report';
  return `<article class="admin-queue-row"><div><b>${esc(report.category.replaceAll('_', ' '))} · ${esc(report.reported_name || route)}</b><small>From ${esc(report.reporter_name || 'member')} · ${esc(route)}</small><p>${esc(report.description)}</p></div><div class="admin-driver-actions"><button class="button button-outline button-small" data-action="resolve-report" data-report-id="${Number(report.id)}" data-status="investigating">Investigate</button><button class="button button-primary button-small" data-action="resolve-report" data-report-id="${Number(report.id)}" data-status="resolved">Resolve</button><button class="button button-outline button-small" data-action="resolve-report" data-report-id="${Number(report.id)}" data-status="dismissed">Dismiss</button></div></article>`;
}

function renderPromo(promo) {
  return `<div class="admin-queue-row"><div><b>${esc(promo.code)}</b><small>${esc(promo.discount_type)} · ${esc(promo.discount_value)} · min ${money(promo.min_order)} · uses ${Number(promo.used_count || 0)}/${Number(promo.usage_limit || 0) || '∞'}</small></div><button class="button button-outline button-small" data-action="promo-status" data-promo-id="${Number(promo.id)}" data-active="${promo.is_active ? 'false' : 'true'}">${promo.is_active ? 'Deactivate' : 'Activate'}</button></div>`;
}

function renderAdminDriver(driver) {
  const name = `${driver.vehicle_make || ''} ${driver.vehicle_model || ''}`.trim() || 'Vehicle details not added';
  const media = (driver.media || []).map(item => `<a href="${esc(item.url)}" target="_blank" rel="noopener">${esc(item.category)} (${esc(item.kind)})</a>`).join(' · ');
  return `<article class="admin-driver"><div class="avatar avatar-small">${esc((driver.name || 'G').trim().charAt(0).toUpperCase())}</div><div class="admin-driver-info"><b>${esc(driver.name)}</b><small>${esc(driver.email)}</small><p>${esc(name)} · ${esc(driver.vehicle_plate || 'Registration not added')}</p><small>Licence: ${esc(driver.license_number || 'Not provided')}</small><p>${media || 'No vehicle media submitted'}</p></div><div class="admin-driver-actions"><button class="button button-primary button-small" data-action="verify" data-driver-id="${Number(driver.id)}" data-status="verified">Verify</button><button class="button button-outline button-small" data-action="verify" data-driver-id="${Number(driver.id)}" data-status="rejected">Reject</button></div></article>`;
}

function verifyDriver(id, status) {
  const verb = status === 'verified' ? 'Approve' : 'Reject';
  showModal(`${verb} driver profile`, `<p class="muted">Add an optional note for the driver.</p><form id="driverVerifyForm" data-driver-id="${Number(id)}" data-status="${esc(status)}" class="stacked-form"><label class="form-field">Review note<textarea name="reviewNotes" maxlength="1000" rows="3" placeholder="Optional feedback"></textarea></label><button class="button button-primary" type="submit">${verb} profile</button></form>`);
}

function verifyGovId(id, status) {
  const verb = status === 'verified' ? 'Approve' : 'Reject';
  showModal(`${verb} government ID`, `<p class="muted">Add an optional note for the identity review.</p><form id="govIdVerifyForm" data-user-id="${Number(id)}" data-status="${esc(status)}" class="stacked-form"><label class="form-field">Review note<textarea name="reviewNotes" maxlength="1000" rows="3" placeholder="Optional feedback"></textarea></label><button class="button button-primary" type="submit">${verb} ID</button></form>`);
}

function moderateReport(id, status) {
  const label = status === 'investigating' ? 'Investigate' : status === 'dismissed' ? 'Dismiss' : 'Resolve';
  const suspensionOption = status === 'resolved' ? '<label class="checkbox-field"><input name="suspendReportedUser" type="checkbox"> Suspend the reported account</label>' : '';
  showModal(`${label} safety report`, `<form id="reportResolveForm" data-report-id="${Number(id)}" data-status="${esc(status)}" class="stacked-form"><label class="form-field">Moderation note<textarea name="adminNotes" maxlength="1000" rows="3" placeholder="Add context for the case record"></textarea></label>${suspensionOption}<button class="button button-primary" type="submit">${label} report</button></form>`);
}

async function changePromoStatus(id, isActive) {
  try {
    await api(`/admin/promos/${Number(id)}/status`, {method:'POST', body:JSON.stringify({isActive})});
    notify(`Promo ${isActive ? 'activated' : 'deactivated'}.`, 'success');
    loadAdmin();
  } catch (error) { notify(error.message, 'error'); }
}

async function handleMilestoneForm(event) {
  const form = event.target;
  if (!['reviewForm', 'reportForm', 'promoCreateForm', 'driverVerifyForm', 'govIdVerifyForm', 'reportResolveForm', 'bookingCancelForm'].includes(form.id)) return;
  event.preventDefault();
  const values = new FormData(form);
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    if (form.id === 'reviewForm') {
      const isDriver = form.dataset.driver === 'true';
      const body = {bookingId:Number(form.dataset.bookingId), rating:Number(values.get('rating')), comment:values.get('comment') || ''};
      if (!isDriver) body.drivingSkill = Number(values.get('drivingSkill'));
      const result = await api('/reviews', {method:'POST', body:JSON.stringify(body)});
      closeModal();
      notify(result.message || 'Your review was saved.', 'success');
      loadTrips();
    } else if (form.id === 'reportForm') {
      const body = {category:values.get('category'), description:values.get('description')};
      if (form.dataset.rideId) body.rideId = Number(form.dataset.rideId);
      if (form.dataset.userId) body.reportedUserId = Number(form.dataset.userId);
      await api('/safety/reports', {method:'POST', body:JSON.stringify(body)});
      closeModal();
      notify('Your report was sent to Trust & Safety.', 'success');
    } else if (form.id === 'driverVerifyForm') {
      await api(`/admin/drivers/${Number(form.dataset.driverId)}/verify`, {method:'POST', body:JSON.stringify({status:form.dataset.status, reviewNotes:values.get('reviewNotes') || ''})});
      closeModal();
      notify(`Driver profile ${form.dataset.status}.`, 'success');
      loadAdmin();
    } else if (form.id === 'govIdVerifyForm') {
      await api(`/admin/gov-ids/${Number(form.dataset.userId)}/verify`, {method:'POST', body:JSON.stringify({status:form.dataset.status, reviewNotes:values.get('reviewNotes') || ''})});
      closeModal();
      notify(`Government ID ${form.dataset.status}.`, 'success');
      loadAdmin();
    } else if (form.id === 'reportResolveForm') {
      await api(`/admin/reports/${Number(form.dataset.reportId)}/resolve`, {method:'POST', body:JSON.stringify({status:form.dataset.status, adminNotes:values.get('adminNotes') || '', suspendReportedUser:values.get('suspendReportedUser') === 'on'})});
      closeModal();
      notify(`Report marked ${form.dataset.status}.`, 'success');
      loadAdmin();
    } else if (form.id === 'bookingCancelForm') {
      const result = await api(`/bookings/${Number(form.dataset.bookingId)}/cancel`, {method:'POST', body:'{}'});
      closeModal();
      notify(result.message || 'Booking cancelled.', 'success');
      loadTrips();
    } else {
      const body = {code:values.get('code'), discountType:values.get('discountType'), discountValue:Number(values.get('discountValue')), minOrder:Number(values.get('minOrder') || 0)};
      await api('/admin/promos', {method:'POST', body:JSON.stringify(body)});
      notify('Promo code created.', 'success');
      loadAdmin();
    }
  } catch (error) {
    notify(error.message, 'error');
    submit.disabled = false;
  }
}

async function changeRideStatus(rideId, next) {
  try {
    const result = await api(`/rides/${Number(rideId)}/${next}`, {method:'POST', body:'{}'});
    notify(result.message || `Ride ${next === 'start' ? 'started' : 'completed'}.`, 'success');
    loadTrips();
  } catch (error) { notify(error.message, 'error'); }
}

function cancelBooking(id) {
  showModal('Cancel this booking?', `<p class="muted">Your seat will be released back to the ride.</p><form id="bookingCancelForm" data-booking-id="${Number(id)}" class="stacked-form"><button class="button button-primary" type="submit">Cancel booking</button></form>`);
}

async function validateSession() {
  if (!token) { setAccount(); return; }
  try {
    const data = await api('/me');
    user = data.user;
    localStorage.setItem('gt_user', JSON.stringify(user));
  } catch (error) {
    if (error.status === 401 || error.status === 403) {
      token = '';
      user = null;
      localStorage.removeItem('gt_token');
      localStorage.removeItem('gt_user');
    }
  }
  setAccount();
}

document.addEventListener('click', event => {
  if (!(event.target instanceof Element)) return;
  const target = event.target;
  const closest = selector => /** @type {HTMLElement | null} */ (target.closest(selector));
  if (target.classList.contains('modal-backdrop') || closest('.close-btn')) { closeModal(); return; }
  const screenButton = closest('[data-screen]');
  if (screenButton) { event.preventDefault(); showScreen(screenButton.dataset.screen); return; }
  const detailsButton = closest('[data-action="details"]');
  if (detailsButton) { openRide(detailsButton.dataset.rideId); return; }
  const verifyButton = closest('[data-action="verify"]');
  if (verifyButton) { verifyDriver(verifyButton.dataset.driverId, verifyButton.dataset.status); return; }
  const cancelButton = closest('[data-action="cancel"]');
  if (cancelButton) { cancelBooking(cancelButton.dataset.bookingId); return; }
  const actionButton = closest('[data-action]');
  if (actionButton) {
    const {action} = actionButton.dataset;
    if (action === 'review') { openReviewForm(actionButton.dataset.bookingId, actionButton.dataset.driver === 'true'); return; }
    if (action === 'report') { openReportForm(actionButton.dataset.rideId, actionButton.dataset.userId); return; }
    if (action === 'gov-id') { verifyGovId(actionButton.dataset.userId, actionButton.dataset.status); return; }
    if (action === 'resolve-report') { moderateReport(actionButton.dataset.reportId, actionButton.dataset.status); return; }
    if (action === 'promo-status') { changePromoStatus(actionButton.dataset.promoId, actionButton.dataset.active === 'true'); return; }
    if (action === 'booking-response') { respondToBookingRequest(actionButton.dataset.bookingId, actionButton.dataset.response); return; }
    if (action === 'share-location') { shareCurrentLocation(actionButton.dataset.rideId); return; }
    if (action === 'ride-status') { changeRideStatus(actionButton.dataset.rideId, actionButton.dataset.next); return; }
  }
  const destination = closest('[data-from][data-to]');
  if (destination) {
    $('searchForm').elements.origin.value = destination.dataset.from;
    $('searchForm').elements.destination.value = destination.dataset.to;
    // Popular-route cards contain city names only, so discard any coordinates
    // left behind by an earlier autocomplete or map selection.
    ['origin', 'destination'].forEach((fieldName) => {
      delete $('searchForm').elements[fieldName].dataset.lat;
      delete $('searchForm').elements[fieldName].dataset.lng;
    });
    syncSearchForms($('searchForm'));
    searchRides();
    return;
  }
  if (closest('#retrySearch')) searchRides();
  if (closest('#retryAdmin')) loadAdmin();
  if (closest('#refreshTripsInline')) loadTrips();
});

$('headerAuth').addEventListener('click', () => showScreen(user ? 'profile' : 'auth'));
$('profileEditForm').addEventListener('submit', saveProfileEditor);
$('searchForm').addEventListener('submit', searchRides);
$('quickSearchForm').addEventListener('submit', searchRides);
$('editSearch').addEventListener('click', () => { showScreen('home'); $('searchForm').elements.origin.focus(); });
$('authForm').addEventListener('submit', submitAuth);
$('loginTab').addEventListener('click', () => setAuthMode('login'));
$('registerTab').addEventListener('click', () => setAuthMode('register'));
$('otpTab').addEventListener('click', () => setAuthMode('otp'));
$('requestOtpBtn').addEventListener('click', requestPhoneOtp);
$('otpPhone').addEventListener('input', () => {
  $('otpCodeWrap').classList.add('hidden');
  $('otpCodeInput').value = '';
  $('authForm').elements.otpCode.required = false;
});
document.querySelector('.oauth-row').addEventListener('click', (event) => {
  const button = event.target instanceof Element ? event.target.closest('[data-oauth]') : null;
  if (button) handleOAuthClick(button.getAttribute('data-oauth'));
});
$('driverForm').addEventListener('submit', submitDriverProfile);
$('rideForm').addEventListener('submit', submitRide);
$('refreshTrips').addEventListener('click', loadTrips);
$('loadAdmin').addEventListener('click', loadAdmin);
document.addEventListener('submit', handleMilestoneForm);
document.querySelectorAll('[data-trip-view]').forEach(button => button.addEventListener('click', () => {
  tripView = button.getAttribute('data-trip-view');
  document.querySelectorAll('[data-trip-view]').forEach(tab => tab.classList.toggle('active', tab === button));
  renderTrips();
}));
document.querySelectorAll('[data-trip-filter]').forEach(button => button.addEventListener('click', () => {
  tripFilter = button.getAttribute('data-trip-filter');
  document.querySelectorAll('[data-trip-filter]').forEach(tab => tab.classList.toggle('active', tab === button));
  renderTrips();
}));

initMediaFields();
$('plansContent').addEventListener('click', event => {
  const button = event.target instanceof Element ? event.target.closest('[data-plan-request]') : null;
  if (button) requestPlan(Number(button.getAttribute('data-plan-request')));
  if (event.target instanceof Element && event.target.closest('#retryPlans')) loadPlans();
});
$('planQueue').addEventListener('click', event => {
  const button = event.target instanceof Element ? event.target.closest('[data-plan-decision]') : null;
  if (button) decidePlan(button.getAttribute('data-id'), button.getAttribute('data-plan-decision'));
});
setAuthMode('login');
configureOAuthButtons();
setAccount();
setDateMinimums();
validateSession();
window.addEventListener('hashchange', () => {
  if (window.location.hash.startsWith('#track/')) showScreen('track');
});
if (window.location.hash.startsWith('#track/')) showScreen('track');
setTimeout(() => $('splash').classList.add('splash-hidden'), 720);
