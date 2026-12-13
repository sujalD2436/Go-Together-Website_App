const API_BASE = window.GOTOGETHER_API_BASE || 'http://localhost:4000/api';
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const money = value => `₹${Number(value || 0).toLocaleString('en-IN')}`;
const readUser = () => { try { return JSON.parse(localStorage.getItem('gt_user') || 'null'); } catch { return null; } };
let token = localStorage.getItem('gt_token') || '';
let user = readUser();
let authMode = 'login';
let activeScreen = 'home';
let currentRide = null;
let tripItems = [];
let tripFilter = 'all';
let toastTimer;
let driverVerified = false;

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
    const error = new Error('Could not connect to GoTogether. Make sure the API is running on port 4000.');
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
    const selected = button.dataset.screen === navScreen;
    button.classList.toggle('active', selected);
    if (button.matches('[role="tab"]')) button.setAttribute('aria-selected', String(selected));
  });
}

function showScreen(screen) {
  if (!$( `screen-${screen}` )) screen = 'home';
  activeScreen = screen;
  document.querySelectorAll('.screen').forEach(section => section.classList.toggle('active', section.id === `screen-${screen}`));
  setNavState(screen);
  window.scrollTo({top:0, behavior:'smooth'});
  if (screen === 'profile') renderProfile();
  if (screen === 'trips') loadTrips();
  if (screen === 'offer') loadDriverProfile();
  if (screen === 'admin' && user?.role !== 'admin') {
    showScreen('auth');
    notify('Please log in with an administrator account to open this area.');
  }
}

function syncSearchForms(source) {
  const target = source.id === 'searchForm' ? $('quickSearchForm') : $('searchForm');
  const data = new FormData(source);
  ['origin','destination','date','seats'].forEach(key => {
    if (target.elements[key]) target.elements[key].value = data.get(key) || (key === 'seats' ? '1' : '');
  });
}

function formQuery(form) {
  const data = new FormData(form);
  const query = new URLSearchParams();
  ['origin','destination','date','seats'].forEach(key => { if (data.get(key)) query.set(key, data.get(key)); });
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
  $('rideDetail').innerHTML = `<div class="detail-layout">
    <div class="detail-main"><div class="detail-photo"><span class="photo-sun"></span><span class="photo-road"></span><span class="photo-label">A shared journey</span><span class="photo-car"><i></i><i></i></span></div>
      <div class="detail-route"><p class="eyebrow">THE ROUTE</p><h1 id="detailTitle">${esc(ride.origin)} <span>→</span><br>${esc(ride.destination)}</h1><div class="detail-date"><span>▣</span> ${esc(fmtDate(ride.departure_at))}</div></div>
      <div class="detail-section"><div class="driver-profile"><span class="avatar avatar-large">${esc((ride.driver_name || 'G').trim().charAt(0).toUpperCase())}</span><div><small>YOUR DRIVER</small><h2>${esc(ride.driver_name || 'GoTogether driver')}</h2><span class="verified-label">✓ Community verified</span></div></div></div>
      <div class="detail-section"><p class="eyebrow">THE DETAILS</p><div class="detail-facts"><div><span>⌑</span><b>${available} seats available</b></div><div><span>↗</span><b>Meet at an agreed pickup point</b></div><div><span>♡</span><b>A little company for the road</b></div></div><p class="ride-notes">${esc(ride.notes || 'No extra notes from the driver. Send a booking request to join this shared journey.')}</p></div>
    </div>
    <aside class="booking-card"><p class="eyebrow">MAKE IT YOUR PLAN</p><div class="booking-price"><strong>${money(ride.price_per_seat)}</strong><span>per seat</span></div><div class="booking-available">${available} ${available === 1 ? 'seat' : 'seats'} still available</div><form id="bookForm" class="stack-form"><label class="form-field">Seats<select name="seats" ${available < 1 ? 'disabled' : ''}>${options || '<option value="0">No seats available</option>'}</select></label><label class="form-field">Pay your way<select name="paymentMethod"><option value="cash">Cash to the driver</option><option value="direct">Direct payment</option></select></label><div class="booking-total"><span>Total for your seats</span><strong id="bookingTotal">${money(ride.price_per_seat)}</strong></div><button class="button button-primary button-wide" type="submit" ${available < 1 ? 'disabled' : ''}>${available ? 'Book this ride' : 'Fully booked'} <span>→</span></button></form><p class="payment-note">Payment is arranged directly with your driver. GoTogether doesn’t process payments.</p></aside>
  </div>`;
  const form = $('bookForm');
  form.elements.seats.addEventListener('change', () => $('bookingTotal').textContent = money(Number(ride.price_per_seat) * Number(form.elements.seats.value)));
  form.addEventListener('submit', bookCurrentRide);
}

async function bookCurrentRide(event) {
  event.preventDefault();
  if (!user) { showScreen('auth'); notify('Log in with a passenger account to book this ride.'); return; }
  if (user.role !== 'passenger') { notify('Bookings are available to passenger accounts.'); return; }
  if (!currentRide) return;
  const form = new FormData(event.currentTarget);
  const seats = Number(form.get('seats'));
  const paymentMethod = form.get('paymentMethod');
  const submit = event.currentTarget.querySelector('[type="submit"]');
  submit.disabled = true;
  submit.innerHTML = 'Confirming…';
  try {
    const result = await api('/bookings', {method:'POST', body:JSON.stringify({rideId:Number(currentRide.id), seats, paymentMethod})});
    showConfirmation(result, currentRide, seats);
  } catch (error) {
    notify(error.message, 'error');
    submit.disabled = false;
    submit.innerHTML = 'Book this ride <span>→</span>';
  }
}

function showConfirmation(result, ride, seats) {
  const total = result.totalPrice ?? Number(ride.price_per_seat) * seats;
  $('confirmationContent').innerHTML = `<div class="confirmation-card"><div class="confirmation-check">✓</div><p class="eyebrow">ALL SET, ${esc((user?.name || 'TRAVELLER').split(' ')[0].toUpperCase())}</p><h1 id="confirmationTitle">You’re going<br><em>together.</em></h1><p class="confirmation-copy">Your seat is reserved. The journey feels closer already.</p><div class="confirmation-ticket"><div class="ticket-route"><div><small>FROM</small><b>${esc(ride.origin)}</b></div><span>→</span><div><small>TO</small><b>${esc(ride.destination)}</b></div></div><div class="ticket-divider"></div><div class="ticket-meta"><span>${esc(fmtDate(ride.departure_at))}</span><span>${seats} ${seats === 1 ? 'seat' : 'seats'} · ${money(total)}</span></div><div class="ticket-id">BOOKING #${Number(result.bookingId)}</div></div><p class="payment-note">Remember: payment is arranged directly with your driver.</p><div class="confirmation-actions"><button class="button button-primary" data-screen="trips">See my trips <span>→</span></button><button class="button button-outline" data-screen="home">Back to home</button></div></div>`;
  showScreen('confirmation');
}

function emptyTripState() {
  if (!user) return `<div class="empty-state"><span class="empty-icon">⌑</span><h3>Sign in to see your trips</h3><p>Your confirmed bookings will be waiting here.</p><button class="button button-primary" data-screen="auth">Log in to continue</button></div>`;
  return `<div class="empty-state"><span class="empty-icon">⌑</span><h3>Your next trip starts here</h3><p>Find a ride and turn your plans into a shared journey.</p><button class="button button-primary" data-screen="home">Find a ride <span>→</span></button></div>`;
}

async function loadTrips() {
  if (!user) { tripItems = []; $('bookings').innerHTML = emptyTripState(); return; }
  $('bookings').innerHTML = '<div class="loading-card">Gathering your trips…</div>';
  try {
    const data = await api('/bookings/my');
    tripItems = Array.isArray(data.bookings) ? data.bookings : [];
    renderTrips();
  } catch (error) {
    $('bookings').innerHTML = `<div class="empty-state"><h3>We couldn’t load your trips</h3><p>${esc(error.message)}</p><button class="button button-outline" id="refreshTripsInline">Try again</button></div>`;
  }
}

function renderTrips() {
  const now = Date.now();
  let items = tripItems;
  if (tripFilter === 'upcoming') items = items.filter(item => item.status === 'confirmed' && new Date(item.departure_at).getTime() >= now);
  if (tripFilter === 'past') items = items.filter(item => item.status === 'cancelled' || new Date(item.departure_at).getTime() < now);
  if (!items.length) { $('bookings').innerHTML = emptyTripState(); return; }
  $('bookings').innerHTML = items.map(item => {
    const date = new Date(item.departure_at);
    const past = !Number.isNaN(date.getTime()) && date.getTime() < now;
    const status = String(item.status || 'confirmed');
    return `<article class="trip-card"><div class="trip-date-tile"><span>${esc(Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-IN',{month:'short'}).toUpperCase())}</span><b>${esc(Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-IN',{day:'2-digit'}))}</b><small>${esc(Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-IN',{weekday:'short'}))}</small></div><div class="trip-body"><div class="trip-header"><div><div class="trip-route-title">${esc(item.origin)} <span>→</span> ${esc(item.destination)}</div><div class="trip-date-text">${esc(fmtDate(item.departure_at))}</div></div><span class="status-pill ${status === 'confirmed' ? 'status-positive' : 'status-muted'}">${esc(status)}</span></div><div class="trip-footer"><span>${Number(item.seats)} ${Number(item.seats) === 1 ? 'seat' : 'seats'} · ${money(item.total_price)} · ${esc(item.payment_method || 'direct')}</span><span>Driver ${esc(item.driver_name || 'GoTogether member')}</span></div>${status === 'confirmed' && !past ? `<button class="text-button cancel-button" data-action="cancel" data-booking-id="${Number(item.id)}">Cancel booking</button>` : ''}</div></article>`;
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
  $('loginTab').classList.toggle('active', !register);
  $('registerTab').classList.toggle('active', register);
  $('nameWrap').classList.toggle('hidden', !register);
  $('roleWrap').classList.toggle('hidden', !register);
  $('authTitle').textContent = register ? 'Let’s get going.' : 'Good to see you.';
  $('authHint').textContent = register ? 'Create an account and find your next shared journey.' : 'Log in and pick up where your journey left off.';
  $('authSubmit').innerHTML = `${register ? 'Create my account' : 'Log in'} <span>→</span>`;
  $('authForm').elements.password.autocomplete = register ? 'new-password' : 'current-password';
}

async function submitAuth(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const values = Object.fromEntries(new FormData(form));
  const body = {email:values.email, password:values.password};
  if (authMode === 'register') { body.name = values.name; body.role = values.role; }
  const button = $('authSubmit');
  button.disabled = true;
  button.textContent = authMode === 'register' ? 'Creating your account…' : 'Logging you in…';
  try {
    const result = await api(`/auth/${authMode === 'login' ? 'login' : 'register'}`, {method:'POST', body:JSON.stringify(body)});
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
    $('authSubmit').innerHTML = `${authMode === 'register' ? 'Create my account' : 'Log in'} <span>→</span>`;
  }
}

function setDriverForm(profile) {
  const form = $('driverForm');
  if (profile) {
    const fields = {phone:'phone',licenseNumber:'license_number',vehicleMake:'vehicle_make',vehicleModel:'vehicle_model',vehiclePlate:'vehicle_plate'};
    Object.entries(fields).forEach(([field, key]) => { if (profile[key] != null) form.elements[field].value = profile[key]; });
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
  const form = Object.fromEntries(new FormData(event.currentTarget));
  try {
    const result = await api('/drivers/profile', {method:'POST', body:JSON.stringify(form)});
    notify(result.message || 'Driver profile submitted for review.', 'success');
    await loadDriverProfile();
  } catch (error) { notify(error.message, 'error'); }
}

async function submitRide(event) {
  event.preventDefault();
  if (user?.role !== 'driver') { notify('Log in with a driver account to offer a ride.', 'error'); return; }
  const values = Object.fromEntries(new FormData(event.currentTarget));
  values.departureAt = new Date(values.departureAt).toISOString();
  values.seatsTotal = Number(values.seatsTotal);
  values.pricePerSeat = Number(values.pricePerSeat);
  try {
    const result = await api('/rides', {method:'POST', body:JSON.stringify(values)});
    notify(`Ride #${result.id} is published.`, 'success');
    event.currentTarget.reset();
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
    const [overview, drivers, rides, bookings] = await Promise.all([
      api('/admin/overview'), api('/admin/drivers?status=pending'), api('/admin/rides'), api('/admin/bookings')
    ]);
    $('adminContent').innerHTML = `<div class="admin-stat-grid"><article><span>Community</span><strong>${Number(overview.users) || 0}</strong><small>members</small></article><article><span>On the road</span><strong>${Number(overview.rides) || 0}</strong><small>rides</small></article><article><span>Shared seats</span><strong>${Number(overview.bookings) || 0}</strong><small>bookings</small></article><article><span>Needs review</span><strong>${Number(overview.pendingDrivers) || 0}</strong><small>driver profiles</small></article></div><div class="admin-sections"><section class="panel-card"><div class="card-heading"><div><p class="eyebrow">READY FOR REVIEW</p><h2>Driver profiles</h2></div><span class="status-pill">${drivers.drivers.length} pending</span></div><div id="pendingDrivers">${drivers.drivers.length ? drivers.drivers.map(renderAdminDriver).join('') : '<p class="muted">No driver profiles are waiting for review.</p>'}</div></section><section class="panel-card"><p class="eyebrow">THE COMMUNITY</p><h2>Recent rides</h2><div class="admin-list">${(rides.rides || []).slice(0,20).map(r => `<div class="admin-row"><b>${esc(r.origin)} <span>→</span> ${esc(r.destination)}</b><small>${esc(r.driver_name)} · ${esc(r.status)}</small></div>`).join('') || '<p class="muted">No rides yet.</p>'}</div></section><section class="panel-card"><p class="eyebrow">SEATS SHARED</p><h2>Recent bookings</h2><div class="admin-list">${(bookings.bookings || []).slice(0,20).map(b => `<div class="admin-row"><b>#${Number(b.id)} · ${esc(b.passenger_name || 'Passenger')}</b><small>${esc(b.origin)} <span>→</span> ${esc(b.destination)} · ${esc(b.status)} · ${money(b.total_price)}</small></div>`).join('') || '<p class="muted">No bookings yet.</p>'}</div></section></div>`;
  } catch (error) {
    $('adminContent').innerHTML = `<div class="empty-state"><h3>The dashboard couldn’t load</h3><p>${esc(error.message)}</p><button class="button button-outline" id="retryAdmin">Try again</button></div>`;
  }
}

function renderAdminDriver(driver) {
  const name = `${driver.vehicle_make || ''} ${driver.vehicle_model || ''}`.trim() || 'Vehicle details not added';
  return `<article class="admin-driver"><div class="avatar avatar-small">${esc((driver.name || 'G').trim().charAt(0).toUpperCase())}</div><div class="admin-driver-info"><b>${esc(driver.name)}</b><small>${esc(driver.email)}</small><p>${esc(name)} · ${esc(driver.vehicle_plate || 'Registration not added')}</p><small>Licence: ${esc(driver.license_number || 'Not provided')}</small></div><div class="admin-driver-actions"><button class="button button-primary button-small" data-action="verify" data-driver-id="${Number(driver.id)}" data-status="verified">Verify</button><button class="button button-outline button-small" data-action="verify" data-driver-id="${Number(driver.id)}" data-status="rejected">Reject</button></div></article>`;
}

async function verifyDriver(id, status) {
  const reviewNotes = window.prompt('Review note (optional):', '') || '';
  try {
    await api(`/admin/drivers/${Number(id)}/verify`, {method:'POST', body:JSON.stringify({status, reviewNotes})});
    notify(`Driver profile ${status}.`, 'success');
    loadAdmin();
  } catch (error) { notify(error.message, 'error'); }
}

async function cancelBooking(id) {
  if (!window.confirm('Cancel this booking?')) return;
  try {
    const result = await api(`/bookings/${Number(id)}/cancel`, {method:'POST', body:'{}'});
    notify(result.message || 'Booking cancelled.', 'success');
    loadTrips();
  } catch (error) { notify(error.message, 'error'); }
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
  const screenButton = event.target.closest('[data-screen]');
  if (screenButton) { event.preventDefault(); showScreen(screenButton.dataset.screen); return; }
  const detailsButton = event.target.closest('[data-action="details"]');
  if (detailsButton) { openRide(detailsButton.dataset.rideId); return; }
  const verifyButton = event.target.closest('[data-action="verify"]');
  if (verifyButton) { verifyDriver(verifyButton.dataset.driverId, verifyButton.dataset.status); return; }
  const cancelButton = event.target.closest('[data-action="cancel"]');
  if (cancelButton) { cancelBooking(cancelButton.dataset.bookingId); return; }
  const destination = event.target.closest('[data-from][data-to]');
  if (destination) {
    $('searchForm').elements.origin.value = destination.dataset.from;
    $('searchForm').elements.destination.value = destination.dataset.to;
    syncSearchForms($('searchForm'));
    searchRides();
    return;
  }
  if (event.target.closest('#retrySearch')) searchRides();
  if (event.target.closest('#retryAdmin')) loadAdmin();
  if (event.target.closest('#refreshTripsInline')) loadTrips();
});

$('headerAuth').addEventListener('click', () => showScreen(user ? 'profile' : 'auth'));
$('searchForm').addEventListener('submit', searchRides);
$('quickSearchForm').addEventListener('submit', searchRides);
$('editSearch').addEventListener('click', () => { showScreen('home'); $('searchForm').elements.origin.focus(); });
$('authForm').addEventListener('submit', submitAuth);
$('loginTab').addEventListener('click', () => setAuthMode('login'));
$('registerTab').addEventListener('click', () => setAuthMode('register'));
$('driverForm').addEventListener('submit', submitDriverProfile);
$('rideForm').addEventListener('submit', submitRide);
$('refreshTrips').addEventListener('click', loadTrips);
$('loadAdmin').addEventListener('click', loadAdmin);
document.querySelectorAll('[data-trip-filter]').forEach(button => button.addEventListener('click', () => {
  tripFilter = button.dataset.tripFilter;
  document.querySelectorAll('[data-trip-filter]').forEach(tab => tab.classList.toggle('active', tab === button));
  renderTrips();
}));

setAuthMode('login');
setAccount();
setDateMinimums();
validateSession();
setTimeout(() => $('splash').classList.add('splash-hidden'), 720);
