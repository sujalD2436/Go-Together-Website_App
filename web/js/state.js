export const API_BASE = window.GOTOGETHER_API_BASE || (
  ['localhost', '127.0.0.1'].includes(window.location.hostname) && window.location.port === '8080'
    ? 'http://localhost:4000/api' : `${window.location.origin}/api`
);

/** @param {string} id @returns {any} */
export const $ = (id) => document.getElementById(id);

export const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));

export const money = (value) => `₹${Number(value || 0).toLocaleString('en-IN')}`;

export function fmtDate(value, options = {}) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value || 'Time TBC')
    : date.toLocaleString('en-IN', {
        weekday: options.weekday || 'short',
        day: 'numeric',
        month: 'short',
        ...(options.time === false ? {} : { hour: 'numeric', minute: '2-digit' }),
      });
}

export function fmtTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'TBC' : date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}

export function fmtDuration(mins) {
  const m = Math.max(0, Number(mins || 0));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return h > 0 ? `${h}h ${rem}m` : `${rem}m`;
}

export const CHATTINESS_MAP = {
  bla: { label: 'Bla · Quiet ride', short: 'Quiet' },
  blabla: { label: 'BlaBla · Love to chat', short: 'Chatty' },
  blablabla: { label: 'BlaBlaBla · Chatterbox!', short: 'Chatterbox' },
};

export const RATING_LABELS = {
  5: 'Outstanding',
  4: 'Very Good',
  3: 'Good',
  2: 'Disappointing',
  1: 'Very Disappointing',
};

function readUser() {
  try {
    return JSON.parse(localStorage.getItem('gt_user') || 'null');
  } catch {
    return null;
  }
}

export const state = {
  token: localStorage.getItem('gt_token') || '',
  user: readUser(),
  activeScreen: 'home',
  currentRide: null,
  tripView: 'booked',
  tripFilter: 'all',
  profileTab: 'overview',
  eventSource: null,
  unreadCount: 0,
};

let toastTimer;
export function notify(message, kind = 'info') {
  const toast = $('toast');
  toast.textContent = message;
  toast.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3800);
}

export async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...options, headers });
  } catch {
    const error = new Error('Could not connect to GoTogether. Please check your connection and try again.');
    error.networkError = true;
    throw error;
  }
  const data = await response.json().catch(() => ({ error: 'Unreadable server response.' }));
  if (!response.ok) {
    const error = new Error(data.error || 'Request could not be completed.');
    error.status = response.status;
    throw error;
  }
  return data;
}

export function saveSession(token, user) {
  state.token = token;
  state.user = user;
  localStorage.setItem('gt_token', token);
  localStorage.setItem('gt_user', JSON.stringify(user));
}

export function clearSession() {
  state.token = '';
  state.user = null;
  localStorage.removeItem('gt_token');
  localStorage.removeItem('gt_user');
  if (state.eventSource) {
    state.eventSource.close();
    state.eventSource = null;
  }
}

export function openModal(title, htmlContent) {
  const root = $('modalRoot');
  root.innerHTML = `<div class="modal-backdrop" id="activeModal">
    <div class="modal-card" role="dialog" aria-modal="true">
      <div class="modal-head"><h3>${esc(title)}</h3><button class="close-btn" id="closeModalBtn" aria-label="Close">✕</button></div>
      <div id="modalBody">${htmlContent}</div>
    </div>
  </div>`;
  $('closeModalBtn').addEventListener('click', closeModal);
  $('activeModal').addEventListener('click', (e) => {
    if (e.target.id === 'activeModal') closeModal();
  });
  return $('modalBody');
}

export function closeModal() {
  $('modalRoot').innerHTML = '';
}
