/**
 * Tanaad College Management System - Frontend Application
 * Center of Leading IT & Technology
 * Login gate + JWT auth on every API call. All API/user values are escaped
 * before being inserted into HTML.
 */
'use strict';

const AUTH_KEY = 'tanaad_auth_v1';
const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const PAYMENT_METHODS = ['Cash', 'Zaad', 'E-Dahab', 'Bank Transfer', 'Card', 'Other'];

// ---------------------------------------------------------------- utilities
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}
function num(value) { const n = Number(value); return Number.isFinite(n) ? n : 0; }
function money(value) { return '$' + num(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function titleCase(value) { return String(value ?? '').toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/\b(Ict|A\+|Ms)\b/g, m => m.toUpperCase()); }
function plural(count, singular, pluralForm) { return `${count} ${num(count) === 1 ? singular : (pluralForm || singular + 's')}`; }
function initials(name) { return String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?'; }
function fmtDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}
function fmtDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function dateInputValue(value) {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}
function todayInput() { return new Date().toISOString().slice(0, 10); }
function badge(text, tone) {
  if (text === null || text === undefined || text === '' || num(text) === 0 && /^0+$/.test(String(text).trim())) return '';
  const tones = { green: 'success', success: 'success', red: 'danger', danger: 'danger',
    amber: 'warning', warning: 'warning', blue: 'info', info: 'info', slate: 'neutral', neutral: 'neutral' };
  return `<span class="badge badge-${tones[tone] || 'neutral'}">${esc(text)}</span>`;
}
function statusBadge(status) {
  const s = String(status || '');
  if (['Active', 'Available', 'Paid', 'Open', 'Present'].includes(s)) return badge(s, 'green');
  if (['Partial', 'Suspended', 'Maintenance', 'Late'].includes(s)) return badge(s, 'amber');
  if (['Dropped', 'Inactive', 'Unpaid', 'Unavailable', 'Voided', 'Revoked', 'Failed', 'Missing', 'Absent', 'Overdue'].includes(s)) return badge(s, 'red');
  if (['Completed', 'Passed', 'Excused'].includes(s)) return badge(s, 'blue');
  return badge(s || '—', 'slate');
}
function emptyState(icon, title, hint, actionHtml = '') {
  return `<div class="card text-center" style="padding:32px 16px">
    <div class="avatar" style="width:48px;height:48px;font-size:20px"><i class="fa-solid ${icon}"></i></div>
    <p class="mt-3 font-semibold" style="color:var(--text)">${esc(title)}</p>
    <p class="text-sm mt-1" style="color:var(--text-2)">${esc(hint)}</p>${actionHtml}</div>`;
}
function skeletonRows(count = 5) {
  return `<div class="card" aria-busy="true" aria-label="Loading">${Array.from({ length: count }, () =>
    '<div class="skeleton" style="height:20px;margin:12px 0"></div>').join('')}</div>`;
}
function errorState(message, retryOnclick = 'retryLoad()') {
  return `<div class="card" role="alert"><p class="font-semibold" style="color:var(--danger)">Could not load this list</p>
    <p class="text-sm mt-1" style="color:var(--text-2)">${esc(message)}</p>
    <div class="mt-3">${btn('Retry', retryOnclick, 'secondary')}</div></div>`;
}
function refreshIcons() {
  // createIcons scans the whole DOM; only pay that cost when an
  // unconverted <i data-lucide> actually exists.
  if (window.lucide && document.querySelector('i[data-lucide]')) lucide.createIcons();
}

// ------------------------------------------------------------------- session
function getSession() {
  try { return JSON.parse(localStorage.getItem(AUTH_KEY) || 'null'); } catch { return null; }
}
function saveSession(data) { localStorage.setItem(AUTH_KEY, JSON.stringify(data)); }
function clearSession() { localStorage.removeItem(AUTH_KEY); }
function getToken() { return getSession()?.token || null; }
// Auth boot gate: body starts auth-pending (shell hidden in CSS) and only
// becomes auth-authenticated after the session is validated, so a refresh
// can never flash the dashboard/sidebar over the login form.
function setAuthState(stateName) {
  document.body.classList.remove('auth-pending', 'auth-login', 'auth-authenticated');
  document.body.classList.add('auth-' + stateName);
}
function tokenExpired(token) {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return !payload.exp || payload.exp * 1000 <= Date.now();
  } catch { return true; }
}
function currentUser() { return getSession() || {}; }
function isManager() { return currentUser().role === 'Manager'; }
function isAllBranches() {
  const u = currentUser();
  return u.isManager === true || (u.isManager === undefined && u.role === 'Manager');
}
function roleLabel(role) { return role === 'Manager' ? 'Manager' : (role || '—'); }
function branchNameById(id) {
  return (state.branches || []).find(b => b.id === num(id))?.name || '';
}
function branchOptions(sharedLabel) {
  const opts = [];
  if (sharedLabel !== null) opts.push({ value: '', label: sharedLabel || 'Shared / all branches' });
  (state.branches || []).filter(b => b.isActive !== false)
    .forEach(b => opts.push({ value: b.id, label: b.name }));
  return opts;
}
function branchBadge(branchName) {
  return branchName ? badge(branchName, 'blue') : '';
}
function formatFeeMonth(value) {
  if (!value) return '—';
  const m = String(value).match(/^(\d{4})-(\d{2})/);
  if (!m) return String(value);
  const d = new Date(num(m[1]), num(m[2]) - 1, 1);
  return d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
}
function missingChips(missingMonths) {
  const list = missingMonths || [];
  if (!list.length) return '<span class="text-xs" style="color:var(--text-3)">None</span>';
  return `<span class="flex flex-wrap gap-1">${list.map(m => badge(`${m.label || m.monthLabel || formatFeeMonth(m.month)} ${money(m.balance)}`, 'danger')).join('')}</span>`;
}

async function api(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  const token = getToken();
  if (token) headers.Authorization = 'Bearer ' + token;
  if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(url, { ...options, headers });
  } catch {
    throw new Error('Cannot reach the server. Check your connection and try again.');
  }
  if (res.status === 401 && !url.includes('/api/auth/login')) {
    clearSession();
    showLoginPage('Your session has expired. Please sign in again.');
    throw new Error('Session expired.');
  }
  const text = await res.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { data = null; } }
  if (!res.ok) {
    let message = data?.message || `Request failed (${res.status}).`;
    if (data?.errors) {
      const details = Object.values(data.errors).flat().join(' ');
      if (details) message = details;
    }
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }
  return data;
}
function apiJson(url, method, body) {
  return api(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
}

// --------------------------------------------------------------------- toast
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const colors = { success: 'bg-emerald-600', error: 'bg-rose-600', info: 'bg-blue-700' };
  const el = document.createElement('div');
  el.className = `${colors[type] || colors.info} text-white text-sm font-semibold px-4 py-3 rounded-2xl shadow-xl pointer-events-auto`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4500);
}

// --------------------------------------------------------------------- login
function showLoginPage(errorMsg = '') {
  setAuthState('login');
  document.getElementById('sidebar')?.classList.remove('mobile-open');
  document.getElementById('sidebar-backdrop')?.classList.add('hidden');
  // Idempotent: parallel 401s / hash changes must not recreate the form
  // and wipe credentials the user is typing.
  const existing = document.getElementById('login-overlay');
  if (existing) {
    if (errorMsg) {
      const errorEl = existing.querySelector('#login-error-msg');
      errorEl.textContent = errorMsg;
      errorEl.classList.remove('hidden');
    }
    return;
  }
  const overlay = document.createElement('div');
  overlay.id = 'login-overlay';
  overlay.className = 'login-overlay';
  overlay.innerHTML = `
    <div class="login-panel">
      <div class="login-visual" aria-hidden="true">
        <img src="/images/login-graduates-2026.jpg" alt="">
        <div class="login-visual-shade"></div>
        <div class="login-visual-caption"><span>Classes of 2026</span><strong>Tanaad graduates</strong><small>Center of Leading IT &amp; Technology</small></div>
      </div>
    <div class="login-card">
      <div class="login-head">
        <img src="/images/tanaad-logo.jpg" alt="Tanaad College" class="login-logo">
        <h1 class="login-title">Sign in to Tanaad College</h1>
        <p class="login-subtitle">Center of Leading IT &amp; Technology</p>
      </div>
      <form id="login-form" class="login-form" novalidate>
        ${field('Username', `<span class="login-input-wrap"><i class="fa-regular fa-user login-input-icon" aria-hidden="true"></i>${textInput('username', '', 'autocomplete="username" required placeholder="Enter your username"', { id: 'login-username' })}</span>`)}
        ${field('Password', `<span class="login-input-wrap"><i class="fa-solid fa-lock login-input-icon" aria-hidden="true"></i>${textInput('password', '', 'autocomplete="current-password" required placeholder="Enter your password"', { type: 'password', id: 'login-password' })}
          <button type="button" id="toggle-password" aria-label="Show or hide password" class="login-eye-btn"><i class="fa-regular fa-eye" aria-hidden="true"></i></button></span>`)}
        <p id="login-error-msg" role="alert" class="login-error${errorMsg ? '' : ' hidden'}"></p>
        <button id="login-submit" type="submit" class="btn btn-primary login-submit">Sign In</button>
      </form>
      <p class="login-footer"><i class="fa-solid fa-shield-halved" aria-hidden="true"></i> Authorised users only</p>
    </div>
    </div>`;
  document.body.appendChild(overlay);
  const errorEl = overlay.querySelector('#login-error-msg');
  if (errorMsg) errorEl.textContent = errorMsg;
  overlay.querySelector('#toggle-password').addEventListener('click', () => {
    const input = overlay.querySelector('#login-password');
    input.type = input.type === 'password' ? 'text' : 'password';
  });
  overlay.querySelector('#login-form').addEventListener('submit', handleLogin);
  overlay.querySelector('#login-username').focus();
}

async function handleLogin(event) {
  event.preventDefault();
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;
  const errorEl = document.getElementById('login-error-msg');
  const submit = document.getElementById('login-submit');
  errorEl.classList.add('hidden');
  submit.disabled = true;
  submit.innerHTML = '<span class="fk-spinner" aria-hidden="true"></span> Signing in…';
  try {
    const data = await apiJson('/api/auth/login', 'POST', { username, password });
    saveSession({
      token: data.token, userId: data.userId ?? data.user?.id, username: data.username ?? data.user?.username,
      fullName: data.fullName ?? data.user?.fullName, role: data.role ?? data.user?.role,
      branchId: data.branchId ?? data.user?.branchId ?? null,
      branchName: data.branchName ?? data.user?.branchName ?? null,
      isManager: data.isManager ?? data.user?.isManager
    });
    document.getElementById('login-overlay')?.remove();
    setAuthState('pending');
    await initApp();
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.classList.remove('hidden');
  } finally {
    submit.disabled = false;
    submit.textContent = 'Sign In';
  }
}

async function logout() {
  try { await apiJson('/api/auth/logout', 'POST'); } catch { /* token may already be invalid */ }
  clearSession();
  resetState();
  closeModal();
  closeReceiptModal();
  showLoginPage();
}

// --------------------------------------------------------------------- state
const state = {
  dashboard: null, students: [], courses: [], categories: [], intakes: [],
  branches: [], rooms: [], instructors: [], sections: [], slots: [], timetable: null,
  payments: [], exams: [], examResults: [], certificates: [], enrollments: [], users: [],
  gradeScales: [], feeStructures: [], reports: null, loadErrors: [],
  monthlyLedgers: [], monthlyCashMonth: null, attendanceSections: [], attendanceGrid: null,
  // Server-paged lists (Students / Payments ledger): one page at a
  // time from the API. state.students/state.payments mirror the
  // current page rows (copies) so row actions keep working.
  studentPage: { data: [], total: 0, page: 1, totalPages: 0, limit: 25, loaded: false, loading: false, error: '' },
  paymentPage: { data: [], total: 0, page: 1, totalPages: 0, limit: 25, loaded: false, loading: false, error: '', summary: null }
};
const ui = {
  studentSearch: '', studentStatus: '',
  paymentSearch: '', paymentMethod: '', examSearch: '', examTab: 'diploma',
  examBatch: '', examTime: '', examExpanded: {}, certificateSearch: '',
  intakeYear: '', timetableDay: '', courseSearch: '', reportTab: 'revenue-course',
  monthlySearch: '', monthlyCourse: '', monthlyIntake: '', monthlyMonth: '', monthlyMissingOnly: false,
  paymentCourse: '', paymentIntake: '', paymentMonth: '',
  attendanceDate: '', attendanceSectionId: '', attendanceMode: 'week',
  enrollmentChecked: {}, bulkTargetIntake: '', bulkTargetSection: '', visibleEnrollmentIds: [],
  bulkAssignTimeSlotId: '', profileAssignTime: {}, visibleNoTimeEnrollmentIds: [],
  classSearch: '', intakeScope: '', studentCourse: '', studentIntake: '',
  studentPayment: '', studentBranch: '', studentMonth: '', studentMonthStatus: '', paymentTab: 'ledger', paymentFrom: '', paymentTo: '',
  attendanceView: 'roster'
};
function resetState() {
  for (const key of Object.keys(state)) {
    state[key] = Array.isArray(state[key]) ? [] : null;
  }
  state.loadErrors = [];
  state.studentPage = { data: [], total: 0, page: 1, totalPages: 0, limit: 25, loaded: false, loading: false, error: '' };
  state.paymentPage = { data: [], total: 0, page: 1, totalPages: 0, limit: 25, loaded: false, loading: false, error: '', summary: null };
  state.monthlyLedgers = [];
  state.monthlyCashMonth = null;
}

let appInitialized = false;
async function initApp() {
  // Only reached with a validated session (boot /me check or fresh login).
  setAuthState('authenticated');
  const user = currentUser();
  document.getElementById('sidebar-user-name').textContent = user.fullName || user.username || 'User';
  document.getElementById('sidebar-user-role').textContent = roleLabel(user.role) + (user.branchName ? ' · ' + user.branchName : '');
  document.getElementById('nav-users').style.display = isManager() ? '' : 'none';
  document.getElementById('topbar-avatar').textContent = initials(user.fullName || user.username || 'User');
  syncBottomNav();
  if (localStorage.getItem('tanaad_sidebar_collapsed') === '1' && window.innerWidth >= 768) {
    document.getElementById('sidebar').classList.add('sidebar-collapsed');
  }
  if (!appInitialized) {
    // Clean URLs: Back/Forward fire popstate; sidebar links are real
    // /view hrefs intercepted for pushState navigation (no reload).
    window.addEventListener('popstate', renderCurrentView);
    document.addEventListener('click', event => {
      const link = event.target.closest?.('a.nav-link');
      if (!link || event.metaKey || event.ctrlKey || event.shiftKey ||
          event.altKey || event.button !== 0) return;
      const view = link.id.replace('nav-', '');
      if (!VIEWS[view]) return;
      event.preventDefault();
      navigate(view);
    });
    appInitialized = true;
  }
  renderLoading();
  await loadKeys(CORE_KEYS);
  renderCurrentView();
  startDeferredLoad();
}

function renderLoading() {
  document.getElementById('main-view').innerHTML = skeletonRows(6);
}

// Data loading is split so first paint does not wait for every endpoint:
// CORE_KEYS render the dashboard and the quick-add forms; the rest load
// in the background and views that need them wait via VIEW_NEEDS.
const ENDPOINTS = {
  dashboard: '/api/dashboard',
  courses: '/api/courses?includeInactive=true', categories: '/api/courses/categories',
  intakes: '/api/intakes', branches: '/api/branches', rooms: '/api/rooms',
  instructors: '/api/instructors', sections: '/api/classsections',
  slots: '/api/timetable/slots', timetable: '/api/timetable',
  exams: '/api/exams',
  examResults: '/api/exams/student-results', certificates: '/api/certificates',
  enrollments: '/api/enrollments', users: '/api/users',
  gradeScales: '/api/settings/grade-scales',
  feeStructures: '/api/settings/fee-structures'
};
// Students and Payments are server-paged (fetchStudentPage /
// fetchPaymentPage below), so they are not bulk-loaded here.
const CORE_KEYS = ['dashboard', 'courses', 'categories',
  'intakes', 'branches', 'sections', 'enrollments'];
const DEFERRED_KEYS = ['rooms', 'instructors', 'slots', 'timetable',
  'exams', 'examResults', 'certificates',
  'gradeScales', 'feeStructures'];
const VIEW_NEEDS = {
  classes: ['rooms', 'instructors', 'slots', 'timetable'],
  timetable: ['timetable', 'rooms', 'instructors', 'slots'],
  exams: ['exams', 'examResults', 'gradeScales'],
  certificates: ['certificates'],
  rooms: ['rooms', 'instructors', 'slots'],
  users: ['users'],
  settings: ['gradeScales', 'feeStructures']
};
const loadedKeys = new Set();
let deferredPromise = null;

async function loadKeys(keys) {
  const wanted = keys.filter(key =>
    key !== 'students' && key !== 'payments' &&
    (key !== 'users' || isManager()));
  const results = await Promise.allSettled(wanted.map(key => api(ENDPOINTS[key])));
  results.forEach((result, i) => {
    const key = wanted[i];
    loadedKeys.add(key);
    state.loadErrors = state.loadErrors.filter(e => !e.startsWith(key + ': '));
    if (result.status === 'fulfilled') {
      state[key] = result.value;
    } else if (result.reason?.message !== 'Session expired.') {
      state.loadErrors.push(`${key}: ${result.reason?.message || 'failed to load'}`);
    }
  });
  renderIntakeScope();
}

function startDeferredLoad() {
  if (deferredPromise) return deferredPromise;
  const keys = isManager() ? [...DEFERRED_KEYS, 'users'] : DEFERRED_KEYS;
  deferredPromise = loadKeys(keys).finally(() => { deferredPromise = null; });
  return deferredPromise;
}

async function loadAllData() {
  await loadKeys(CORE_KEYS);
  await startDeferredLoad();
}

async function reload(keys) {
  await Promise.all(keys.map(async key => {
    try {
      // Paged lists refetch the current page with current filters
      // (totals/summary refresh; an emptied last page steps back).
      if (key === 'students') { await fetchStudentPage({ render: false }); return; }
      if (key === 'payments') { await fetchPaymentPage({ render: false }); return; }
      state[key] = await api(ENDPOINTS[key]);
      loadedKeys.add(key);
    } catch (err) { showToast(err.message, 'error'); }
  }));
  renderIntakeScope();
}

// ------------------------------------------------- server-paged lists
// Students and the Payments ledger fetch one page at a time:
// { data, total, page, totalPages, limit } (+ summary for payments).
// Filter/search changes reset to page 1; search is debounced 300ms;
// sequence guards drop stale responses.
let studentPageSeq = 0;
let paymentPageSeq = 0;
let studentSearchTimer = null;
let paymentSearchTimer = null;

function studentPageQuery() {
  const params = new URLSearchParams();
  params.set('page', state.studentPage.page);
  params.set('limit', state.studentPage.limit);
  if (ui.studentSearch.trim()) params.set('search', ui.studentSearch.trim());
  if (ui.studentStatus) params.set('status', ui.studentStatus);
  const f = parseCourseComponentFilter(ui.studentCourse);
  if (f.courseId) params.set('courseId', f.courseId);
  if (f.moduleId) params.set('moduleId', f.moduleId);
  if (ui.studentIntake) params.set('intakeId', ui.studentIntake);
  if (ui.studentBranch) params.set('branchId', ui.studentBranch);
  if (ui.studentPayment) params.set('paymentStatus', ui.studentPayment);
  if (ui.studentMonth) params.set('month', ui.studentMonth);
  if (ui.studentMonthStatus) params.set('monthStatus', ui.studentMonthStatus);
  return '/api/students?' + params.toString();
}
function paymentPageQuery() {
  const params = new URLSearchParams();
  params.set('page', state.paymentPage.page);
  params.set('limit', state.paymentPage.limit);
  if (ui.paymentSearch.trim()) params.set('search', ui.paymentSearch.trim());
  if (ui.paymentMethod) params.set('method', ui.paymentMethod);
  const f = parseCourseComponentFilter(ui.paymentCourse);
  if (f.courseId) params.set('courseId', f.courseId);
  if (f.moduleId) params.set('moduleId', f.moduleId);
  if (ui.paymentMonth) params.set('month', ui.paymentMonth);
  if (ui.paymentIntake) params.set('intakeId', ui.paymentIntake);
  if (ui.paymentFrom) params.set('from', ui.paymentFrom);
  if (ui.paymentTo) params.set('to', ui.paymentTo);
  return '/api/payments?' + params.toString();
}
async function fetchStudentPage(options = {}) {
  const seq = ++studentPageSeq;
  state.studentPage.loading = true;
  try {
    const result = await api(studentPageQuery());
    if (seq !== studentPageSeq) return;
    const data = Array.isArray(result?.data) ? result.data : [];
    state.studentPage.data = data;
    state.studentPage.total = num(result?.total);
    state.studentPage.page = num(result?.page) || state.studentPage.page;
    state.studentPage.totalPages = num(result?.totalPages);
    state.studentPage.limit = num(result?.limit) || state.studentPage.limit;
    state.studentPage.error = '';
    state.students = [...data];
    // Page emptied by a delete/filter: step back one page.
    if (!data.length && state.studentPage.total > 0 && state.studentPage.page > 1) {
      state.studentPage.page -= 1;
      state.studentPage.loading = false;
      await fetchStudentPage(options);
      return;
    }
    state.studentPage.loaded = true;
  } catch (err) {
    if (seq !== studentPageSeq) return;
    if (err.message !== 'Session expired.') {
      state.studentPage.error = err.message || 'Students could not be loaded.';
      state.studentPage.loaded = true; // stop refetch loops; Retry/filter retries
      showToast(state.studentPage.error, 'error');
    }
  } finally {
    if (seq === studentPageSeq) state.studentPage.loading = false;
  }
  if (options.render !== false && currentView() === 'students' && getToken()) {
    if (options.preserveFocus) renderPreservingSearchFocus('Search name, ID or phone…');
    else renderCurrentView();
  }
}
async function fetchPaymentPage(options = {}) {
  const seq = ++paymentPageSeq;
  state.paymentPage.loading = true;
  try {
    const result = await api(paymentPageQuery());
    if (seq !== paymentPageSeq) return;
    const data = Array.isArray(result?.data) ? result.data : [];
    state.paymentPage.data = data;
    state.paymentPage.total = num(result?.total);
    state.paymentPage.page = num(result?.page) || state.paymentPage.page;
    state.paymentPage.totalPages = num(result?.totalPages);
    state.paymentPage.limit = num(result?.limit) || state.paymentPage.limit;
    state.paymentPage.summary = result?.summary || null;
    state.paymentPage.error = '';
    state.payments = [...data];
    if (!data.length && state.paymentPage.total > 0 && state.paymentPage.page > 1) {
      state.paymentPage.page -= 1;
      state.paymentPage.loading = false;
      await fetchPaymentPage(options);
      return;
    }
    state.paymentPage.loaded = true;
  } catch (err) {
    if (seq !== paymentPageSeq) return;
    if (err.message !== 'Session expired.') {
      state.paymentPage.error = err.message || 'Payments could not be loaded.';
      state.paymentPage.loaded = true;
      showToast(state.paymentPage.error, 'error');
    }
  } finally {
    if (seq === paymentPageSeq) state.paymentPage.loading = false;
  }
  if (options.render !== false && currentView() === 'payments' && getToken()) {
    if (options.preserveFocus) renderPreservingSearchFocus('Search receipt or student…');
    else renderCurrentView();
  }
}
function renderPreservingSearchFocus(placeholder) {
  const active = document.activeElement;
  const pos = active && active.placeholder === placeholder ? active.selectionStart : null;
  renderCurrentView();
  if (pos === null) return;
  const next = [...document.querySelectorAll('#main-view input')]
    .find(i => i.placeholder === placeholder);
  if (next) {
    next.focus({ preventScroll: true });
    try { next.setSelectionRange(pos, pos); } catch { /* non-text input */ }
  }
}
// Filter changes: back to page 1, refetch (renderCurrentView triggers
// the fetch and shows the loading state over the previous rows).
function refreshStudents() {
  state.studentPage.page = 1;
  state.studentPage.loaded = false;
  renderCurrentView();
}
function refreshPayments() {
  state.paymentPage.page = 1;
  state.paymentPage.loaded = false;
  renderCurrentView();
}
function onStudentSearch(input) {
  ui.studentSearch = input.value;
  clearTimeout(studentSearchTimer);
  studentSearchTimer = setTimeout(() => {
    state.studentPage.page = 1;
    state.studentPage.loaded = false;
    fetchStudentPage({ preserveFocus: true });
  }, 300);
}
function onPaymentSearch(input) {
  ui.paymentSearch = input.value;
  clearTimeout(paymentSearchTimer);
  paymentSearchTimer = setTimeout(() => {
    state.paymentPage.page = 1;
    state.paymentPage.loaded = false;
    fetchPaymentPage({ preserveFocus: true });
  }, 300);
}
function goStudentPage(delta) {
  const next = state.studentPage.page + delta;
  if (next < 1 || next > Math.max(1, state.studentPage.totalPages)) return;
  state.studentPage.page = next;
  state.studentPage.loaded = false;
  renderCurrentView();
}
function goPaymentPage(delta) {
  const next = state.paymentPage.page + delta;
  if (next < 1 || next > Math.max(1, state.paymentPage.totalPages)) return;
  state.paymentPage.page = next;
  state.paymentPage.loaded = false;
  renderCurrentView();
}
function serverPager(pageState, noun, goFn) {
  const total = num(pageState.total);
  const start = total === 0 ? 0 : (pageState.page - 1) * pageState.limit + 1;
  const end = Math.min(total, pageState.page * pageState.limit);
  const busy = pageState.loading || !pageState.loaded;
  return `<div class="ds-pagination flex flex-wrap items-center justify-between gap-3 px-4 py-2 text-sm" style="color:var(--text-2)">
    <span>${total === 0 ? `0 ${noun}s` : `${start}–${end} of ${plural(total, noun)}`}${busy ? ' · Loading…' : ''}</span>
    <span class="flex items-center gap-2">
      <span>Page ${Math.min(pageState.page, Math.max(1, pageState.totalPages))} of ${Math.max(1, pageState.totalPages)}</span>
      <button type="button" class="btn btn-secondary btn-sm" style="min-height:44px" onclick="${goFn}(-1)"
        ${busy || pageState.page <= 1 ? 'disabled' : ''}>Previous</button>
      <button type="button" class="btn btn-secondary btn-sm" style="min-height:44px" onclick="${goFn}(1)"
        ${busy || pageState.page >= pageState.totalPages ? 'disabled' : ''}>Next</button>
    </span></div>`;
}
// Profile-origin actions may target a student who is not on the
// current page: fetch that one student and cache it for the form.
async function ensureStudentCached(studentId) {
  const existing = (state.students || []).find(x => x.id === num(studentId));
  if (existing) return existing;
  const student = await api(`/api/students/${num(studentId)}`);
  if (student && student.id) {
    state.students = [...(state.students || []).filter(x => x.id !== student.id), student];
    return student;
  }
  return null;
}

// ------------------------------------------------------------ intake scope
const INTAKE_SCOPE_VIEWS = ['students', 'attendance', 'payments', 'classes'];
function renderIntakeScope() {
  const wrap = document.getElementById('intake-scope-wrap');
  const slot = document.getElementById('intake-scope-slot');
  if (!wrap || !slot) return;
  wrap.style.display = INTAKE_SCOPE_VIEWS.includes(currentView()) ? '' : 'none';
  slot.innerHTML = comboInput('intakeScope',
    [{ value: '', label: 'All intakes' }, ...batchComboOptions(state.intakes)], ui.intakeScope,
    { placeholder: 'All intakes', onchange: 'setIntakeScope(this.value)' });
}
function setIntakeScope(value) {
  ui.intakeScope = value;
  ui.studentIntake = value;
  ui.paymentIntake = value;
  ui.monthlyIntake = value;
  state.studentPage.page = 1;
  state.studentPage.loaded = false;
  state.paymentPage.page = 1;
  state.paymentPage.loaded = false;
  renderCurrentView();
}
function scopedIntakeName() {
  return (state.intakes || []).find(i => String(i.id) === String(ui.intakeScope))?.name || '';
}

// ------------------------------------------------------------------ sidebar
function toggleSidebarCollapse() {
  const sidebar = document.getElementById('sidebar');
  sidebar.classList.toggle('sidebar-collapsed');
  localStorage.setItem('tanaad_sidebar_collapsed', sidebar.classList.contains('sidebar-collapsed') ? '1' : '0');
  refreshIcons();
}
function toggleMobileSidebar(force) {
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const open = force !== undefined ? force : !sidebar.classList.contains('mobile-open');
  sidebar.classList.toggle('mobile-open', open);
  backdrop.classList.toggle('hidden', !open);
}

// ------------------------------------------------------------------- routing
const VIEWS = {
  dashboard: ['Dashboard', 'Overview of students, fees and today’s classes'],
  students: ['Students', 'Register, search and manage student records'],
  classes: ['Class Sections', 'Sections, rooms, instructors and schedules'],
  timetable: ['Timetable', 'Weekly class timetable with parallel classes'],
  attendance: ['Attendance', 'Diploma in ICT attendance sheet — students by date'],
  courses: ['Courses & Curricula', 'Programs, categories and curriculum modules'],
  intakes: ['Intakes / Cohorts', 'Monthly intake batches and registration'],
  payments: ['Payments Ledger', 'Fee payments, receipts and due stages'],
  exams: ['Exams & Grading', 'Student exam lists — Diploma in ICT and Basic Computer Application'],
  certificates: ['Certificates', 'Issue, verify and print certificates'],
  branches: ['Branches', 'College campuses and branches'],
  rooms: ['Rooms & Faculty', 'Rooms, instructors and time slots'],
  reports: ['Reports & Analytics', 'Revenue, due stages, utilization and performance'],
  users: ['Users & Roles', 'Manager and cashier accounts'],
  settings: ['Settings', 'Profile, password, grade scales and fee structures']
};
// Clean URLs (/students, /payments, ...). There is no Enrollments
// section (removed by design; enrollment lives inside Students), so
// /enrollments is an alias for /students. Legacy /#students links are
// rewritten to the clean path once, without a reload or history entry.
const ROUTE_ALIASES = { enrollments: 'students' };
function viewFromPath(pathname) {
  const segment = String(pathname || '/').replace(/^\/+|\/+$/g, '')
    .split('/')[0].toLowerCase();
  if (!segment) return 'dashboard';
  const view = ROUTE_ALIASES[segment] || segment;
  return VIEWS[view] ? view : 'dashboard';
}
function canonicalizeRoute() {
  let view = null;
  if (location.hash) {
    const hashView = location.hash.slice(1).split('?')[0].toLowerCase();
    const resolved = ROUTE_ALIASES[hashView] || hashView;
    if (VIEWS[resolved]) view = resolved;
  }
  if (!view) view = viewFromPath(location.pathname);
  const target = '/' + view;
  if (location.pathname !== target || location.hash) {
    history.replaceState({ view }, '', target + location.search);
  }
  return view;
}
function currentView() {
  return viewFromPath(location.pathname);
}
function navigate(view) {
  const resolved = ROUTE_ALIASES[view] || view;
  const target = VIEWS[resolved] ? resolved : 'dashboard';
  if (location.pathname === '/' + target && !location.hash) {
    renderCurrentView();
    return;
  }
  history.pushState({ view: target }, '', '/' + target);
  renderCurrentView();
}
function renderCurrentView() {
  canonicalizeRoute();
  if (!getToken()) { showLoginPage(); return; }
  let view = currentView();
  if (view === 'users' && !isManager()) {
    history.replaceState({ view: 'dashboard' }, '', '/dashboard');
    view = 'dashboard';
  }
  const [title, subtitle] = VIEWS[view];
  document.getElementById('page-title').textContent = title;
  document.getElementById('page-subtitle').textContent = subtitle;
  document.querySelectorAll('.nav-link').forEach(link => {
    const active = link.id === 'nav-' + view;
    link.classList.toggle('nav-active', active);
    if (active) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  });
  toggleMobileSidebar(false);
  renderIntakeScope();
  const missing = (VIEW_NEEDS[view] || []).filter(key => !loadedKeys.has(key));
  if (missing.length) {
    // Background data for this view is still loading: show the skeleton
    // and render as soon as it lands (if the user is still on this view).
    document.getElementById('main-view').innerHTML = skeletonRows(6);
    startDeferredLoad().then(() => {
      if (currentView() === view && getToken()) renderCurrentView();
    });
    syncBottomNav(view);
    return;
  }
  const renderers = {
    dashboard: renderDashboard, students: renderStudents,
    classes: renderClasses, timetable: renderTimetable, attendance: renderAttendance, courses: renderCourses,
    intakes: renderIntakes, payments: renderPayments, exams: renderExams,
    certificates: renderCertificates, branches: renderBranches, rooms: renderRooms, reports: renderReports,
    users: renderUsers, settings: renderSettings
  };
  const main = document.getElementById('main-view');
  const errorBanner = state.loadErrors.length ? `
    <div class="mb-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl px-4 py-3 text-sm font-semibold flex flex-wrap gap-3 items-center justify-between">
      <span>Some data could not be loaded: ${esc(state.loadErrors.join('; '))}</span>
      <button onclick="retryLoad()" class="bg-rose-600 text-white px-3 py-1.5 rounded-lg text-xs font-bold">Retry</button>
    </div>` : '';
  main.innerHTML = errorBanner + renderers[view]();
  if (view === 'settings') bindSettings();
  if (view === 'attendance') loadAttendance();
  if (view === 'students' && !state.studentPage.loaded && !state.studentPage.loading) fetchStudentPage();
  if (view === 'payments') {
    if (!state.paymentPage.loaded && !state.paymentPage.loading) fetchPaymentPage();
    if (ui.paymentTab === 'monthly') loadMonthlyLedgers();
  }
  refreshIcons();
  enhanceTables(main);
  enhanceToolbars(main);
  syncBottomNav(view);
  main.scrollTop = 0;
}
async function retryLoad() {
  renderLoading();
  state.studentPage.loaded = false;
  state.paymentPage.loaded = false;
  await loadKeys(CORE_KEYS);
  renderCurrentView();
  startDeferredLoad();
}

// --------------------------------------------------------------------- modal
let modalReturnFocus = null;
let modalSnapshot = '';
let modalTouched = false;
function modalControlValues() {
  const container = document.getElementById('modal-container');
  if (!container) return '';
  return [...container.querySelectorAll('input, select, textarea')]
    .map(el => `${el.name || el.id || el.className}=${el.type === 'checkbox' ? el.checked : el.value}`)
    .join('|');
}
function modalIsDirty() {
  const backdrop = document.getElementById('modal-backdrop');
  return backdrop && !backdrop.classList.contains('hidden') &&
    (modalTouched || modalControlValues() !== modalSnapshot);
}
// Any real typing/selection inside the open form marks it dirty, even
// if a control later returns to its starting value.
document.addEventListener('input', event => {
  if (event.target.closest?.('#modal-container')) modalTouched = true;
});
document.addEventListener('change', event => {
  if (event.target.closest?.('#modal-container')) modalTouched = true;
});
function openModal(html, size = false) {
  const backdrop = document.getElementById('modal-backdrop');
  const container = document.getElementById('modal-container');
  modalReturnFocus = document.activeElement;
  const width = size === 'xl' ? 'xl' : size === true || size === 'lg' ? 'lg' : size === 'sm' ? 'sm' : 'md';
  container.className = `fk-modal-${width}`;
  container.innerHTML = html;
  container.querySelectorAll('form').forEach(form => { form.noValidate = true; });
  backdrop.classList.remove('hidden');
  backdrop.classList.add('flex');
  enhanceTables(container);
  modalTouched = false;
  modalSnapshot = modalControlValues();
  // Callers set defaults right after openModal returns; re-snapshot on
  // the next frame so those defaults are not mistaken for user edits.
  requestAnimationFrame(() => {
    if (!modalTouched && !backdrop.classList.contains('hidden')) {
      modalSnapshot = modalControlValues();
    }
  });
  const focusables = [...container.querySelectorAll(
    '.fk-modal-body input:not([type="hidden"]):not([disabled]), .fk-modal-body select:not([disabled]), ' +
    '.fk-modal-body textarea:not([disabled]), .fk-modal-body .fk-seg button, .fk-modal-body .fk-switch:not([disabled]), ' +
    '.fk-modal-body .fk-tile')].filter(el => el.offsetParent !== null || el === document.activeElement);
  (focusables[0] || container.querySelector('.fk-modal-close'))?.focus();
  refreshIcons();
}
function closeModal() {
  const backdrop = document.getElementById('modal-backdrop');
  backdrop.classList.add('hidden');
  backdrop.classList.remove('flex');
  document.getElementById('modal-container').innerHTML = '';
  modalSnapshot = '';
  modalTouched = false;
  if (modalReturnFocus?.focus) modalReturnFocus.focus();
}
// User-initiated close (X, Cancel, Esc): if the form was touched,
// ask Keep editing / Discard. Clicking outside the form never closes
// it directly (see backdrop handler below) so typed data is never
// lost by an accidental outside click, in every form.
let discardConfirmOpen = false;
async function requestCloseModal() {
  if (typeof bulkImporting !== 'undefined' && bulkImporting) {
    showToast('Import is running — wait for it to finish.', 'info');
    return;
  }
  if (modalIsDirty()) {
    if (discardConfirmOpen) return;
    discardConfirmOpen = true;
    const discard = await confirmAction('Discard changes?',
      'You have unsaved changes in this form. Discard them, or keep editing?',
      'Discard', { cancelLabel: 'Keep editing' });
    discardConfirmOpen = false;
    if (!discard) return; // Keep editing: form and data stay exactly as-is
  }
  closeModal();
}
document.addEventListener('keydown', event => {
  const backdrop = document.getElementById('modal-backdrop');
  const modalOpen = backdrop && !backdrop.classList.contains('hidden');
  if (event.key === 'Escape') {
    if (document.querySelector('.swal-backdrop')) return; // sweet dialog handles its own Escape
    if (document.querySelector('.row-menu-portal:not(.hidden)')) { closeRowMenus(); return; }
    const openPop = document.querySelector('.fk-date-pop:not(.hidden)');
    if (openPop) { openPop.classList.add('hidden'); return; }
    const receipt = document.getElementById('receipt-modal');
    if (receipt && !receipt.classList.contains('hidden')) { closeReceiptModal(); return; }
    if (modalOpen) { requestCloseModal(); return; }
    toggleMobileSidebar(false);
    return;
  }
  if (event.key === 'Tab' && modalOpen && !document.querySelector('.swal-backdrop')) { // focus trap
    const items = [...document.getElementById('modal-container').querySelectorAll(
      'button:not([disabled]), input:not([type="hidden"]):not([disabled]), select:not([disabled]), ' +
      'textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')]
      .filter(el => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
});
document.getElementById('modal-backdrop').addEventListener('click', event => {
  if (event.target.id !== 'modal-backdrop') return;
  // Outside click: never throw the form away. Dirty form asks
  // Keep editing / Discard; untouched form simply stays open.
  if (modalIsDirty()) requestCloseModal();
});
document.getElementById('receipt-modal').addEventListener('click', event => {
  if (event.target.id === 'receipt-modal') closeReceiptModal();
});

function modalShell(title, bodyHtml, footerHtml = '') {
  return `
    <div class="fk-modal-head">
      <h3 class="fk-modal-title" id="modal-title">${esc(title)}</h3>
      <button type="button" onclick="requestCloseModal()" aria-label="Close" class="fk-modal-close"><i class="fa-solid fa-xmark"></i></button>
    </div>
    <div class="fk-modal-body custom-scrollbar">${bodyHtml}</div>
    ${footerHtml ? `<div class="fk-modal-foot">${footerHtml}</div>` : ''}`;
}

// ---------------------------------------------------------- shared form kit
// Every form control in the app is built by one of these helpers:
// Field, TextInput, NumberInput, Textarea, Select, Combobox (comboInput),
// DatePicker, Switch, SegmentedControl, OptionTiles. No raw input/select/
// textarea markup may be written outside this kit (grep-verified).
let fkSeq = 0;
function field(label, inputHtml, hint = '', opts = {}) {
  const required = opts.required || /\*\s*$/.test(label);
  const clean = String(label).replace(/\s*\*\s*$/, '').replace(/\s*\(optional\)\s*/i, '').trim();
  let html = inputHtml;
  let forAttr = '';
  if (!/\sid=/.test(html) && /class="[^"]*fk-control/.test(html)) {
    const id = 'fk-' + (++fkSeq);
    // Put the id on the visible control (not a hidden carrier before it).
    html = html.replace(/<(input|select|textarea)\b(?=[^>]*class="[^"]*fk-control)/,
      `<$1 id="${id}"`);
    forAttr = ` for="${id}"`;
  }
  return `<div class="fk-field${opts.span2 ? ' fk-span-2' : ''}" data-label="${esc(clean)}">
    <label class="fk-label"${forAttr}>${esc(clean)}${required ? ' <span class="fk-required" aria-hidden="true">*</span>' : ''}${opts.prefilled ? '<span class="fk-prefilled">Prefilled</span>' : ''}</label>
    ${html}
    ${hint ? `<span class="fk-hint">${esc(hint)}</span>` : ''}
    <span class="fk-error" role="alert"><i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i> <span class="fk-error-text"></span></span>
  </div>`;
}
function formSection(title) {
  return `<h4 class="fk-form-section">${esc(title)}</h4>`;
}
const inputCls = 'fk-control';
function affixWrap(controlHtml, opts = {}) {
  if (!opts.prefix && !opts.suffix && !opts.stepper) return controlHtml;
  return `<span class="fk-affix">${opts.prefix ? `<span class="fk-prefix">${esc(opts.prefix)}</span>` : ''}${controlHtml}` +
    `${opts.suffix ? `<span class="fk-suffix">${esc(opts.suffix)}</span>` : ''}` +
    `${opts.stepper ? `<span class="fk-step"><button type="button" tabindex="-1" aria-label="Increase" onclick="fkStep(this,1)">▲</button><button type="button" tabindex="-1" aria-label="Decrease" onclick="fkStep(this,-1)">▼</button></span>` : ''}</span>`;
}
function fkStep(button, direction) {
  const input = button.closest('.fk-affix')?.querySelector('input');
  if (!input || input.disabled) return;
  const step = num(input.step) || 1;
  let value = (num(input.value) || 0) + direction * step;
  if (input.min !== '' && value < num(input.min)) value = num(input.min);
  if (input.max !== '' && value > num(input.max)) value = num(input.max);
  input.value = Math.round(value * 100) / 100;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}
function textInput(name, value = '', attrs = '', opts = {}) {
  const type = opts.type || 'text';
  return affixWrap(`<input name="${esc(name)}" type="${type}" value="${esc(value)}" class="${inputCls}${opts.cls ? ' ' + opts.cls : ''}"${opts.id ? ` id="${esc(opts.id)}"` : ''}${opts.ariaLabel ? ` aria-label="${esc(opts.ariaLabel)}"` : ''} ${attrs}>`, opts);
}
function numberInput(name, value = '', attrs = '', opts = {}) {
  return affixWrap(`<input name="${esc(name)}" type="number" inputmode="decimal" value="${esc(value)}" class="${inputCls}" ${attrs}>`, opts);
}
function textareaInput(name, value = '', attrs = '') {
  return `<textarea name="${esc(name)}" rows="3" class="${inputCls}" ${attrs}>${esc(value)}</textarea>`;
}
function hiddenInput(name, value = '', attrs = '') {
  return `<input type="hidden" name="${esc(name)}" value="${esc(value)}" ${attrs}>`;
}
function fileInput(name, attrs = '', opts = {}) {
  return `<input type="file" name="${esc(name)}" class="${inputCls} fk-file"${opts.ariaLabel ? ` aria-label="${esc(opts.ariaLabel)}"` : ''} ${attrs}>`;
}
function checkboxInput(attrs = '', checked = false) {
  return `<input type="checkbox" class="fk-checkbox" ${checked ? 'checked' : ''} ${attrs}>`;
}
function selectInput(name, options, selected = '', attrs = '', opts = {}) {
  const normalized = (options || []).map(o => typeof o === 'object'
    ? { value: o.value, label: o.label, disabled: !!o.disabled, group: o.group || '' }
    : { value: o, label: o, disabled: false, group: '' });
  const hasEmpty = normalized.some(o => String(o.value) === '');
  const all = opts.placeholder && !hasEmpty
    ? [{ value: '', label: opts.placeholder, disabled: !!opts.required }, ...normalized]
    : normalized;
  let optsHtml = '', openGroup = null;
  for (const o of all) {
    if ((o.group || '') !== openGroup) {
      if (openGroup) optsHtml += '</optgroup>';
      openGroup = o.group || '';
      if (openGroup) optsHtml += `<optgroup label="${esc(openGroup)}">`;
    }
    optsHtml += `<option value="${esc(o.value)}" ${String(o.value) === String(selected ?? '') ? 'selected' : ''}${o.disabled ? ' disabled' : ''}>${esc(o.label)}</option>`;
  }
  if (openGroup) optsHtml += '</optgroup>';
  const hasValue = String(selected ?? '') !== '';
  return `<span class="fk-select-wrap" style="display:block">
    <select name="${esc(name)}" class="${inputCls}"${opts.ariaLabel ? ` aria-label="${esc(opts.ariaLabel)}"` : ''} ${attrs}>${optsHtml}</select>
    ${hasValue && opts.clear !== false ? '<button type="button" tabindex="-1" aria-label="Clear selection" class="fk-clear has-value" onclick="fkClearSelect(this)"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>' : ''}
    <i class="fa-solid fa-chevron-down fk-chevron" aria-hidden="true"></i>
  </span>`;
}
function fkClearSelect(button) {
  const select = button.closest('.fk-select-wrap')?.querySelector('select');
  if (!select || select.disabled) return;
  select.value = '';
  button.classList.remove('has-value');
  select.dispatchEvent(new Event('change', { bubbles: true }));
  select.focus();
}
function segmentedInput(name, options, selected = '', attrs = '', opts = {}) {
  const normalized = (options || []).map(o => typeof o === 'object' ? o : { value: o, label: o });
  return `<span class="fk-seg-wrap" style="display:block">
    <input type="hidden" name="${esc(name)}" value="${esc(selected ?? '')}" ${attrs}>
    <span class="fk-seg" role="radiogroup"${opts.ariaLabel ? ` aria-label="${esc(opts.ariaLabel)}"` : ''}>${normalized.map(o =>
      `<button type="button" role="radio" data-value="${esc(o.value)}" aria-checked="${String(o.value) === String(selected ?? '')}"
        tabindex="${String(o.value) === String(selected ?? '') ? '0' : '-1'}"${opts.disabled ? ' disabled' : ''} onclick="fkSegPick(this)"><i class="fa-solid fa-check fk-seg-check" aria-hidden="true"></i>${esc(o.label)}</button>`).join('')}</span>
  </span>`;
}
function fkSegPick(button) {
  const wrap = button.closest('.fk-seg-wrap');
  const hidden = wrap?.querySelector('input[type="hidden"]');
  if (!hidden || button.disabled) return;
  hidden.value = button.dataset.value;
  wrap.querySelectorAll('.fk-seg button').forEach(b => {
    const active = b === button;
    b.setAttribute('aria-checked', String(active));
    b.tabIndex = active ? 0 : -1;
  });
  hidden.dispatchEvent(new Event('change', { bubbles: true }));
}
function switchInput(name, checked = false, opts = {}) {
  const trueValue = opts.trueValue ?? 'true', falseValue = opts.falseValue ?? 'false';
  return `<span class="fk-switch-wrap" style="display:block">
    <input type="hidden" name="${esc(name)}" value="${checked ? trueValue : falseValue}"${opts.onchange ? ` onchange="${esc(opts.onchange)}"` : ''}>
    <span class="fk-switch-row">
      <button type="button" role="switch" aria-checked="${!!checked}" aria-label="${esc(opts.label || name)}"
        class="fk-switch" data-true="${esc(trueValue)}" data-false="${esc(falseValue)}"
        ${opts.disabled ? 'disabled' : ''} onclick="fkSwitchToggle(this)"></button>
      ${opts.label ? `<span class="fk-switch-text">${esc(opts.label)}${opts.description ? `<span class="fk-switch-desc">${esc(opts.description)}</span>` : ''}</span>` : ''}
    </span>
    ${opts.disabledReason ? `<span class="fk-hint fk-switch-reason">${esc(opts.disabledReason)}</span>` : '<span class="fk-hint fk-switch-reason" style="display:none"></span>'}
  </span>`;
}
function fkSwitchToggle(button) {
  if (button.disabled) return;
  const hidden = button.closest('.fk-switch-wrap')?.querySelector('input[type="hidden"]');
  const next = button.getAttribute('aria-checked') !== 'true';
  button.setAttribute('aria-checked', String(next));
  if (hidden) {
    hidden.value = next ? button.dataset.true : button.dataset.false;
    hidden.dispatchEvent(new Event('change', { bubbles: true }));
  }
}
// OptionTiles: 4-6 options with distinct identity (payment method,
// schedule type, role, section status). Grid 3 cols >=640px, 2 below;
// selected tile carries a corner check badge, never color alone.
function optionTiles(name, options, selected = '', attrs = '', opts = {}) {
  const normalized = (options || []).map(o => typeof o === 'object' ? o : { value: o, label: o });
  return `<span class="fk-tiles-wrap" style="display:block">
    <input type="hidden" name="${esc(name)}" value="${esc(selected ?? '')}" ${attrs}>
    <span class="fk-tiles" role="radiogroup"${opts.ariaLabel ? ` aria-label="${esc(opts.ariaLabel)}"` : ''}>${normalized.map(o =>
      `<button type="button" role="radio" data-value="${esc(o.value)}" aria-checked="${String(o.value) === String(selected ?? '')}"
        tabindex="${String(o.value) === String(selected ?? '') ? '0' : '-1'}" class="fk-tile"${opts.disabled ? ' disabled' : ''} onclick="fkTilePick(this)">
        <span class="fk-tile-check" aria-hidden="true"><i class="fa-solid fa-check"></i></span>
        ${o.icon ? `<i class="fa-solid ${esc(o.icon)} fk-tile-icon" aria-hidden="true"></i>` : ''}
        <span class="fk-tile-text"><span class="fk-tile-label">${esc(o.label)}</span>
        ${o.description ? `<span class="fk-tile-desc">${esc(o.description)}</span>` : ''}</span>
      </button>`).join('')}</span>
  </span>`;
}
function fkTilePick(button) {
  const wrap = button.closest('.fk-tiles-wrap');
  const hidden = wrap?.querySelector('input[type="hidden"]');
  if (!hidden || button.disabled) return;
  hidden.value = button.dataset.value;
  wrap.querySelectorAll('.fk-tile').forEach(b => {
    const active = b === button;
    b.setAttribute('aria-checked', String(active));
    b.tabIndex = active ? 0 : -1;
  });
  hidden.dispatchEvent(new Event('change', { bubbles: true }));
}
// Back-compat alias: schedule-type cards are OptionTiles now.
function radioCards(name, options, selected = '', attrs = '', opts = {}) {
  return optionTiles(name, options, selected, attrs, opts);
}
function paymentMethodIcon(method) {
  const key = String(method || '').trim().toLowerCase();
  if (key === 'cash') return 'fa-money-bill-wave';
  if (key === 'zaad' || key === 'e-dahab' || key === 'edahab') return 'fa-mobile-screen';
  if (key === 'bank transfer' || key === 'bank') return 'fa-landmark';
  if (key === 'card') return 'fa-credit-card';
  return 'fa-wallet';
}
// Payment method tiles are built from the existing method list passed in,
// never a hardcoded copy, so adding a method just adds a tile.
function paymentMethodTiles(name, methods, selected = 'Cash', attrs = '') {
  return optionTiles(name, (methods || []).map(m => {
    const value = typeof m === 'object' ? m.value : m;
    const label = typeof m === 'object' ? m.label : m;
    return { value, label, icon: paymentMethodIcon(label) };
  }), selected, attrs, { ariaLabel: 'Payment method' });
}
// DatePicker: shows "16 Dec 2026", stores the same ISO value as before.
function dateInput(name, value = '', attrs = '', opts = {}) {
  const iso = dateInputValue(value);
  const required = /\brequired\b/.test(attrs);
  const disabled = /\bdisabled\b/.test(attrs);
  const cleanAttrs = attrs.replace(/\brequired\b/, '').replace(/\bdisabled\b/, '');
  return `<span class="fk-date" style="display:block">
    <input type="hidden" name="${esc(name)}" value="${esc(iso)}" class="fk-date-value"${required ? ' data-fk-required="1"' : ''} ${cleanAttrs}${opts.onchange ? ` onchange="${esc(opts.onchange)}"` : ''}>
    <input type="text" readonly value="${iso ? esc(fmtDate(iso)) : ''}" placeholder="${esc(opts.placeholder || 'Select date')}"
      class="${inputCls} fk-date-text" aria-label="${esc(opts.ariaLabel || 'Date')}" aria-haspopup="dialog"
      ${disabled ? 'disabled' : ''} onclick="fkDateToggle(this)" onkeydown="fkDateKey(event,this)">
    ${iso && !required && !disabled ? '<button type="button" tabindex="-1" aria-label="Clear date" class="fk-clear has-value" onclick="fkDateClear(this)"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>' : ''}
    <i class="fa-regular fa-calendar fk-chevron" aria-hidden="true"></i>
    <span class="fk-date-pop hidden" role="dialog" aria-label="Choose date"></span>
  </span>`;
}
function fkDateKey(event, input) {
  if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
    event.preventDefault(); fkDateToggle(input);
  }
}
function fkDateToggle(input) {
  const root = input.closest('.fk-date');
  const pop = root?.querySelector('.fk-date-pop');
  if (!pop || input.disabled) return;
  const wasHidden = pop.classList.contains('hidden');
  document.querySelectorAll('.fk-date-pop').forEach(p => p.classList.add('hidden'));
  if (!wasHidden) return;
  const iso = root.querySelector('.fk-date-value').value;
  const base = iso ? new Date(iso + 'T12:00:00') : new Date();
  pop.dataset.year = base.getFullYear();
  pop.dataset.month = base.getMonth();
  fkRenderDatePop(root);
  pop.classList.remove('hidden');
  const rect = root.getBoundingClientRect();
  pop.style.top = rect.bottom + 340 > window.innerHeight && rect.top > 340 ? 'auto' : '';
  pop.style.bottom = rect.bottom + 340 > window.innerHeight && rect.top > 340 ? 'calc(100% + 4px)' : '';
}
function fkRenderDatePop(root) {
  const pop = root.querySelector('.fk-date-pop');
  const year = num(pop.dataset.year), month = num(pop.dataset.month);
  const selected = root.querySelector('.fk-date-value').value;
  const today = todayInput();
  const first = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const offset = (first.getDay() + 1) % 7; // week starts Saturday
  const title = first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  let cells = ['Sa', 'Su', 'Mo', 'Tu', 'We', 'Th', 'Fr']
    .map(d => `<span class="fk-date-dow">${d}</span>`).join('');
  cells += '<span></span>'.repeat(offset);
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    cells += `<button type="button" class="fk-date-day${iso === today ? ' fk-today' : ''}"
      aria-selected="${iso === selected}" aria-label="${esc(fmtDate(iso))}"
      onclick="fkDatePick(this,'${iso}')">${day}</button>`;
  }
  pop.innerHTML = `<span class="fk-date-head">
      <button type="button" class="fk-date-nav" aria-label="Previous month" onclick="fkDateNav(this,-1)"><i class="fa-solid fa-chevron-left"></i></button>
      <strong>${esc(title)}</strong>
      <button type="button" class="fk-date-nav" aria-label="Next month" onclick="fkDateNav(this,1)"><i class="fa-solid fa-chevron-right"></i></button>
    </span><span class="fk-date-grid">${cells}</span>
    <span class="fk-date-foot">
      <button type="button" class="btn btn-ghost btn-sm" onclick="fkDatePick(this,'${today}')">Today</button>
      <button type="button" class="btn btn-ghost btn-sm" onclick="fkDateClear(this)">Clear</button>
    </span>`;
}
function fkDateNav(button, delta) {
  const root = button.closest('.fk-date');
  const pop = root.querySelector('.fk-date-pop');
  let year = num(pop.dataset.year), month = num(pop.dataset.month) + delta;
  if (month < 0) { month = 11; year--; }
  if (month > 11) { month = 0; year++; }
  pop.dataset.year = year; pop.dataset.month = month;
  fkRenderDatePop(root);
}
function fkDatePick(button, iso) {
  const root = button.closest('.fk-date');
  const hidden = root.querySelector('.fk-date-value');
  const text = root.querySelector('.fk-date-text');
  hidden.value = iso;
  text.value = fmtDate(iso);
  root.querySelector('.fk-date-pop').classList.add('hidden');
  hidden.dispatchEvent(new Event('change', { bubbles: true }));
  text.focus();
}
function fkDateClear(button) {
  const root = button.closest('.fk-date');
  const hidden = root.querySelector('.fk-date-value');
  const text = root.querySelector('.fk-date-text');
  hidden.value = '';
  text.value = '';
  root.querySelector('.fk-date-pop')?.classList.add('hidden');
  button.classList?.remove('has-value');
  hidden.dispatchEvent(new Event('change', { bubbles: true }));
  text.focus();
}
// Month picker (payments monthly tracking): shows "Dec 2026", stores YYYY-MM.
function monthInput(value = '', onchange = '', ariaLabel = 'Month') {
  const label = value ? formatFeeMonth(value) : '';
  return `<span class="fk-date" style="display:block;min-width:170px">
    <input type="hidden" value="${esc(value)}" class="fk-date-value" onchange="${esc(onchange)}">
    <input type="text" readonly value="${esc(label)}" placeholder="Select month"
      class="${inputCls} fk-date-text" aria-label="${esc(ariaLabel)}" aria-haspopup="dialog"
      onclick="fkMonthToggle(this)" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();fkMonthToggle(this)}">
    ${value ? '<button type="button" tabindex="-1" aria-label="Clear month" class="fk-clear has-value" onclick="fkDateClear(this)"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>' : ''}
    <i class="fa-regular fa-calendar fk-chevron" aria-hidden="true"></i>
    <span class="fk-date-pop hidden" role="dialog" aria-label="Choose month"></span>
  </span>`;
}
function fkMonthToggle(input) {
  const root = input.closest('.fk-date');
  const pop = root?.querySelector('.fk-date-pop');
  if (!pop) return;
  const wasHidden = pop.classList.contains('hidden');
  document.querySelectorAll('.fk-date-pop').forEach(p => p.classList.add('hidden'));
  if (!wasHidden) return;
  const value = root.querySelector('.fk-date-value').value;
  pop.dataset.year = value ? num(value.slice(0, 4)) : new Date().getFullYear();
  fkRenderMonthPop(root);
  pop.classList.remove('hidden');
}
function fkRenderMonthPop(root) {
  const pop = root.querySelector('.fk-date-pop');
  const year = num(pop.dataset.year);
  const selected = root.querySelector('.fk-date-value').value;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  pop.innerHTML = `<span class="fk-date-head">
      <button type="button" class="fk-date-nav" aria-label="Previous year" onclick="fkMonthNav(this,-1)"><i class="fa-solid fa-chevron-left"></i></button>
      <strong>${year}</strong>
      <button type="button" class="fk-date-nav" aria-label="Next year" onclick="fkMonthNav(this,1)"><i class="fa-solid fa-chevron-right"></i></button>
    </span><span class="fk-month-grid">${months.map((m, i) => {
      const value = `${year}-${String(i + 1).padStart(2, '0')}`;
      return `<button type="button" class="fk-month-btn" aria-selected="${value === selected}"
        onclick="fkMonthPick(this,'${value}')">${m}</button>`;
    }).join('')}</span>`;
}
function fkMonthNav(button, delta) {
  const root = button.closest('.fk-date');
  const pop = root.querySelector('.fk-date-pop');
  pop.dataset.year = num(pop.dataset.year) + delta;
  fkRenderMonthPop(root);
}
function fkMonthPick(button, value) {
  const root = button.closest('.fk-date');
  const hidden = root.querySelector('.fk-date-value');
  const text = root.querySelector('.fk-date-text');
  hidden.value = value;
  text.value = formatFeeMonth(value);
  root.querySelector('.fk-date-pop').classList.add('hidden');
  hidden.dispatchEvent(new Event('change', { bubbles: true }));
  text.focus();
}
function timeInput(name, value = '', attrs = '') {
  return `<input name="${esc(name)}" type="time" value="${esc(value)}" class="${inputCls}" ${attrs}>`;
}
document.addEventListener('click', event => {
  if (!event.target.closest?.('.fk-date')) {
    document.querySelectorAll('.fk-date-pop').forEach(p => p.classList.add('hidden'));
  }
});
// Segmented / option-tile arrow-key navigation (radiogroups).
document.addEventListener('keydown', event => {
  const button = event.target.closest?.('.fk-seg button, .fk-tile');
  if (!button || !['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key)) return;
  event.preventDefault();
  const group = [...button.parentElement.querySelectorAll('button')];
  const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
  const next = group[(group.indexOf(button) + delta + group.length) % group.length];
  next.focus();
  next.click();
});
// ------------------------------------------------------------ validation
function fkFieldOf(el) { return el?.closest?.('.fk-field'); }
function fkLabelOf(el) {
  return fkFieldOf(el)?.dataset?.label || el?.getAttribute?.('aria-label') || el?.name || 'This field';
}
function fkSetError(el, message) {
  const wrap = fkFieldOf(el);
  if (!wrap) return;
  wrap.classList.add('fk-invalid');
  const text = wrap.querySelector('.fk-error-text');
  if (text) text.textContent = message;
  const visible = wrap.querySelector('.fk-control, .fk-seg button, .fk-switch, .fk-tile');
  visible?.setAttribute('aria-invalid', 'true');
}
function fkClearError(el) {
  const wrap = fkFieldOf(el);
  if (!wrap) return;
  wrap.classList.remove('fk-invalid');
  wrap.querySelectorAll('[aria-invalid]').forEach(x => x.removeAttribute('aria-invalid'));
}
function fkValidateControl(el) {
  if (!el || el.disabled) return true;
  const label = fkLabelOf(el);
  // Hidden carriers (combobox value, date value, segmented/switch/radio).
  if (el.type === 'hidden') {
    const combo = el.closest('.combo');
    if (combo && comboEntry(combo)?.required && !el.value) {
      fkSetError(combo.querySelector('.combo-text'), `${label} is required.`);
      return false;
    }
    if (el.dataset.fkRequired && !el.value) {
      fkSetError(el.closest('.fk-date')?.querySelector('.fk-date-text') || el, `${label} is required.`);
      return false;
    }
    fkClearError(el);
    return true;
  }
  if (el.classList?.contains('combo-text')) return true; // hidden carrier validates
  if (el.checkValidity && !el.checkValidity()) {
    const v = el.validity;
    let message = `${label} is not valid.`;
    if (v.valueMissing) message = `${label} is required.`;
    else if (v.typeMismatch) message = `Enter a valid ${el.type === 'email' ? 'email address' : label.toLowerCase()}.`;
    else if (v.rangeUnderflow) message = `${label} must be at least ${el.min}.`;
    else if (v.rangeOverflow) message = `${label} must be at most ${el.max}.`;
    else if (v.tooShort) message = `${label} must be at least ${el.minLength} characters.`;
    else if (v.tooLong) message = `${label} must be at most ${el.maxLength} characters.`;
    else if (v.stepMismatch) message = `${label} must be in steps of ${el.step}.`;
    fkSetError(el, message);
    return false;
  }
  fkClearError(el);
  return true;
}
function fkValidateForm(form) {
  form.dataset.submitted = '1';
  let firstBad = null;
  const controls = [...form.querySelectorAll('input, select, textarea')];
  for (const el of controls) {
    if (!fkValidateControl(el) && !firstBad) {
      const wrap = fkFieldOf(el);
      firstBad = wrap?.querySelector('.fk-control:not([type="hidden"]), .fk-seg button, .fk-switch, .fk-tile') || el;
    }
  }
  // Cross-field rules that already exist in the submit handlers.
  const cross = (aName, bName, test, message) => {
    const a = form.querySelector(`[name="${aName}"]`);
    const b = form.querySelector(`[name="${bName}"]`);
    if (a && b && a.value !== '' && b.value !== '' && test(num(a.value), num(b.value))) {
      fkSetError(b, message);
      if (!firstBad) firstBad = b;
    }
  };
  cross('maxMarks', 'passMarks', (max, pass) => pass > max, 'Pass marks cannot be more than max marks.');
  cross('maxPercentage', 'minPercentage', (max, min) => min > max, 'Min % cannot be more than max %.');
  const start = form.querySelector('[name="startTime"]');
  const end = form.querySelector('[name="endTime"]');
  if (start && end && start.value && end.value && end.value <= start.value) {
    fkSetError(end, 'End time must be after start time.');
    if (!firstBad) firstBad = end;
  }
  if (firstBad) {
    firstBad.scrollIntoView({ block: 'center', behavior: 'smooth' });
    firstBad.focus();
    return false;
  }
  return true;
}
document.addEventListener('focusout', event => {
  const el = event.target;
  if (!el?.matches?.('input, select, textarea') || el.type === 'hidden') return;
  const form = el.closest('form');
  if (form && (form.dataset.submitted || el.dataset.touched)) fkValidateControl(el);
});
document.addEventListener('input', event => {
  const el = event.target;
  if (el?.matches?.('input, select, textarea')) {
    el.dataset.touched = '1';
    if (fkFieldOf(el)?.classList.contains('fk-invalid')) fkValidateControl(el);
  }
});
document.addEventListener('change', event => {
  const el = event.target;
  if (el?.tagName === 'SELECT') {
    const clear = el.closest('.fk-select-wrap')?.querySelector('.fk-clear');
    if (clear) clear.classList.toggle('has-value', el.value !== '');
  }
  if (el?.matches?.('input, select, textarea')) {
    el.dataset.touched = '1';
    if (fkFieldOf(el)?.classList.contains('fk-invalid')) fkValidateControl(el);
  }
});

// ------------------------------------------------------- searchable combobox
// comboInput(name, options, selected, opts) -> HTML string.
//   options: [{ value, label, sub?, search? }]  (sub = small second line,
//            search = extra text matched by typing but not shown)
//   opts:    { placeholder, required, onchange, disabled }
// The hidden input carries name + value, so FormData and
// form.querySelector('[name="x"]').value keep working exactly like a
// <select>. opts.onchange runs with `this` = the hidden input (so existing
// handlers like "refreshX(this.form)" / "ui.y=this.value;..." work) whenever
// a value is chosen or cleared. Type to filter; ArrowUp/ArrowDown + Enter
// choose; Escape closes; the x button clears. Duplicate-looking options
// (same label) are shown once. Works in dynamically rendered pages/modals
// via delegated document listeners; all option text is escaped.
const comboRegistry = new Map();
let comboSeq = 0;
function dedupeComboOptions(options) {
  const seenValues = new Set(), seenLabels = new Set(), out = [];
  for (const o of options || []) {
    const value = o?.value ?? '';
    const label = String(o?.label ?? '');
    if (!label) continue;
    const valueKey = String(value), labelKey = label.toLowerCase();
    if (seenValues.has(valueKey)) continue;
    if (seenLabels.has(labelKey) && !o.allowDuplicateLabel) continue;
    seenValues.add(valueKey); seenLabels.add(labelKey);
    out.push({ value, label, sub: o.sub || '', search: o.search || '',
      avatar: o.avatar || '', group: o.group || '' });
  }
  return out;
}
function comboInput(name, options, selected = '', opts = {}) {
  const normalized = dedupeComboOptions(options);
  // Searchable combobox only for lists with more than 12 options;
  // shorter lists use the plain Select with the same look.
  if (!opts.forceCombo && normalized.length <= 12) {
    const attrs = `${opts.required ? 'required' : ''}${opts.disabled ? ' disabled' : ''}` +
      `${opts.onchange ? ` onchange="${esc(opts.onchange)}"` : ''}`;
    return selectInput(name, normalized, selected, attrs,
      { placeholder: opts.placeholder || 'Select…', required: !!opts.required });
  }
  const id = 'combo-' + (++comboSeq);
  comboRegistry.set(id, { options: normalized, onchange: opts.onchange || '', required: !!opts.required, filtered: normalized });
  if (comboRegistry.size > 400) { // prune entries whose DOM is gone
    for (const key of comboRegistry.keys()) {
      if (comboRegistry.size <= 200) break;
      if (!document.querySelector(`[data-combo-id="${key}"]`)) comboRegistry.delete(key);
    }
  }
  const sel = normalized.find(o => String(o.value) === String(selected ?? ''));
  const label = sel ? sel.label : '';
  return `<div class="combo fk-combo" data-combo-id="${id}">
    <input type="text" class="combo-text ${inputCls}" value="${esc(label)}"
      placeholder="${esc(opts.placeholder || 'Select…')}" autocomplete="off" spellcheck="false"
      role="combobox" aria-expanded="false" aria-autocomplete="list"${opts.disabled ? ' disabled' : ''}>
    <button type="button" tabindex="-1" aria-label="Clear selection"
      class="combo-clear fk-clear ${label ? 'has-value' : ''}"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
    <button type="button" tabindex="-1" aria-hidden="true" class="combo-chevron fk-chevron-btn"><i class="fa-solid fa-chevron-down" aria-hidden="true"></i></button>
    <input type="hidden" name="${esc(name)}" value="${esc(sel ? sel.value : '')}" class="combo-value">
    <div class="combo-list hidden absolute left-0 right-0 top-full z-50 mt-1 max-h-64 overflow-y-auto custom-scrollbar bg-white border border-slate-200 rounded-xl shadow-xl py-1" role="listbox"></div>
  </div>`;
}
function comboEntry(root) { return comboRegistry.get(root?.dataset?.comboId); }
function comboMatches(option, term) {
  if (!term) return true;
  const hay = `${option.label} ${option.sub} ${option.search}`.toLowerCase();
  return term.toLowerCase().split(/\s+/).filter(Boolean).every(word => hay.includes(word));
}
function renderComboList(root, term) {
  const entry = comboEntry(root);
  const list = root.querySelector('.combo-list');
  if (!entry || !list) return;
  entry.filtered = entry.options.filter(o => comboMatches(o, term));
  const selectedValue = root.querySelector('.combo-value').value;
  let active = entry.filtered.findIndex(o => String(o.value) === String(selectedValue));
  if (active < 0) active = entry.filtered.length ? 0 : -1;
  root.dataset.activeIndex = String(active);
  let lastGroup = null;
  list.innerHTML = entry.filtered.length ? entry.filtered.map((o, i) => {
    const head = o.group && o.group !== lastGroup
      ? `<div class="combo-group">${esc(o.group)}</div>` : '';
    lastGroup = o.group || lastGroup;
    return head + `
    <div class="combo-option ${i === active ? 'combo-active' : ''}" role="option"
      aria-selected="${String(o.value) === String(selectedValue)}" data-index="${i}">
      ${o.avatar ? `<span class="avatar" aria-hidden="true">${esc(o.avatar)}</span>` : ''}
      <span class="min-w-0"><span class="block font-semibold" style="color:var(--text)">${esc(o.label)}</span>
      ${o.sub ? `<span class="block text-xs" style="color:var(--text-3)">${esc(o.sub)}</span>` : ''}</span>
    </div>`;
  }).join('')
    : '<div class="px-3 py-2.5 text-sm" style="color:var(--text-3)">No matches</div>';
}
function openCombo(root, termOverride) {
  const entry = comboEntry(root);
  if (!entry) return;
  document.querySelectorAll('.combo').forEach(other => { if (other !== root) closeCombo(other); });
  const text = root.querySelector('.combo-text');
  const hidden = root.querySelector('.combo-value');
  let term = termOverride !== undefined ? termOverride : text.value;
  const sel = entry.options.find(o => String(o.value) === String(hidden.value));
  if (sel && term === sel.label) term = ''; // show everything, not just the pick
  renderComboList(root, term);
  const list = root.querySelector('.combo-list');
  const rect = root.getBoundingClientRect();
  const openUp = rect.bottom + 270 > window.innerHeight && rect.top > 270;
  list.style.top = openUp ? 'auto' : '';
  list.style.bottom = openUp ? 'calc(100% + 4px)' : '';
  list.classList.remove('hidden');
  text.setAttribute('aria-expanded', 'true');
}
function closeCombo(root) {
  const list = root?.querySelector('.combo-list');
  if (list) list.classList.add('hidden');
  root?.querySelector('.combo-text')?.setAttribute('aria-expanded', 'false');
}
function comboIsOpen(root) {
  const list = root?.querySelector('.combo-list');
  return !!list && !list.classList.contains('hidden');
}
function fireComboChange(root) {
  const hidden = root.querySelector('.combo-value');
  hidden.dispatchEvent(new Event('change', { bubbles: true }));
  const onchange = comboEntry(root)?.onchange;
  if (onchange) new Function('event', onchange).call(hidden, new Event('change'));
}
function chooseCombo(root, option) {
  if (!option) return;
  const hidden = root.querySelector('.combo-value');
  const text = root.querySelector('.combo-text');
  hidden.value = option.value;
  text.value = option.label;
  root.querySelector('.combo-clear').classList.add('has-value');
  closeCombo(root);
  fireComboChange(root);
}
function clearCombo(root, focus = true) {
  const hidden = root.querySelector('.combo-value');
  const text = root.querySelector('.combo-text');
  const hadValue = hidden.value !== '' || text.value !== '';
  hidden.value = '';
  text.value = '';
  root.querySelector('.combo-clear').classList.remove('has-value');
  closeCombo(root);
  if (hadValue) fireComboChange(root);
  if (focus) text.focus();
}
function setComboValue(root, value) {
  const entry = comboEntry(root);
  if (!entry) return;
  const sel = entry.options.find(o => String(o.value) === String(value ?? ''));
  root.querySelector('.combo-value').value = sel ? sel.value : '';
  root.querySelector('.combo-text').value = sel ? sel.label : '';
  root.querySelector('.combo-clear').classList.toggle('has-value', !!sel);
}
function revertComboText(root) {
  const entry = comboEntry(root);
  if (!entry) return;
  const hidden = root.querySelector('.combo-value');
  const text = root.querySelector('.combo-text');
  const exact = entry.options.find(o => o.label.toLowerCase() === text.value.trim().toLowerCase());
  if (!hidden.value && exact && text.value.trim()) { chooseCombo(root, exact); return; }
  const sel = entry.options.find(o => String(o.value) === String(hidden.value));
  text.value = sel ? sel.label : '';
  root.querySelector('.combo-clear').classList.toggle('has-value', !!sel || !!text.value);
}
function moveComboActive(root, delta) {
  const entry = comboEntry(root);
  if (!entry?.filtered?.length) return;
  const next = Math.min(entry.filtered.length - 1,
    Math.max(0, (num(root.dataset.activeIndex) || 0) + delta));
  root.dataset.activeIndex = String(next);
  root.querySelectorAll('.combo-option').forEach((el, i) =>
    el.classList.toggle('combo-active', i === next));
  root.querySelectorAll('.combo-option')[next]?.scrollIntoView({ block: 'nearest' });
}
document.addEventListener('focusin', event => {
  const root = event.target.closest?.('.combo');
  if (root && event.target.classList.contains('combo-text')) openCombo(root);
});
document.addEventListener('input', event => {
  if (!event.target.classList?.contains('combo-text')) return;
  const root = event.target.closest('.combo');
  root.querySelector('.combo-value').value = ''; // typed text is not a pick yet
  root.querySelector('.combo-clear').classList.toggle('has-value', !!event.target.value);
  openCombo(root, event.target.value);
});
document.addEventListener('focusout', event => {
  const root = event.target.closest?.('.combo');
  if (!root || root.contains(event.relatedTarget)) return;
  closeCombo(root);
  revertComboText(root);
});
document.addEventListener('mousedown', event => {
  const option = event.target.closest?.('.combo-option');
  if (option) {
    event.preventDefault();
    const root = option.closest('.combo');
    chooseCombo(root, comboEntry(root)?.filtered?.[num(option.dataset.index)]);
    return;
  }
  const clear = event.target.closest?.('.combo-clear');
  if (clear) { event.preventDefault(); clearCombo(clear.closest('.combo')); return; }
  const chevron = event.target.closest?.('.combo-chevron');
  if (chevron) {
    event.preventDefault();
    const root = chevron.closest('.combo');
    // Chevron toggles like every other menu button: open -> close, closed -> open.
    if (comboIsOpen(root)) { closeCombo(root); revertComboText(root); return; }
    root.querySelector('.combo-text').focus();
    openCombo(root);
  }
});
document.addEventListener('click', event => {
  const root = event.target.closest?.('.combo');
  if (!root) { document.querySelectorAll('.combo').forEach(closeCombo); return; }
  if (event.target.closest('.combo-option') || event.target.closest('.combo-clear') || event.target.closest('.combo-chevron')) {
    event.preventDefault(); // stop <label> activation re-focusing/reopening
    return;
  }
  if (event.target.classList.contains('combo-text')) openCombo(root);
});
document.addEventListener('mouseover', event => {
  const option = event.target.closest?.('.combo-option');
  if (!option) return;
  const root = option.closest('.combo');
  root.dataset.activeIndex = option.dataset.index;
  root.querySelectorAll('.combo-option').forEach((el, i) =>
    el.classList.toggle('combo-active', i === num(option.dataset.index)));
});
document.addEventListener('keydown', event => {
  if (!event.target.classList?.contains('combo-text')) return;
  const root = event.target.closest('.combo');
  const entry = comboEntry(root);
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (!comboIsOpen(root)) openCombo(root);
    else moveComboActive(root, event.key === 'ArrowDown' ? 1 : -1);
  } else if (event.key === 'Enter' && comboIsOpen(root)) {
    event.preventDefault();
    const active = entry?.filtered?.[num(root.dataset.activeIndex)];
    if (active) chooseCombo(root, active);
    else revertComboText(root);
  } else if (event.key === 'Escape' && comboIsOpen(root)) {
    event.preventDefault();
    event.stopPropagation(); // keep the modal open; only close the list
    closeCombo(root);
    revertComboText(root);
  } else if (event.key === 'Tab') {
    closeCombo(root);
    revertComboText(root);
  }
}, true);

// ------------------------------------------------- shared option builders
function fmtTime(value) {
  if (!value) return '';
  const m = String(value).trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?$/);
  if (!m) return String(value).trim();
  let hour = num(m[1]);
  let suffix = m[3] ? m[3].toUpperCase() : '';
  if (!suffix) { suffix = hour >= 12 ? 'PM' : 'AM'; hour = hour % 12 || 12; }
  return `${hour}:${m[2]} ${suffix}`;
}
function slotLabel(slot) {
  if (!slot) return '';
  const range = [fmtTime(slot.startTime), fmtTime(slot.endTime)].filter(Boolean).join(' – ');
  return range || slot.name || '';
}
function sortedSlots() {
  return [...(state.slots || [])].filter(t => t.isActive !== false)
    .sort((a, b) => String(a.startTime || a.name).localeCompare(String(b.startTime || b.name)));
}
function timeSlotComboOptions() {
  return sortedSlots().map(t => ({
    value: t.id, label: slotLabel(t),
    sub: t.sessionType || '', search: `${t.name || ''} ${t.sessionType || ''}`
  }));
}
// Stage fee label only — never a total of all months/stages.
function courseFeeLabel(c) {
  if (!c) return '';
  if (isDiplomaCourse(c.name)) return '$15.00 / stage';
  const items = [...(feeStructureFor(c.id)?.items || [])]
    .sort((a, b) => num(a.sequenceOrder) - num(b.sequenceOrder));
  if (items.length > 1)
    return items.map(i => money(i.amount)).join(' / ') + ' per month';
  return money(c.defaultFee);
}
function courseComboOptions(courses, withFee = false) {
  return (courses || []).map(c => ({
    value: c.id, label: c.name,
    sub: [c.code, c.categoryName, withFee ? courseFeeLabel(c) : ''].filter(Boolean).join(' · '),
    search: `${c.code || ''} ${c.categoryName || ''}`
  }));
}
function batchComboOptions(intakes) {
  return (intakes || []).map(i => ({
    value: i.id, label: i.name,
    sub: [i.registrationOpen ? 'Open' : 'Closed',
      i.startDate ? `${fmtDate(i.startDate)} – ${fmtDate(i.endDate)}` : ''].filter(Boolean).join(' · '),
    search: i.code || ''
  }));
}
function moduleComboOptions(course) {
  return (course?.modules || []).map(m => ({
    value: m.id, label: m.name,
    sub: [m.sequenceOrder ? `Component ${num(m.sequenceOrder)}` : '',
      m.examRequired ? 'Has exam' : ''].filter(Boolean).join(' · ')
  }));
}
// Course + component filter: big course sections with their components
// grouped underneath. Value is "course:<id>" (whole course) or
// "module:<id>" (one component, e.g. Diploma in ICT -> Multimedia).
function courseComponentFilterOptions(allLabel = 'All courses') {
  const options = [{ value: '', label: allLabel }];
  for (const c of state.courses || []) {
    const modules = [...(c.modules || [])]
      .filter(m => m.isActive !== false)
      .sort((a, b) => num(a.sequenceOrder) - num(b.sequenceOrder));
    options.push({ value: `course:${c.id}`, label: c.name, group: c.name,
      sub: modules.length ? 'Whole course — all components' : (c.categoryName || ''),
      search: `${c.code || ''} ${c.categoryName || ''}` });
    for (const m of modules) {
      options.push({ value: `module:${m.id}`, label: `↳ ${m.name}`, group: c.name,
        sub: c.name, search: `${c.name} ${m.name}`, allowDuplicateLabel: true });
    }
  }
  return options;
}
function parseCourseComponentFilter(value) {
  const [kind, id] = String(value || '').split(':');
  return { courseId: kind === 'course' ? num(id) : 0,
    moduleId: kind === 'module' ? num(id) : 0 };
}
function courseComponentFilterLabel(value) {
  const { courseId, moduleId } = parseCourseComponentFilter(value);
  if (moduleId) {
    for (const c of state.courses || []) {
      const m = (c.modules || []).find(x => num(x.id) === moduleId);
      if (m) return `${c.name} · ${m.name}`;
    }
  }
  if (courseId) return (state.courses || []).find(c => num(c.id) === courseId)?.name || '';
  return '';
}
function matchesCourseComponentFilter(value, courseId, moduleId) {
  const f = parseCourseComponentFilter(value);
  if (f.moduleId) return num(moduleId) === f.moduleId;
  if (f.courseId) return num(courseId) === f.courseId;
  return true;
}
// Month filter options: months present in payments/intakes plus a
// rolling window, newest useful first (current month on top area).
function monthFilterOptions(allLabel = 'All months') {
  const months = new Set();
  const now = new Date();
  for (let i = -6; i <= 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    months.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  for (const p of state.payments || []) {
    if (/^\d{4}-\d{2}/.test(p.feeMonth || '')) months.add(String(p.feeMonth).slice(0, 7));
    if (/^\d{4}-\d{2}/.test(p.paymentDate || '')) months.add(String(p.paymentDate).slice(0, 7));
  }
  for (const i of state.intakes || []) {
    if (/^\d{4}-\d{2}/.test(i.startDate || '')) months.add(String(i.startDate).slice(0, 7));
  }
  return [{ value: '', label: allLabel },
    ...[...months].sort().map(m => ({ value: m, label: formatFeeMonth(m) }))];
}
function paymentInMonth(p, month) {
  if (!month) return true;
  return String(p.feeMonth || '').slice(0, 7) === month ||
    (!p.feeMonth && String(p.paymentDate || '').slice(0, 7) === month);
}
function roomComboOptions(rooms) {
  return (rooms || []).map(r => ({
    value: r.id, label: r.name, sub: `${num(r.capacity)} seats${r.status ? ' · ' + r.status : ''}`
  }));
}
function instructorComboOptions(instructors) {
  return (instructors || []).map(i => ({
    value: i.id, label: i.name, sub: i.specialization || '', search: i.phone || ''
  }));
}
function studentComboLabel(s) {
  return [s.studentId || s.studentCode || s.id, s.fullName || s.studentName,
    s.phone || s.studentPhone || 'no phone'].filter(Boolean).join(' · ');
}
function studentComboOptions(students) {
  return (students || []).map(s => ({
    value: s.id, label: s.fullName || studentComboLabel(s), avatar: initials(s.fullName),
    sub: [s.studentId || s.studentCode || s.id, s.phone || 'no phone', s.latestCourse, s.latestIntake]
      .filter(Boolean).join(' · '),
    search: `${s.fullName || ''} ${s.studentId || ''} ${s.phone || ''}`
  }));
}
// Section label everywhere: time · component/course · batch · branch ·
// room · teacher (only the parts that exist, never repeated).
function sectionById(id) { return (state.sections || []).find(s => s.id === num(id)) || null; }
function scheduleTimeLabel(sc) {
  if (!sc) return '';
  if (sc.startTime || sc.endTime) {
    return [fmtTime(sc.startTime), fmtTime(sc.endTime)].filter(Boolean).join(' – ');
  }
  return String(sc.timeSlot || '').trim();
}
function timeLabelForSection(sec) {
  if (!sec) return '';
  if (sec.classTimeLabel || sec.timeLabel) return sec.classTimeLabel || sec.timeLabel;
  return [...new Set((sec.schedules || []).map(scheduleTimeLabel).filter(Boolean))].join(', ');
}
// Minutes after midnight of a section's earliest class time (for sorting
// time-first lists); sections with no time sort last.
function sectionTimeSortKey(sec) {
  let best = 24 * 60 + 1;
  const labelMatch = String(sec?.classTimeLabel || sec?.timeLabel || '').match(/(\d{1,2}):(\d{2})\s*([AaPp][Mm])?/);
  if (labelMatch) { let hh = num(labelMatch[1]); const suf = (labelMatch[3] || '').toUpperCase(); if (suf === 'PM' && hh < 12) hh += 12; if (suf === 'AM' && hh === 12) hh = 0; best = Math.min(best, hh * 60 + num(labelMatch[2])); }
  for (const sc of sec?.schedules || []) {
    const raw = String(sc.startTime || sc.timeSlot || '');
    const m = raw.match(/(\d{1,2}):(\d{2})\s*([AaPp][Mm])?/);
    if (!m) continue;
    let hour = num(m[1]);
    const suffix = (m[3] || '').toUpperCase();
    if (suffix === 'PM' && hour < 12) hour += 12;
    if (suffix === 'AM' && hour === 12) hour = 0;
    best = Math.min(best, hour * 60 + num(m[2]));
  }
  return best;
}
// The one label used for a section everywhere it is picked or listed:
// time · component/course · batch · branch (· room · teacher).
// Built from parts, never from the legacy section name, so two sections
// that only differ by an old "Afternoon"/"Evening" name stop looking
// identical -- their real times tell them apart.
function sectionDisplayParts(sec) {
  if (!sec) return { time: '', component: '', course: '', batch: '', branch: '', room: '', teacher: '' };
  const firstSchedule = (sec.schedules || [])[0] || {};
  return {
    time: timeLabelForSection(sec),
    component: sec.moduleName || '',
    course: sec.courseName || '',
    batch: sec.intakeName || '',
    branch: sec.branchName || branchNameById(sec.branchId),
    room: sec.roomName || firstSchedule.roomName || firstSchedule.room || '',
    teacher: sec.instructorName || firstSchedule.instructorName || firstSchedule.instructor || ''
  };
}
function sectionDisplayLabel(sec, includeRoomTeacher = false) {
  if (!sec) return '';
  const p = sectionDisplayParts(sec);
  const parts = [p.time || 'No time set', p.component || p.course, p.batch, p.branch];
  if (includeRoomTeacher) parts.push(p.room, p.teacher);
  const seen = new Set();
  const label = parts.filter(part => {
    const key = String(part || '').trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key); return true;
  }).join(' · ');
  return label || sec.sectionName || 'Section';
}
function sectionLabel(sec) {
  if (!sec) return '';
  if (sec.label || sec.sectionLabel) return sec.label || sec.sectionLabel;
  const firstSchedule = (sec.schedules || [])[0] || {};
  const parts = [timeLabelForSection(sec), sec.moduleName || sec.courseName,
    sec.intakeName, sec.branchName || branchNameById(sec.branchId),
    sec.roomName || firstSchedule.roomName,
    sec.instructorName || firstSchedule.instructorName];
  const seen = new Set();
  return parts.filter(p => {
    const key = String(p || '').trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key); return true;
  }).join(' · ');
}
function sectionComboOption(sec) {
  const count = sec.studentCount ?? sec.enrolledCount;
  return {
    value: sec.id ?? sec.sectionId,
    label: sectionDisplayLabel(sec),
    sub: [count !== undefined && count !== null ? `${num(count)} students` : '',
      sec.sectionName,
      sec.maxCapacity ? `${num(sec.enrolledCount)}/${num(sec.maxCapacity)} seats` : '']
      .filter(Boolean).join(' · '),
    search: [sec.sectionName, sec.courseName, sec.moduleName, sec.intakeName,
      sec.branchName, sec.roomName, sec.instructorName,
      timeLabelForSection(sec)].filter(Boolean).join(' ')
  };
}
// Does this enrollment/student actually have a class time? Legacy rows
// carry the literal label "Unassigned", which must not count as a time.
function enrollmentHasTime(e) {
  if (!e) return false;
  if (e.primarySectionId || e.timeSlotId) return true;
  if ((e.schedules || []).length) return true;
  if (String(e.classTimeLabel || '').trim()) return true;
  const label = String(e.primarySectionLabel || e.sectionName || '').trim();
  return !!label && !/unassigned/i.test(label);
}
function studentHasTime(s, e) {
  if (enrollmentHasTime(e)) return true;
  if (!s) return false;
  if (s.primarySectionId) return true;
  if (String(s.classTimeLabel || '').trim()) return true;
  const label = String(s.primarySectionLabel || '').trim();
  return !!label && !/unassigned/i.test(label);
}
function noTimeBadge() { return badge('No time assigned', 'amber'); }
function enrollmentSectionLabel(e) {
  if (!e) return '';
  const known = e.primarySectionId ? sectionById(e.primarySectionId) : null;
  if (known) return sectionDisplayLabel(known);
  const label = String(e.primarySectionLabel || e.sectionName || '').trim();
  return /unassigned/i.test(label) ? '' : label;
}
function enrollmentTimeLabel(e) {
  if (!e) return '';
  return e.classTimeLabel || timeLabelForSection(sectionById(e.primarySectionId)) || '';
}
function enrollmentComboOptions(list) {
  return (list || []).map(e => {
    const student = (state.students || []).find(s => s.id === e.studentId);
    const name = e.studentName || student?.fullName || '';
    return {
      value: e.id, label: name, avatar: initials(name),
      sub: [e.studentCode || student?.studentId, e.studentPhone || student?.phone || 'no phone',
        e.courseName, e.moduleName, e.intakeName,
        num(e.dueNowAmount) > 0 ? `due now ${money(e.dueNowAmount)}` : (e.allStagesPaid ? 'all stages paid' : 'up to date')]
        .filter(Boolean).join(' · '),
      search: `${name} ${e.studentCode || ''} ${e.studentPhone || ''} ${e.courseName || ''} ${e.intakeName || ''} ${e.branchName || ''}`
    };
  });
}
// Payment stage (Diploma: $15 per component + certificate stage). Prefers
// backend stage fields; falls back to walking the fee structure with the
// amount paid so far. Returns null when nothing is known.
function isDiplomaCourse(name) { return /diploma/i.test(String(name || '')); }
function stageInfo(source, courseId, totalPaid) {
  if (source && (source.currentStageLabel || source.currentStageDue !== undefined ||
      source.paidStages !== undefined || source.totalStages !== undefined)) {
    return {
      label: source.currentStageLabel || '',
      due: source.currentStageDue !== undefined && source.currentStageDue !== null
        ? num(source.currentStageDue) : null,
      paidStages: source.paidStages, totalStages: source.totalStages
    };
  }
  const items = [...(feeStructureFor(courseId)?.items || [])]
    .sort((a, b) => num(a.sequenceOrder) - num(b.sequenceOrder));
  if (!items.length) return null;
  let paidLeft = num(totalPaid), paidStages = 0;
  for (const item of items) {
    if (paidLeft >= num(item.amount)) { paidLeft -= num(item.amount); paidStages++; }
    else return { label: item.itemName, due: num(item.amount) - paidLeft, paidStages, totalStages: items.length };
  }
  return { label: 'All stages paid', due: 0, paidStages, totalStages: items.length };
}
function stageText(info) {
  if (!info) return '';
  const parts = [];
  if (info.label) parts.push(info.label);
  if (info.due !== null && info.due !== undefined) {
    parts.push(num(info.due) > 0 ? `${money(info.due)} due` : 'nothing due');
  }
  if (info.totalStages) parts.push(`${num(info.paidStages)}/${num(info.totalStages)} stages paid`);
  return parts.join(' · ');
}
function formButtons(submitLabel) {
  return `<div class="fk-form-foot fk-span-2">
    <button type="button" onclick="requestCloseModal()" class="btn btn-secondary">Cancel</button>
    <button type="submit" class="btn btn-primary">${esc(submitLabel)}</button></div>`;
}
async function submitForm(event, handler) {
  event.preventDefault();
  const form = event.target;
  form.noValidate = true;
  if (!fkValidateForm(form)) return;
  const submit = form.querySelector('[type="submit"]');
  const originalLabel = submit?.innerHTML;
  if (submit) {
    submit.disabled = true;
    submit.setAttribute('aria-busy', 'true');
    submit.innerHTML = `<span class="fk-spinner" aria-hidden="true"></span> Saving…`;
  }
  try {
    await handler(new FormData(form), form);
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (submit && document.body.contains(submit)) {
      submit.disabled = false;
      submit.removeAttribute('aria-busy');
      submit.innerHTML = originalLabel;
    }
  }
}
function confirmAction(title, message, confirmLabel = 'Confirm', opts = {}) {
  return new Promise(resolve => {
    closeRowMenus();
    const danger = /delete|discard|void|revoke|remove/i.test(confirmLabel + ' ' + title);
    const returnFocus = document.activeElement;
    const backdrop = document.createElement('div');
    backdrop.className = 'swal-backdrop';
    backdrop.innerHTML = `<div class="swal-card" role="alertdialog" aria-modal="true"
        aria-labelledby="swal-title" aria-describedby="swal-message">
      <div class="swal-icon ${danger ? 'swal-icon-danger' : 'swal-icon-warning'}" aria-hidden="true">
        <i class="fa-solid ${danger ? 'fa-trash' : 'fa-triangle-exclamation'}"></i></div>
      <h3 class="swal-title" id="swal-title"></h3>
      <p class="swal-message" id="swal-message"></p>
      <div class="swal-actions">
        <button type="button" class="btn btn-secondary" data-swal-cancel>Cancel</button>
        <button type="button" class="btn ${danger ? 'btn-destructive' : 'btn-primary'}" data-swal-ok></button>
      </div></div>`;
    backdrop.querySelector('#swal-title').textContent = title;
    backdrop.querySelector('#swal-message').textContent = message;
    backdrop.querySelector('[data-swal-ok]').textContent = confirmLabel;
    if (opts.cancelLabel) {
      backdrop.querySelector('[data-swal-cancel]').textContent = opts.cancelLabel;
    }
    document.body.appendChild(backdrop);
    refreshIcons();
    const cancelBtn = backdrop.querySelector('[data-swal-cancel]');
    const okBtn = backdrop.querySelector('[data-swal-ok]');
    let settled = false;
    const finish = value => {
      if (settled) return; settled = true;
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
      if (returnFocus?.focus) returnFocus.focus();
      resolve(value);
    };
    const onKey = event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(false); }
      else if (event.key === 'Tab') {
        event.preventDefault();
        (document.activeElement === cancelBtn ? okBtn : cancelBtn).focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    cancelBtn.onclick = () => finish(false);
    okBtn.onclick = () => finish(true);
    backdrop.addEventListener('click', event => { if (event.target === backdrop) finish(false); });
    cancelBtn.focus(); // safe default for destructive actions
  });
}
function reasonPrompt(title, label) {
  return new Promise(resolve => {
    openModal(modalShell(title, `
      <form id="reason-form">
        ${field(label, textareaInput('reason', '', 'required maxlength="2000"'))}
        ${formButtons('Confirm')}
      </form>`), 'sm');
    document.getElementById('reason-form').addEventListener('submit', event => {
      event.preventDefault();
      if (!fkValidateForm(event.target)) return;
      const reason = new FormData(event.target).get('reason').toString().trim();
      closeModal();
      resolve(reason || null);
    });
  });
}
function btn(label, onclick, tone = 'secondary', icon = '') {
  const variants = { green: 'primary', primary: 'primary', slate: 'secondary', secondary: 'secondary',
    dark: 'secondary', amber: 'secondary', ghost: 'ghost', red: 'ghost', destructive: 'destructive' };
  const variant = variants[tone] || 'secondary';
  return `<button type="button" onclick="${onclick}" class="btn btn-${variant} btn-sm">${icon ? `<i class="fa-solid ${icon}"></i>` : ''}${esc(label)}</button>`;
}
function primaryBtn(label, onclick, icon = '') {
  return `<button type="button" onclick="${onclick}" class="btn btn-primary">${icon ? `<i class="fa-solid ${icon}"></i>` : ''}${esc(label)}</button>`;
}

const ROW_ICONS = {
  view: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3.5a2.8 2.8 0 1 1 4 4L8.5 20 3 21.5 4.5 16Z"/><path d="m14.5 6 3.5 3.5"/></svg>',
  delete: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>'
};
// Pro row actions (reference): exactly three line icons + one menu, always
// visible — eye (view), pencil (edit), trash (delete/void/revoke), then ⋯
// for everything else. A slot the role cannot use stays visible but disabled
// with the reason as its tooltip, so the pattern never collapses or hides.
function rowActions(items, opts = {}) {
  const all = items.filter(Boolean);
  const slot = item => {
    const l = item.label.toLowerCase();
    if (/^(view|receipt|students)/.test(l)) return 'view';
    if (/^edit/.test(l)) return 'edit';
    if (/^(delete|revoke|void|clear)/.test(l)) return 'delete';
    return 'more';
  };
  const bySlot = {}, overflow = [];
  for (const item of all) {
    const k = slot(item);
    if (k !== 'more' && !bySlot[k]) bySlot[k] = item;
    else overflow.push(item);
  }
  const defaults = { view: 'View', edit: 'Edit', delete: 'Delete' };
  const btns = ['view', 'edit', 'delete'].map(k => {
    const item = bySlot[k];
    if (!item) {
      const reason = (opts.disabled || {})[k] || `${defaults[k]} not available`;
      return `<button type="button" class="row-action-btn row-action-disabled" disabled
        title="${esc(reason)}" aria-label="${esc(reason)}" data-tooltip="${esc(reason)}">${ROW_ICONS[k]}</button>`;
    }
    return `<button type="button" class="row-action-btn${item.danger || k === 'delete' ? ' row-action-danger' : ''}"
      title="${esc(item.label)}" aria-label="${esc(item.label)}" data-tooltip="${esc(item.label)}"
      onclick="event.stopPropagation();${item.onclick}">${ROW_ICONS[k]}</button>`;
  }).join('');
  // Menu always present: overflow actions, or the labelled row actions when
  // there is nothing extra (same handlers, readable on touch).
  const menuItems = overflow.length ? overflow : all;
  return `<span class="row-actions">${btns}${rowMenu(menuItems)}</span>`;
}
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && document.querySelector('.row-menu-list:not(.hidden)')) {
    event.stopPropagation(); closeRowMenus();
  }
}, true);

let menuSeq = 0;
function rowMenu(items) {
  const id = 'menu-' + (++menuSeq);
  const visible = items.filter(Boolean);
  if (!visible.length) return '';
  return `<span class="row-menu"><button type="button" class="row-action-btn" title="More actions" data-tooltip="More actions" aria-haspopup="menu"
      aria-expanded="false" aria-label="More actions" onclick="toggleRowMenu(event, '${id}')">${ROW_ICONS.more}</button>
    <span id="${id}" class="row-menu-list hidden" role="menu">${visible.map(item =>
      `<button type="button" role="menuitem" class="${item.danger ? 'menu-danger' : ''}"
        onclick="closeRowMenus();${item.onclick}">${item.icon ? `<i class="fa-solid ${item.icon}"></i>` : ''}${esc(item.label)}</button>`).join('')}
    </span></span>`;
}
function toggleRowMenu(event, id) {
  event.stopPropagation();
  const trigger = event.currentTarget;
  const list = document.getElementById(id);
  if (!list) return;
  const wasOpen = list.classList.contains('row-menu-portal') && !list.classList.contains('hidden');
  closeRowMenus();
  if (wasOpen) return;
  // Portal to <body>: inside the table, overflow-x:auto + overflow:hidden
  // clipped this menu (hidden behind sidebar / cut off on last rows).
  // Remember its home so closeRowMenus can put it back: the Quick add and
  // user menus are static page elements, not re-rendered rows, so deleting
  // the portalled list (the old cleanup) killed those buttons after one use.
  list._menuHome = list.parentElement;
  list._menuNext = list.nextElementSibling;
  list.classList.add('row-menu-portal');
  document.body.appendChild(list);
  list.classList.remove('hidden');
  const rect = trigger.getBoundingClientRect();
  const width = list.offsetWidth, height = list.offsetHeight;
  const margin = 12;
  let left = Math.min(rect.right - width, window.innerWidth - width - margin);
  left = Math.max(margin, left);
  let top = rect.bottom + 4;
  if (top + height > window.innerHeight - margin) top = Math.max(margin, rect.top - height - 4);
  list.style.left = left + 'px';
  list.style.top = top + 'px';
  trigger.setAttribute('aria-expanded', 'true');
  list.dataset.triggerId = trigger.id || '';
  list.querySelector('button')?.focus({ preventScroll: true });
}
function closeRowMenus() {
  document.querySelectorAll('.row-menu-list').forEach(el => {
    el.classList.add('hidden');
    if (!el.classList.contains('row-menu-portal')) return;
    el.classList.remove('row-menu-portal');
    el.style.left = '';
    el.style.top = '';
    // Restore to its home (static Quick add / user menus live there and must
    // survive every open/close). Only a menu whose home was re-rendered away
    // while open is a true orphan and gets removed.
    if (el._menuHome?.isConnected) {
      el._menuHome.insertBefore(el,
        el._menuNext?.isConnected && el._menuNext.parentElement === el._menuHome
          ? el._menuNext : null);
    } else {
      el.remove();
    }
    el._menuHome = null;
    el._menuNext = null;
  });
  document.querySelectorAll('.row-menu > button[aria-expanded="true"]')
    .forEach(el => el.setAttribute('aria-expanded', 'false'));
}
document.addEventListener('click', closeRowMenus);
window.addEventListener('resize', closeRowMenus);
document.addEventListener('scroll', event => {
  if (!event.target.closest?.('.row-menu-portal')) closeRowMenus();
}, true);
function filterChips(chips) {
  const active = chips.filter(c => c.value);
  if (!active.length) return '';
  return `<div class="flex flex-wrap gap-2 mb-3">${active.map(c =>
    `<span class="filter-chip">${esc(c.label)}: ${esc(c.value)}<button type="button" aria-label="Clear ${esc(c.label)} filter" onclick="${c.clear}">×</button></span>`).join('')}</div>`;
}
function pageHeader(title, hint, actionsHtml = '') {
  // Page title lives in the top bar (single H1); this is the toolbar row.
  return `<div class="toolbar" aria-label="${esc(title)} actions">
    <p class="text-sm" style="color:var(--text-2)">${esc(hint)}</p><span class="spacer"></span>${actionsHtml}</div>`;
}
function searchBox(value, oninput, placeholder) {
  return `<div class="fk-search">
    <i class="fa-solid fa-magnifying-glass fk-search-icon" aria-hidden="true"></i>
    ${textInput('search', value, `oninput="${esc(oninput)}" placeholder="${esc(placeholder)}"`, { ariaLabel: placeholder })}
  </div>`;
}
// Toolbar filter: plain Select up to 12 options, searchable Combobox above.
function filterControl(name, label, value, options, onchange) {
  const normalized = options.map(([v, l]) => ({ value: v, label: l }));
  return `<div class="fk-toolbar-control">${comboInput(name, normalized, value,
    { placeholder: label, onchange })}</div>`;
}
function tableWrap(headers, rowsHtml, options = {}) {
  // Server-paged tables (Students / Payments ledger) get no client
  // pager and no page-only header sorting; mobile card labels are
  // still applied by enhanceTables. The server pager renders below.
  if (options.serverPaged) {
    const cols = options.colWidths ? `<colgroup>${options.colWidths.map(w => `<col style="width:${w}%">`).join('')}</colgroup>` : '';
    return `<div class="ds-table-wrap"><div class="ds-table-scroll"><table class="ds-table ${options.className || ''}" data-server-paged="1">${cols}
      <thead><tr>${headers.map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${rowsHtml}</tbody></table></div></div>`;
  }
  return `<div class="ds-table-wrap"><div class="ds-table-scroll"><table class="ds-table">
      <thead><tr>${headers.map(h => `<th scope="col" tabindex="0" title="Sort by ${esc(h)}">${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${rowsHtml}</tbody></table></div>
    <div class="ds-pagination flex items-center justify-between gap-3 px-4 py-2 text-sm" style="color:var(--text-2)"></div></div>`;
}
function enhanceTables(root = document) {
  root.querySelectorAll('.ds-table').forEach(table => {
    // Mobile labelled cards: copy header text onto each cell as data-label.
    const headers = [...table.querySelectorAll('thead th')].map(th => th.textContent.trim());
    [...(table.tBodies[0]?.rows || [])].forEach(row => {
      let primaryDone = false;
      [...row.cells].forEach((cell, col) => {
        const label = headers[col] || '';
        if (label) cell.dataset.label = label;
        const text = cell.textContent.trim();
        if (!label && cell.querySelector('input[type="checkbox"]')) cell.classList.add('cell-check');
        else if (!label || label === 'Actions') cell.classList.add('cell-action');
        else if (!primaryDone) { cell.classList.add('cell-primary'); primaryDone = true; }
        if (!text && !cell.querySelector('button,input,select,a,.badge')) cell.classList.add('cell-empty');
      });
    });
    if (table.dataset.enhanced) return;
    table.dataset.enhanced = '1';
    if (table.dataset.serverPaged) return; // labels done; server owns paging/sort
    const tbody = table.tBodies[0];
    if (!tbody) return;
    const allRows = [...tbody.rows];
    const pageSize = 25;
    let page = 0;
    const pager = table.closest('.ds-table-wrap')?.querySelector('.ds-pagination');
    const draw = () => {
      const rows = [...tbody.rows];
      rows.forEach((row, i) => { row.style.display = (i >= page * pageSize && i < (page + 1) * pageSize) ? '' : 'none'; });
      if (pager) {
        const pages = Math.max(1, Math.ceil(rows.length / pageSize));
        pager.innerHTML = rows.length > pageSize
          ? `<span>${page * pageSize + 1}–${Math.min(rows.length, (page + 1) * pageSize)} of ${rows.length}</span>
             <span class="flex gap-2"><button type="button" class="btn btn-secondary btn-sm" data-page="-1" ${page === 0 ? 'disabled' : ''}>Previous</button>
             <button type="button" class="btn btn-secondary btn-sm" data-page="1" ${page >= pages - 1 ? 'disabled' : ''}>Next</button></span>`
          : `<span>${plural(rows.length, 'row')}</span>`;
        pager.querySelectorAll('[data-page]').forEach(b => b.onclick = () => { page += num(b.dataset.page); draw(); });
      }
    };
    table.querySelectorAll('thead th').forEach((th, col) => {
      const sort = () => {
        const dir = th.dataset.dir === 'asc' ? -1 : 1;
        th.dataset.dir = dir === 1 ? 'asc' : 'desc';
        [...tbody.rows].sort((a, b) => {
          const av = a.cells[col]?.textContent.trim() || '', bv = b.cells[col]?.textContent.trim() || '';
          const an = parseFloat(av.replace(/[^0-9.-]/g, '')), bn = parseFloat(bv.replace(/[^0-9.-]/g, ''));
          return (Number.isFinite(an) && Number.isFinite(bn) && /\d/.test(av) && /\d/.test(bv)
            ? an - bn : av.localeCompare(bv)) * dir;
        }).forEach(row => tbody.appendChild(row));
        page = 0; draw();
      };
      th.addEventListener('click', sort);
      th.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sort(); } });
    });
    if (allRows.length) draw();
  });
}


// ------------------------------------------------------- mobile layout
function syncBottomNav(view = currentView()) {
  const main = ['dashboard', 'students', 'payments', 'attendance'];
  document.querySelectorAll('.bottom-nav-item').forEach(item => {
    const target = item.dataset.bottomView;
    if (target !== 'more') {
      const side = document.getElementById('nav-' + target);
      item.style.display = side && side.style.display === 'none' ? 'none' : '';
    }
    const active = target === view || (target === 'more' && !main.includes(view));
    item.classList.toggle('bn-active', active);
    if (active && target !== 'more') item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  });
}
function enhanceToolbars(root = document) {
  root.querySelectorAll('.toolbar').forEach(toolbar => {
    if (toolbar.dataset.mobileEnhanced) return;
    const isFilter = el => el.classList?.contains('fk-toolbar-control') ||
      el.classList?.contains('fk-date') || el.classList?.contains('fk-switch-wrap') ||
      (!el.classList?.contains('fk-search') &&
        el.querySelector?.('.fk-combo, .fk-select-wrap, .fk-date, .fk-switch-wrap'));
    const filters = [...toolbar.children].filter(isFilter);
    if (filters.length < 2) return;
    toolbar.dataset.mobileEnhanced = '1';
    const wrap = document.createElement('div');
    wrap.className = 'mobile-filters';
    filters[0].before(wrap);
    filters.forEach(el => wrap.appendChild(el));
    const activeCount = [...wrap.querySelectorAll('input[type="hidden"], select')]
      .filter(el => el.value && el.value !== 'false').length;
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'filters-toggle';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.innerHTML = `<i class="fa-solid fa-filter" aria-hidden="true"></i>Filters` +
      (activeCount ? `<span class="filters-count">${activeCount}</span>` : '');
    toggle.addEventListener('click', () => {
      const open = wrap.classList.toggle('open');
      toggle.setAttribute('aria-expanded', String(open));
    });
    wrap.before(toggle);
  });
}

// ----------------------------------------------------------------- dashboard
function renderDashboard() {
  const d = state.dashboard || {};
  const stats = d.stats || {};
  const kpis = [
    ['fa-graduation-cap', 'Total Students', num(d.totalStudents), `${num(d.activeStudents)} active`],
    ['fa-user-check', 'Students in Courses', num(d.activeEnrollments), `${num(stats.newRegistrationsThisMonth)} new this month`],
    ['fa-wallet', 'Collected This Month', money(d.monthlyRevenue), `${money(stats.todaysPayments)} today`],
    ['fa-scale-balanced', 'Due Now', money(d.dueNowAmount ?? stats.dueNowAmount), 'Unpaid stages already due'],
    ['fa-book-open', 'Active Courses', num(stats.activeCourses), `${num(stats.upcomingExams)} exams coming up`],
    ['fa-calendar-check', 'Current Intake', stats.currentIntake?.name || d.currentIntake?.name || '—', 'Registration open']
  ];
  const classes = d.todaysClasses || [];
  const recentPayments = d.recentPayments || [];
  const recentStudents = d.recentRegistrations || [];
  return `
    <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 mb-6">
      ${kpis.map(([icon, label, value, hint]) => `
        <div class="bg-white rounded-2xl border border-slate-200 p-5 flex gap-4">
          <div class="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center text-xl flex-shrink-0"><i class="fa-solid ${icon}"></i></div>
          <div class="min-w-0"><p class="text-xs font-bold text-slate-500 uppercase tracking-wide">${esc(label)}</p>
          <p class="text-2xl font-semibold text-slate-900 truncate">${esc(value)}</p>
          <p class="text-xs text-slate-400 truncate">${esc(hint)}</p></div>
        </div>`).join('')}
    </div>
    <div class="flex flex-wrap gap-2 mb-6">
      ${primaryBtn('Register student', 'openStudentForm()', 'fa-user-plus')}
      ${btn('Record payment', 'openPaymentForm()', 'secondary', 'fa-dollar-sign')}
      ${btn('Live timetable', "navigate('timetable')", 'secondary', 'fa-calendar-clock')}
    </div>
    <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <section class="card">
        <h4 class="font-semibold text-slate-900 mb-4">Today’s Classes</h4>
        ${classes.length ? `<div class="space-y-3">${classes.map(c => `
          <div class="flex gap-3 items-start border border-slate-100 rounded-xl p-3">
            <div class="text-center rounded-lg px-2.5 py-2 text-xs font-semibold" style="background:var(--brand-50);color:var(--brand-700)">${esc(c.timeSlot || '')}</div>
            <div class="min-w-0"><p class="font-bold text-slate-900 truncate">${esc(c.courseName)} ${c.moduleName ? '· ' + esc(c.moduleName) : ''}</p>
            <p class="text-xs text-slate-500 truncate">${esc(c.sectionName)} · ${esc(c.room)} · ${esc(c.instructor)}</p></div>
          </div>`).join('')}</div>`
        : '<p class="text-sm text-slate-500">No classes scheduled for today.</p>'}
      </section>
      <section class="card">
        <div class="flex items-center justify-between mb-4"><h4 class="font-semibold text-slate-900">Recent Payments</h4>
        ${btn('Ledger', "navigate('payments')")}</div>
        ${recentPayments.length ? `<div class="space-y-3">${recentPayments.map(p => `
          <div class="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div class="min-w-0"><p class="font-bold text-slate-900 truncate">${esc(p.studentName)}</p>
            <p class="text-xs text-slate-500 truncate">${esc(p.courseName)} · ${esc(p.paymentMethod)} · ${fmtDate(p.paymentDate)}</p></div>
            <div class="text-right flex-shrink-0"><p class="font-semibold text-emerald-700">${money(p.amount)}</p>
            <button class="text-xs font-bold text-slate-500 hover:text-slate-900" onclick="showReceiptModal('${esc(p.receiptNumber)}')">${esc(p.receiptNumber)}</button></div>
          </div>`).join('')}</div>`
        : '<p class="text-sm text-slate-500">No payments recorded yet.</p>'}
      </section>
      <section class="bg-white rounded-2xl border border-slate-200 p-5 xl:col-span-2">
        <div class="flex items-center justify-between mb-4"><h4 class="font-semibold text-slate-900">Recent Registrations</h4>
        ${btn('All Students', "navigate('students')")}</div>
        ${recentStudents.length ? tableWrap(['Student', 'Phone', 'Registered', 'Status', ''],
          recentStudents.map(s => `<tr>
            <td class="px-4 py-3"><span class="font-bold text-slate-900">${esc(s.fullName)}</span>
              <span class="block text-xs text-slate-400 font-mono">${esc(s.studentId)}</span></td>
            <td class="px-4 py-3">${esc(s.phone || '—')}</td>
            <td class="px-4 py-3">${fmtDate(s.registrationDate)}</td>
            <td class="px-4 py-3">${statusBadge(s.status)}</td>
            <td class="px-4 py-3 text-right">${s.id ? rowActions([{label:'View profile',icon:'fa-eye',onclick:`viewStudent(${num(s.id)})`},{label:'Edit',icon:'fa-pen',onclick:`openStudentForm(${num(s.id)})`},{label:'Transfer branch',icon:'fa-arrow-right-arrow-left',onclick:`openTransferBranch(${num(s.id)})`},isManager() ? {label:'Delete',icon:'fa-trash',danger:true,onclick:`deleteStudent(${num(s.id)})`} : null], { disabled: { delete: 'Delete — Manager only' } }) : ''}</td>
          </tr>`).join(''))
        : '<p class="text-sm text-slate-500">No students registered yet.</p>'}
      </section>
    </div>`;
}

// ------------------------------------------------------------------ students
function primaryEnrollmentForStudent(student) {
  const list = (state.enrollments || []).filter(e => e.studentId === student.id);
  return list.find(e => e.status === 'Active') || list[0] || null;
}
function setStudentMonthStatus(value) {
  ui.studentMonthStatus = value;
  if (value && !ui.studentMonth) ui.studentMonth = todayInput().slice(0, 7);
  refreshStudents();
}
function renderStudents() {
  const intakeName = (state.intakes || []).find(i => String(i.id) === String(ui.studentIntake))?.name || '';
  const courseNameFilter = courseComponentFilterLabel(ui.studentCourse);
  // Rows are the current server page, already filtered server-side
  // (search/status/course/component/intake/branch/payment status/
  // fee month). Bulk select-all covers this page only.
  const rows = state.studentPage.data || [];
  ui.visibleEnrollmentIds = rows.map(s => primaryEnrollmentForStudent(s)?.id).filter(Boolean);
  ui.visibleNoTimeEnrollmentIds = rows
    .filter(s => { const e = primaryEnrollmentForStudent(s); return e && !studentHasTime(s, e); })
    .map(s => primaryEnrollmentForStudent(s).id);
  const filterSelect = (label, value, options, onchange) =>
    filterControl('filter' + label.replace(/\s/g, ''), label, value, options, onchange);
  return `<div class="toolbar">
      ${searchBox(ui.studentSearch, "onStudentSearch(this)", 'Search name, ID or phone…')}
      ${filterSelect('Status', ui.studentStatus, [['', 'Status'], ...['Active', 'Inactive', 'Suspended', 'Completed'].map(x => [x, x])],
        'ui.studentStatus=this.value;refreshStudents()')}
      <div class="fk-toolbar-control" style="min-width:220px">${comboInput('studentCourseFilter',
        courseComponentFilterOptions('All courses & components'), ui.studentCourse,
        { placeholder: 'Course / component', forceCombo: true,
          onchange: 'ui.studentCourse=this.value;refreshStudents()' })}</div>
      <div class="fk-toolbar-control">${comboInput('studentMonthFilter',
        monthFilterOptions('All months'), ui.studentMonth,
        { placeholder: 'Month', onchange: 'ui.studentMonth=this.value;refreshStudents()' })}</div>
      ${filterSelect('Month status', ui.studentMonthStatus,
        [['', 'Paid / missing'], ['paid', 'Paid that month'], ['missing', 'Missing that month']],
        'setStudentMonthStatus(this.value)')}
      ${filterSelect('Intake', ui.studentIntake, [['', 'Intake'], ...state.intakes.map(i => [i.id, titleCase(i.name)])],
        'setIntakeScope(this.value)')}
      ${filterSelect('Payment status', ui.studentPayment, [['', 'Payment'], ...['Paid', 'Partial', 'Unpaid', 'Overdue'].map(x => [x, x])],
        'ui.studentPayment=this.value;refreshStudents()')}
      ${filterSelect('Branch', ui.studentBranch, [['', 'Branch'], ...(state.branches || []).map(b => [b.id, titleCase(b.name)])],
        'ui.studentBranch=this.value;refreshStudents()')}
      <span class="text-sm" style="color:var(--text-2)">${plural(state.studentPage.total, 'student')}${state.studentPage.loading || !state.studentPage.loaded ? ' · Loading…' : ''}</span>
      <span class="spacer"></span>
      ${canBulkUpload() ? btn('Bulk upload', 'openBulkUpload()', 'secondary', 'fa-file-arrow-up') : ''}
      ${primaryBtn('Register student', 'openStudentForm()', 'fa-user-plus')}
    </div>
    ${filterChips([
      { label: 'Status', value: ui.studentStatus, clear: "ui.studentStatus='';refreshStudents()" },
      { label: 'Course', value: courseNameFilter, clear: "ui.studentCourse='';refreshStudents()" },
      { label: 'Month', value: ui.studentMonth ? formatFeeMonth(ui.studentMonth) +
          (ui.studentMonthStatus ? ' · ' + ui.studentMonthStatus : '') : '',
        clear: "ui.studentMonth='';ui.studentMonthStatus='';refreshStudents()" },
      { label: 'Intake', value: intakeName, clear: "setIntakeScope('')" },
      { label: 'Payment', value: ui.studentPayment, clear: "ui.studentPayment='';refreshStudents()" },
      { label: 'Branch', value: branchNameById(ui.studentBranch), clear: "ui.studentBranch='';refreshStudents()" }
    ])}
    <details class="card" style="margin-bottom:16px">
      <summary class="font-semibold cursor-pointer">Bulk actions — move batch or assign class time
        <span class="text-sm font-normal" style="color:var(--text-2)">(${Object.keys(ui.enrollmentChecked).length} selected)</span></summary>
      <div class="flex flex-wrap items-end gap-3 mt-4">
        <label class="flex items-center gap-2 text-sm font-semibold" style="min-height:40px">
          ${checkboxInput('onchange="selectAllEnrollments(this.checked)" aria-label="Select all students"')}
          Select all <span id="bulk-count" style="color:var(--text-3)">${Object.keys(ui.enrollmentChecked).length} selected</span></label>
        <div class="flex-1" style="min-width:200px">${field('Move selected to batch',
          comboInput('bulkTargetIntake', batchComboOptions(state.intakes), ui.bulkTargetIntake,
            { placeholder: 'Select target batch', onchange: 'refreshBulkSections(this)' }))}</div>
        <div class="flex-1" style="min-width:220px">${field('Target section',
          `<span id="bulk-section-wrap">${bulkSectionOptions(ui.bulkTargetIntake, ui.bulkTargetSection)}</span>`)}</div>
        ${btn('Move selected', 'bulkMoveEnrollments()', 'secondary', 'fa-arrow-right-arrow-left')}
      </div>
      <div class="flex flex-wrap items-end gap-3 mt-4">
        <div class="flex-1" style="min-width:200px">${field('Assign class time to selected',
          comboInput('bulkAssignTimeSlotId', timeSlotComboOptions(), ui.bulkAssignTimeSlotId,
            { placeholder: 'Select class time', onchange: 'ui.bulkAssignTimeSlotId=this.value' }))}</div>
        ${btn('Assign time', 'bulkAssignTime()', 'secondary', 'fa-clock')}
        ${ui.visibleNoTimeEnrollmentIds.length
          ? btn(`Select ${ui.visibleNoTimeEnrollmentIds.length} with no time`, 'selectNoTimeEnrollments()', 'secondary') : ''}
      </div>
      <p class="text-xs mt-3" style="color:var(--text-3)">Payment history, stage balances and unpaid months move with each student.
        Students with no time assigned do not appear in Attendance.</p>
    </details>
    ${!state.studentPage.loaded && !rows.length ? skeletonRows(5)
    : state.studentPage.error && !rows.length
      ? errorState(state.studentPage.error, "state.studentPage.loaded=false;renderCurrentView()")
    : rows.length ? tableWrap(['', 'Student', 'Contact', 'Course & intake', 'Branch', 'Paid so far', 'Due now', 'Status', 'Payment', 'Actions'],
      rows.map(s => {
        const e = primaryEnrollmentForStudent(s);
        const courseName = s.latestCourse || e?.courseName || '';
        const moduleName = s.moduleName || e?.moduleName || '';
        const hasTime = studentHasTime(s, e);
        const timeSection = hasTime
          ? [s.classTimeLabel || enrollmentTimeLabel(e), moduleName].filter(Boolean).join(' · ')
          : '';
        const info = stageInfo(e || s, e?.courseId, e ? e.totalPaid : s.totalFeesPaid);
        const paid = num(e ? e.totalPaid : s.totalFeesPaid);
        const pct = info?.totalStages ? Math.round(num(info.paidStages) / num(info.totalStages) * 100) : 0;
        const dueNow = num(e?.dueNowAmount ?? s.dueNowAmount);
        return `<tr onclick="viewStudent(${s.id})" style="cursor:pointer">
        <td onclick="event.stopPropagation()">${checkboxInput(
          `data-enrollment-check="1" ${e ? '' : 'disabled title="No course yet"'} ${e ? `onchange="toggleEnrollmentCheck(${e.id}, this.checked)"` : ''} aria-label="Select ${esc(s.fullName)}"`,
          !!(e && ui.enrollmentChecked[e.id]))}</td>
        <td class="nowrap"><span class="flex items-center gap-3"><span class="avatar" aria-hidden="true">${esc(initials(s.fullName))}</span>
          <span><span class="block font-semibold">${esc(titleCase(s.fullName))}</span>
          <span class="block text-xs mono" style="color:var(--text-3)">${esc(s.studentId)}${s.gender ? ' · ' + esc(s.gender) : ''}</span></span></span></td>
        <td class="nowrap">${esc(s.phone || '—')}</td>
        <td>${esc(titleCase(courseName) || '—')}${moduleName ? ` · ${esc(moduleName)}` : ''}
          <span class="block text-xs" style="color:var(--text-3)">${esc(titleCase(s.latestIntake || e?.intakeName || ''))}${timeSection ? ' · ' + esc(timeSection) : ''}</span>
          ${e && !hasTime ? noTimeBadge() : ''}</td>
        <td class="nowrap">${esc(titleCase(s.branchName || branchNameById(s.branchId) || '—'))}</td>
        <td class="num"><span class="nowrap">${money(paid)}</span>
          <span class="progress block mt-1"><span style="display:block;height:100%;width:${pct}%;background:var(--brand)"></span></span>
          ${info && (info.label || info.due !== null) ? `<span class="block text-xs mt-1" style="color:var(--text-2)">${esc(stageText(info))}</span>` : ''}</td>
        <td class="num">${dueNow > 0
          ? `<span class="font-semibold" style="color:var(--danger)">${money(dueNow)}</span>`
          : badge(e?.allStagesPaid ? 'All stages paid' : 'Up to date', 'success')}</td>
        <td>${statusBadge(s.status)}</td>
        <td>${statusBadge(s.paymentStatus || '—')}</td>
        <td class="num" onclick="event.stopPropagation()">${rowActions([
          { label: 'View profile', icon: 'fa-eye', onclick: `viewStudent(${s.id})` },
          { label: 'Edit', icon: 'fa-pen', onclick: `openStudentForm(${s.id})` },
          { label: 'Transfer branch', icon: 'fa-arrow-right-arrow-left', onclick: `openTransferBranch(${s.id})` },
          isManager() ? { label: 'Delete', icon: 'fa-trash', danger: true, onclick: `deleteStudent(${s.id})` } : null
        ], { disabled: { delete: 'Delete — Manager only' } })}</td></tr>`;
      }).join(''), { serverPaged: true, className: 'tbl-fixed', colWidths: [3,16,9.5,14.5,9,10,8,6.5,7,16.5] })
    : emptyState('fa-graduation-cap', 'No students found', 'Register the first student or clear the filters.',
        `<div class="mt-4">${primaryBtn('Register student', 'openStudentForm()', 'fa-user-plus')}</div>`)}
    ${serverPager(state.studentPage, 'student', 'goStudentPage')}`;
}
function renderCurrentViewKeepFocus(input) {
  const pos = input.selectionStart;
  const placeholder = input.placeholder;
  renderCurrentView();
  const inputs = [...document.querySelectorAll('#main-view input')];
  const next = inputs.find(i => i.placeholder === placeholder) || inputs[0];
  if (next) { next.focus({ preventScroll: true }); try { next.setSelectionRange(pos, pos); } catch { /* non-text input */ } }
}


// First payment = first fee-structure item (Basic: Month 1 = $10), else course fee.
const FIRST_PAYMENT_METHODS = ['Cash', 'Zaad', 'E-Dahab', 'Bank Transfer', 'Card'];
function feeStructureFor(courseId) {
  return state.feeStructures.find(f => f.courseId === num(courseId)) || null;
}
function firstPaymentDefault(courseId) {
  const course = state.courses.find(c => c.id === num(courseId));
  const items = [...(feeStructureFor(courseId)?.items || [])]
    .sort((a, b) => num(a.sequenceOrder) - num(b.sequenceOrder));
  return items.length ? num(items[0].amount) : num(course?.defaultFee ?? 0);
}
function firstPaymentSummaryHtml(form) {
  const courseId = form?.querySelector('[name="courseId"]')?.value;
  if (!courseId) return 'Choose a course to see the first stage fee.';
  const fee = firstPaymentDefault(courseId);
  const discount = num(form.querySelector('[name="discount"]')?.value);
  const payment = num(form.querySelector('[name="firstPayment"]')?.value);
  return `First stage <strong>${money(fee)}</strong> − Discount <strong>${money(discount)}</strong>` +
    ` − First payment <strong>${money(payment)}</strong> = First-stage balance <strong>${money(fee - discount - payment)}</strong>`;
}
function refreshFirstPaymentSummary(form) {
  const box = form?.querySelector('#first-payment-summary');
  if (box) box.innerHTML = firstPaymentSummaryHtml(form);
}
function firstPaymentFields(courseId) {
  return `
      ${field('First payment', numberInput('firstPayment', courseId ? firstPaymentDefault(courseId) : '',
        'min="0" step="0.01" oninput="refreshFirstPaymentSummary(this.form)"', { prefix: '$' }))}
      <div class="fk-span-2">${field('Method', paymentMethodTiles('paymentMethod', FIRST_PAYMENT_METHODS, 'Cash'))}</div>
      ${field('Discount', numberInput('discount', 0,
        'min="0" step="0.01" oninput="refreshFirstPaymentSummary(this.form)"', { prefix: '$' }))}
      <div class="fk-summary fk-span-2" id="first-payment-summary">Choose a course to see the first stage fee.</div>`;
}
async function recordFirstPayment(studentId, enrollmentId, fd) {
  const amount = num(fd.get('firstPayment'));
  if (!(amount > 0)) return;
  await apiJson('/api/payments', 'POST', {
    studentId: num(studentId), enrollmentId: num(enrollmentId), amount,
    paymentMethod: fd.get('paymentMethod') || 'Cash',
    idempotencyKey: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random())
  });
}
function refreshFirstPayment(form) {
  const input = form.querySelector('[name="firstPayment"]');
  if (input) input.value = firstPaymentDefault(form.querySelector('[name="courseId"]').value);
  refreshFirstPaymentSummary(form);
}
function moduleField(courseId, selectedModuleId = '', onchange = '') {
  const course = state.courses.find(c => c.id === num(courseId));
  if (!courseId) {
    return field('Component', selectInput('moduleId', [], '', 'disabled',
      { placeholder: 'Select component' }), 'Choose a course first');
  }
  if (!course?.modules?.length) return '';
  return field('Component *', comboInput('moduleId', moduleComboOptions(course), selectedModuleId,
    { placeholder: 'Select component', required: true, onchange }));
}
function studentTimeField(selected = '', onchange = 'refreshStudentSectionInfo(this.form)') {
  const options = timeSlotComboOptions();
  if (!options.length) {
    return field('Class time',
      `<p class="text-sm" style="color:var(--text-2);padding:10px 0">No time slots yet — add them in Rooms &amp; Faculty.</p>${hiddenInput('timeSlotId', '')}`);
  }
  return `<div>${field('Class time *', comboInput('timeSlotId', options, selected,
    { placeholder: 'Select class time', required: true, onchange }))}
    <div class="fk-info-row" id="student-section-info"><i class="fa-solid fa-circle-info" aria-hidden="true"></i>
    <span>Choose branch, course, batch and class time to see the class section.</span></div></div>`;
}
function refreshStudentSectionInfo(form) {
  const box = form?.querySelector('#student-section-info span');
  if (!box) return;
  const value = name => form.querySelector(`[name="${name}"]`)?.value || '';
  const branchId = value('branchId'), courseId = value('courseId'),
    intakeId = value('intakeId'), timeSlotId = value('timeSlotId'), moduleId = value('moduleId');
  const hasBranchField = !!form.querySelector('[name="branchId"]');
  if ((hasBranchField && !branchId) || !courseId || !intakeId || !timeSlotId) {
    box.textContent = 'Choose branch, course, batch and class time to see the class section.';
    return;
  }
  const slot = (state.slots || []).find(t => t.id === num(timeSlotId));
  const match = (state.sections || []).find(sec =>
    sec.courseId === num(courseId) && sec.intakeId === num(intakeId) &&
    (!branchId || !sec.branchId || sec.branchId === num(branchId)) &&
    (!moduleId || !sec.moduleId || sec.moduleId === num(moduleId)) &&
    (sec.timeSlotId === num(timeSlotId) ||
      (sec.schedules || []).some(sc => sc.timeSlotId === num(timeSlotId))));
  if (!match) {
    box.textContent = 'A new section will be created for this course, batch, branch and time.';
    return;
  }
  const enrolled = num(match.enrolledCount ?? match.studentCount);
  const parts = [`Class ${slotLabel(slot)}`, match.branchName || branchNameById(branchId),
    match.maxCapacity ? `${enrolled}/${num(match.maxCapacity)} seats` : `${enrolled} students`]
    .filter(Boolean);
  box.textContent = parts.join(' - ');
}
function refreshCourseModules(form, wrapId) {
  const courseId = form.querySelector('[name="courseId"]').value;
  const wrap = document.getElementById(wrapId);
  if (wrap) wrap.innerHTML = moduleField(courseId, '', 'refreshStudentSectionInfo(this.form)');
}
function refreshStudentCourse(form) {
  refreshCourseModules(form, 'student-module-wrap');
  refreshFirstPayment(form);
  refreshStudentSectionInfo(form);
}
function openStudentForm(studentId = null, preset = {}) {
  if (studentId && !(state.students || []).some(x => x.id === studentId)) {
    ensureStudentCached(studentId)
      .then(student => { if (student) openStudentForm(studentId, preset); })
      .catch(err => showToast(err.message, 'error'));
    return;
  }
  const s = studentId ? state.students.find(x => x.id === studentId) : null;
  const user = currentUser();
  const branchLocked = !!(user.branchId && !isAllBranches());
  const branchValue = s?.branchId ?? (branchLocked ? user.branchId : '');
  const courseId = preset.courseId || '';
  const sortedIntakes = [...state.intakes].sort((a, b) =>
    (b.registrationOpen ? 1 : 0) - (a.registrationOpen ? 1 : 0));
  const intakeId = preset.intakeId || '';
  openModal(modalShell(s ? 'Edit Student' : 'Register Student', `
    <form id="student-form" class="fk-form-grid">
      ${formSection('Student')}
      ${field('Full name *', textInput('fullName', s?.fullName || '', 'required maxlength="120" placeholder="Student full name"'))}
      ${field('Student ID', textInput('studentId', s?.studentId || '', 'maxlength="30"'),
        'Auto-generated if blank')}
      ${field('Gender', segmentedInput('gender', ['Male', 'Female'], s?.gender || 'Male', '', { ariaLabel: 'Gender' }))}
      ${field('Phone', textInput('phone', s?.phone || '', 'maxlength="30" inputmode="tel" placeholder="Phone number"'))}
      ${s ? field('Branch *', selectInput('branchId', branchOptions(null), branchValue, 'required disabled'),
        'Use Transfer Branch on the student profile to move branches.') : `
      ${formSection('Enrollment')}
      ${field('Branch *', selectInput('branchId', branchOptions(null), branchValue,
        `${branchLocked ? 'required disabled' : 'required'} onchange="refreshStudentSectionInfo(this.form)"`,
        { placeholder: 'Select branch', required: true }),
        branchLocked ? 'Your branch.' : '', { prefilled: branchLocked })}
      ${field('Course *', comboInput('courseId',
        courseComboOptions(state.courses.filter(c => c.isActive), true), courseId,
        { placeholder: 'Select course', required: true, onchange: 'refreshStudentCourse(this.form)' }),
        '', { prefilled: !!preset.courseId })}
      <div id="student-module-wrap" class="contents">${moduleField(courseId, '', 'refreshStudentSectionInfo(this.form)')}</div>
      ${field('Batch *', comboInput('intakeId', batchComboOptions(sortedIntakes), intakeId,
        { placeholder: 'Select batch', required: true, onchange: 'refreshStudentSectionInfo(this.form)' }),
        '', { prefilled: !!preset.intakeId })}
      ${studentTimeField()}
      ${formSection('Payment')}
      ${firstPaymentFields(courseId)}`}
      ${formButtons(s ? 'Save Changes' : 'Register & Enroll')}
    </form>`), 'lg');
  if (!s) {
    const form = document.getElementById('student-form');
    refreshStudentSectionInfo(form);
    refreshFirstPaymentSummary(form);
  }
  document.getElementById('student-form').addEventListener('submit', event => submitForm(event, async fd => {
    const branchId = fd.get('branchId') ? num(fd.get('branchId'))
      : (s?.branchId ?? (currentUser().branchId ? num(currentUser().branchId) : null));
    if (!branchId) throw new Error('Branch is required.');
    const body = {
      fullName: fd.get('fullName').trim(), studentId: fd.get('studentId').trim() || null,
      gender: fd.get('gender'), status: s?.status || 'Active', phone: fd.get('phone').trim(),
      city: 'Hargeisa', photoUrl: s?.photoUrl || '', branchId
    };
    if (s) {
      await apiJson(`/api/students/${s.id}`, 'PUT', body);
      closeModal();
      showToast('Student updated.', 'success');
      await reload(['students', 'dashboard']);
      renderCurrentView();
      return;
    }
    const created = await apiJson('/api/students', 'POST', body);
    const newStudentId = created?.id ?? created?.student?.id;
    const course = state.courses.find(c => c.id === num(fd.get('courseId')));
    try {
      if (!newStudentId) throw new Error('Student was created but no student ID was returned.');
      const enrolled = await apiJson('/api/enrollments', 'POST', {
        studentId: num(newStudentId), courseId: num(fd.get('courseId')),
        intakeId: num(fd.get('intakeId')),
        moduleId: fd.get('moduleId') ? num(fd.get('moduleId')) : null,
        timeSlotId: fd.get('timeSlotId') ? num(fd.get('timeSlotId')) : null,
        branchId,
        primarySectionId: null, // backend finds or creates the section from course/component/batch/branch/time
        scheduleType: course?.defaultScheduleType === 'Weekend' ? 'Weekend' : 'Normal',
        startDate: todayInput(), expectedEndDate: todayInput(),
        // No tuition/certificate sent: backend derives the stage
        // schedule server-side (Diploma $15 stages, Basic months).
        discount: num(fd.get('discount'))
      });
      const enrollmentId = enrolled?.enrollmentId ?? enrolled?.enrollment?.id ?? enrolled?.id;
      try {
        await recordFirstPayment(newStudentId, enrollmentId, fd);
      } catch (payErr) {
        closeModal();
        showToast(`Student registered and enrolled, but first payment failed: ${payErr.message}`, 'error');
        await reload(['students', 'enrollments', 'sections', 'dashboard', 'payments']);
        renderCurrentView();
        return;
      }
      closeModal();
      showToast('Student registered and enrolled.', 'success');
    } catch (err) {
      closeModal();
      showToast(`Student registered, but enrollment failed: ${err.message}`, 'error');
    }
    await reload(['students', 'enrollments', 'sections', 'dashboard', 'payments']);
    renderCurrentView();
  }));
}

async function deleteStudent(studentId) {
  let s = state.students.find(x => x.id === studentId);
  if (!s) {
    try { s = await ensureStudentCached(studentId); }
    catch (err) { showToast(err.message, 'error'); return; }
  }
  if (!await confirmAction('Delete Student',
    `Delete ${s?.fullName || 'this student'}? This only works if they have no enrollments, payments, results or certificates. Otherwise set their status to Inactive.`,
    'Delete')) return;
  try {
    await apiJson(`/api/students/${studentId}`, 'DELETE');
    showToast('Student deleted.', 'success');
    await reload(['students', 'dashboard']);
    renderCurrentView();
  } catch (err) { showToast(err.message, 'error'); }
}

// --------------------------------------------------------- bulk upload
// Thousands of students from one CSV file, for ONE class: branch +
// course + component + batch + class time are chosen once for the whole
// file. Preview first (nothing imports until Import is clicked), then
// valid rows go to POST /api/students/bulk-import in chunks of 500 with
// a progress bar. Duplicate phone in the same course + batch is
// skipped, never duplicated; the same phone in another course reuses
// the existing student.
let bulkImport = null;
let bulkImporting = false;
function canBulkUpload() {
  const role = currentUser().role;
  return role === 'Manager' || role === 'Cashier';
}
// bulk-csv-start: pure CSV rules, mirrored by the server endpoint.
function normalizeBulkPhone(phone) {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.startsWith('252') && digits.length > 9) digits = digits.slice(3);
  return digits.replace(/^0+/, '');
}
function canonicalBulkGender(value) {
  const v = String(value || '').trim().toLowerCase();
  if (v === 'male' || v === 'm') return 'Male';
  if (v === 'female' || v === 'f') return 'Female';
  return '';
}
function canonicalBulkMethod(value) {
  const v = String(value || '').trim();
  if (!v) return 'Cash';
  const hit = PAYMENT_METHODS.find(m => m.toLowerCase() === v.toLowerCase());
  if (hit) return hit;
  const lower = v.toLowerCase();
  if (lower === 'e dahab' || lower === 'edahab') return 'E-Dahab';
  if (lower === 'bank' || lower === 'transfer') return 'Bank Transfer';
  return '';
}
function parseBulkAmount(value) {
  const cleaned = String(value ?? '').trim().replace(/[$,]/g, '').trim();
  if (!cleaned) return { value: null, error: '' };
  const amount = Number(cleaned);
  if (!Number.isFinite(amount)) return { value: null, error: `"${value}" is not an amount.` };
  if (amount < 0) return { value: null, error: 'Amounts cannot be negative.' };
  if (Math.round(amount * 100) !== amount * 100)
    return { value: null, error: 'Amounts must have at most two decimal places.' };
  return { value: amount, error: '' };
}
// RFC-style CSV: quoted fields, "" escapes, CRLF, BOM. Returns rows of
// cells; blank rows are kept here so spreadsheet row numbers stay true.
function parseCsvRows(text) {
  const source = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') {
      quoted = true;
    } else if (ch === ',') {
      row.push(cell); cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      rows.push(row); row = [];
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const BULK_HEADER_ALIASES = {
  fullname: 'fullName', name: 'fullName', studentname: 'fullName',
  phone: 'phone', phonenumber: 'phone', mobile: 'phone',
  mobilenumber: 'phone', contact: 'phone', telephone: 'phone',
  gender: 'gender', sex: 'gender',
  course: 'course', coursename: 'course', program: 'course',
  classtime: 'classTime', time: 'classTime', classtimeslot: 'classTime',
  firstpayment: 'firstPayment', payment: 'firstPayment',
  amount: 'firstPayment', paid: 'firstPayment', amountpaid: 'firstPayment',
  paymentmethod: 'paymentMethod', method: 'paymentMethod',
  discount: 'discount'
};
const bulkNorm = v => String(v||'').toLowerCase().replace(/[^a-z0-9]/g,'');
function resolveBulkCourse(raw){
  const parts=String(raw||'').split(/\s[-–—/]\s/).map(x=>x.trim()).filter(Boolean);
  const coursePart=parts[0]||'', modulePart=parts.slice(1).join(' - ');
  const aliases={diplomaict:'diploma',diplomainict:'diploma',ict:'diploma',basic:'basic',basiccomputer:'basic',basiccomputerapplication:'basic'};
  const key=aliases[bulkNorm(coursePart)]||bulkNorm(coursePart);
  const course=(state.courses||[]).filter(c=>c.isActive!==false).find(c=>
    bulkNorm(c.name)===bulkNorm(coursePart)||bulkNorm(c.code)===bulkNorm(coursePart)||
    (key==='diploma'&&/diploma/i.test(c.name))||(key==='basic'&&/^basic/i.test(c.name)));
  if(!course) return {error:`Course "${raw}" not found. Use the exact course name.`};
  const modules=(course.modules||[]).filter(m=>m.isActive!==false);
  let module=null;
  if(modules.length){
    if(modulePart) module=modules.find(m=>bulkNorm(m.name)===bulkNorm(modulePart)||bulkNorm(m.name).includes(bulkNorm(modulePart)));
    if(!module) return {course,error:`Course "${course.name}" needs its component, e.g. "${course.name} - ${modules[0].name}".`};
  }
  return {course,module};
}
function resolveBulkTime(raw){
  const norm=v=>String(v||'').toLowerCase().replace(/\s+/g,'').replace(/^0/,'');
  return sortedSlots().find(t=>[slotLabel(t),t.name,fmtTime(t.startTime),t.startTime].some(v=>norm(v)===norm(raw)))||null;
}
function bulkDefaultIntake(){
  const list=[...(state.intakes||[])];
  return list.filter(i=>i.registrationOpen).sort((a,b)=>String(b.startDate).localeCompare(String(a.startDate)))[0]
    ||list.sort((a,b)=>String(b.startDate).localeCompare(String(a.startDate)))[0]||null;
}
function bulkDefaultBranch(){
  const u=currentUser();
  if(u.branchId) return (state.branches||[]).find(b=>b.id===num(u.branchId))||{id:u.branchId};
  return (state.branches||[]).find(b=>/campus one/i.test(b.name))||(state.branches||[])[0]||null;
}
// Parses + validates file rows. existingPhones = normalized phones
// already enrolled in the chosen course + batch (may be empty before a
// course/batch is chosen). Row numbers are spreadsheet rows (header=1).
function parseBulkCsv(text, existingPhones = new Set()) {
  const rows = parseCsvRows(text);
  const headerAt = rows.findIndex(r => r.some(c => String(c).trim() !== ''));
  if (headerAt < 0) return { error: 'The file is empty.', rows: [] };
  const columns = {};
  rows[headerAt].forEach((header, index) => {
    const key = String(header || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const fieldName = BULK_HEADER_ALIASES[key];
    if (fieldName && columns[fieldName] === undefined) columns[fieldName] = index;
  });
  if (columns.fullName === undefined || columns.phone === undefined || columns.course === undefined || columns.classTime === undefined) {
    return {
      error: 'The file needs FullName, Phone, Course and ClassTime columns. Download the template to see the format.',
      rows: []
    };
  }
  const cell = (row, fieldName) => columns[fieldName] === undefined
    ? '' : String(row[columns[fieldName]] ?? '').trim();
  const parsed = [];
  const seenPhones = new Map();
  rows.forEach((row, index) => {
    if (index <= headerAt) return;
    if (!row.some(c => String(c).trim() !== '')) return; // blank row
    const entry = {
      rowIndex: index + 1,
      fullName: cell(row, 'fullName'),
      phone: cell(row, 'phone'),
      gender: canonicalBulkGender(cell(row, 'gender')),
      genderRaw: cell(row, 'gender'),
      courseRaw: cell(row, 'course'), classTimeRaw: cell(row, 'classTime'),
      courseId: null, moduleId: null, timeSlotId: null, courseLabel: '',
      firstPayment: null, paymentMethod: 'Cash', discount: null,
      status: 'valid', reason: ''
    };
    const fail = reason => { entry.status = 'error'; entry.reason = reason; };
    const payment = parseBulkAmount(cell(row, 'firstPayment'));
    const discount = parseBulkAmount(cell(row, 'discount'));
    entry.firstPayment = payment.value;
    entry.discount = discount.value;
    entry.paymentMethod = canonicalBulkMethod(cell(row, 'paymentMethod'));
    if (!entry.fullName) fail('Full name is missing.');
    else if (entry.fullName.length > 120) fail('Full name must be 120 characters or fewer.');
    else if (!entry.phone) fail('Phone is missing.');
    else if (entry.phone.length > 30) fail('Phone must be 30 characters or fewer.');
    else if (normalizeBulkPhone(entry.phone).length < 6) fail('Phone number looks too short.');
    else if (!entry.gender) fail('Gender must be Male or Female.');
    else if (payment.error) fail(`First payment: ${payment.error}`);
    else if (discount.error) fail(`Discount: ${discount.error}`);
    else if (!entry.paymentMethod)
      fail(`Payment method "${cell(row, 'paymentMethod')}" is not known. Use Cash, Zaad, E-Dahab, Bank Transfer, Card or Other.`);
    else {
      const resolved = resolveBulkCourse(entry.courseRaw);
      const slot = resolveBulkTime(entry.classTimeRaw);
      if (!entry.courseRaw) fail('Course is missing.');
      else if (resolved.error) fail(resolved.error);
      else if (!entry.classTimeRaw) fail('ClassTime is missing.');
      else if (!slot) fail(`ClassTime "${entry.classTimeRaw}" not found. Use a class time like 8:00 AM.`);
      else {
        entry.courseId = resolved.course.id;
        entry.moduleId = resolved.module?.id || null;
        entry.courseLabel = resolved.course.name + (resolved.module ? ' - ' + resolved.module.name : '');
        entry.timeSlotId = slot.id;
        const normalized = normalizeBulkPhone(entry.phone) + ':' + entry.courseId;
        if (seenPhones.has(normalized)) {
          entry.status = 'duplicate';
          entry.reason = `Duplicate phone in file (first on row ${seenPhones.get(normalized)}).`;
        } else if (existingPhones.has(normalized)) {
          entry.status = 'duplicate';
          entry.reason = 'Phone already enrolled in this course and batch.';
          seenPhones.set(normalized, entry.rowIndex);
        } else seenPhones.set(normalized, entry.rowIndex);
      }
    }
    parsed.push(entry);
  });
  if (!parsed.length) return { error: 'No student rows found under the header.', rows: [] };
  return { error: '', rows: parsed };
}
function bulkCsvEscape(value) {
  const text = String(value ?? '');
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
function bulkRowsToCsv(rows) {
  const lines = ['Row,FullName,Phone,Gender,Course,ClassTime,FirstPayment,PaymentMethod,Discount,Problem'];
  rows.forEach(r => lines.push([
    r.rowIndex, r.fullName, r.phone, r.gender || r.genderRaw || '',
    r.courseRaw || r.courseLabel || '', r.classTimeRaw || '',
    r.firstPayment ?? '', r.paymentMethod || '', r.discount ?? '',
    r.reason || ''
  ].map(bulkCsvEscape).join(',')));
  return lines.join('\r\n');
}
// bulk-csv-end
function downloadBulkCsv(filename, csvText) {
  const blob = new Blob(['\uFEFF' + csvText], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function downloadBulkTemplate() {
  downloadBulkCsv('tanaad-students-template.csv',
    'FullName,Phone,Gender,Course,ClassTime,FirstPayment\r\n' +
    'Amina Ali,0634222001,Female,Basic Computer Application,8:00 AM,10\r\n' +
    'Bilal Omar,0634222002,Male,Basic Computer Application,10:00 AM,10\r\n');
}
function bulkExistingPhones(intakeId) {
  const phones = new Set();
  if (!intakeId) return phones;
  (state.enrollments || [])
    .filter(e => String(e.intakeId) === String(intakeId) &&
      (e.status === 'Active' || e.status === 'Suspended'))
    .forEach(e => {
      const normalized = normalizeBulkPhone(e.studentPhone);
      if (normalized) phones.add(normalized + ':' + e.courseId);
    });
  return phones;
}
function openBulkUpload() {
  bulkImport = null;
  const intake = bulkDefaultIntake(), branch = bulkDefaultBranch();
  openModal(modalShell('Bulk upload students', `
    <form id="bulk-upload-form" class="fk-form-grid">
      <div class="fk-span-2 fk-info-row"><i class="fa-solid fa-circle-info" aria-hidden="true"></i>
        <span>No selections. The file carries everything — columns:
        <strong>FullName, Phone, Gender, Course, ClassTime, FirstPayment</strong>.
        Students go to ${esc(branch?.name || 'your branch')} · ${esc(intake?.name || 'current batch')}.</span></div>
      <div class="fk-span-2">${field('Student file (CSV) *',
        fileInput('csvFile', 'accept=".csv,text/csv" required onchange="onBulkFileChosen(this)"',
          { ariaLabel: 'CSV file' }),
        'In Excel or Google Sheets use Save As / Download as CSV. Course example: Basic Computer Application. ClassTime example: 8:00 AM.')}</div>
      <div class="fk-span-2 flex flex-wrap gap-2">
        ${btn('Download template', 'downloadBulkTemplate()', 'secondary', 'fa-download')}
      </div>
      <div class="fk-span-2" id="bulk-preview"></div>
      <div class="fk-span-2" id="bulk-progress" style="display:none"></div>
      ${formButtons('Import students')}
    </form>`), 'lg');
  const form = document.getElementById('bulk-upload-form');
  refreshBulkPreview();
  form.addEventListener('submit', event => {
    event.preventDefault();
    runBulkImport(form);
  });
}
async function onBulkFileChosen(input) {
  const file = input.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    bulkImport = { fileName: file.name, text, rows: [], error: '' };
  } catch {
    bulkImport = { fileName: file.name, text: '', rows: [], error: 'Could not read that file.' };
  }
  refreshBulkPreview();
}
function refreshBulkPreview() {
  const box = document.getElementById('bulk-preview');
  const form = document.getElementById('bulk-upload-form');
  if (!box || !form) return;
  const submit = form.querySelector('[type="submit"]');
  const setSubmit = (enabled, label) => {
    if (submit) { submit.disabled = !enabled; submit.textContent = label; }
  };
  if (!bulkImport) {
    box.innerHTML = `<div class="fk-info-row"><i class="fa-solid fa-circle-info" aria-hidden="true"></i>
      <span>Pick the CSV file. You will see a preview before anything is imported.</span></div>`;
    setSubmit(false, 'Import students');
    return;
  }
  const parsed = parseBulkCsv(bulkImport.text,
    bulkExistingPhones(bulkDefaultIntake()?.id));
  bulkImport.rows = parsed.rows;
  bulkImport.error = parsed.error;
  if (parsed.error) {
    box.innerHTML = `<div class="fk-info-row"><i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
      <span>${esc(parsed.error)}</span></div>`;
    setSubmit(false, 'Import students');
    return;
  }
  const valid = parsed.rows.filter(r => r.status === 'valid');
  const duplicates = parsed.rows.filter(r => r.status === 'duplicate');
  const errors = parsed.rows.filter(r => r.status === 'error');
  const problems = [...errors, ...duplicates];
  const previewRows = parsed.rows.slice(0, 200);
  box.innerHTML = `
    <div class="bulk-summary">
      <div class="card"><strong>${parsed.rows.length}</strong><span>Rows in file</span></div>
      <div class="card"><strong style="color:var(--success,#15803d)">${valid.length}</strong><span>Ready to import</span></div>
      <div class="card"><strong>${duplicates.length}</strong><span>Duplicates skipped</span></div>
      <div class="card"><strong style="color:var(--danger,#b91c1c)">${errors.length}</strong><span>Errors</span></div>
    </div>
    ${problems.length ? `<div class="flex flex-wrap gap-2" style="margin-bottom:12px">
      ${btn('Download problem rows', 'downloadBulkProblems()', 'secondary', 'fa-download')}</div>` : ''}
    ${tableWrap(['Row', 'Student', 'Course', 'Class time', 'First payment', 'Result'],
      previewRows.map(r => `<tr>
        <td class="num">${r.rowIndex}</td>
        <td class="nowrap"><span class="font-semibold">${esc(titleCase(r.fullName) || '—')}</span></td>
        <td>${esc(r.courseLabel || r.courseRaw || '—')}</td>
        <td class="nowrap">${esc(r.classTimeRaw || '—')}</td>
        <td class="num">${r.firstPayment ? money(r.firstPayment) + ' · ' + esc(r.paymentMethod) : '—'}</td>
        <td>${r.status === 'valid' ? badge('Ready', 'success')
          : r.status === 'duplicate' ? badge('Duplicate', 'amber') + ` <span class="text-xs">${esc(r.reason)}</span>`
          : badge('Error', 'danger') + ` <span class="text-xs">${esc(r.reason)}</span>`}</td>
      </tr>`).join(''))}
    ${parsed.rows.length > previewRows.length
      ? `<p class="text-xs mt-2" style="color:var(--text-3)">Showing first ${previewRows.length} of ${parsed.rows.length} rows. All ready rows will import.</p>` : ''}`;
  enhanceTables(box);
  setSubmit(valid.length > 0 && !!bulkDefaultIntake() && !!bulkDefaultBranch(),
    valid.length ? `Import ${plural(valid.length, 'student')}` : 'Import students');
}
function downloadBulkProblems() {
  const problems = (bulkImport?.rows || []).filter(r => r.status !== 'valid');
  if (problems.length) downloadBulkCsv('tanaad-bulk-problem-rows.csv', bulkRowsToCsv(problems));
}
async function runBulkImport(form) {
  if (bulkImporting || !bulkImport?.rows?.length) return;
  if (!fkValidateForm(form)) return;
  const intake = bulkDefaultIntake(), branch = bulkDefaultBranch();
  const valid = bulkImport.rows.filter(r => r.status === 'valid');
  if (!valid.length) { showToast('No ready rows to import.', 'error'); return; }
  const clientSkipped = bulkImport.rows.filter(r => r.status === 'duplicate');
  const clientFailed = bulkImport.rows.filter(r => r.status === 'error');
  const importId = crypto.randomUUID ? crypto.randomUUID()
    : String(Date.now()) + Math.random().toString(16).slice(2);
  const progress = document.getElementById('bulk-progress');
  const submit = form.querySelector('[type="submit"]');
  bulkImporting = true;
  form.querySelectorAll('input, select, button').forEach(el => { el.disabled = true; });
  if (submit) submit.innerHTML = '<span class="fk-spinner"></span> Importing…';
  const totals = { created: 0, skipped: clientSkipped.length, failed: clientFailed.length };
  const serverResults = [];
  let done = 0;
  const showProgress = () => {
    const pct = valid.length ? Math.round(done / valid.length * 100) : 100;
    progress.style.display = '';
    progress.innerHTML = `<p class="text-sm" style="margin-bottom:8px">
      Importing ${done} of ${plural(valid.length, 'student')}…</p>
      <div class="progress"><div style="width:${pct}%"></div></div>`;
  };
  showProgress();
  try {
    const groups = new Map();
    valid.forEach(r => {
      const key = [r.courseId, r.moduleId || '', r.timeSlotId].join(':');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    });
    for (const groupRows of groups.values()) {
     for (let at = 0; at < groupRows.length; at += 500) {
      const chunk = groupRows.slice(at, at + 500);
      const first = chunk[0];
      const response = await apiJson('/api/students/bulk-import', 'POST', {
        importId,
        branchId: num(branch.id),
        courseId: num(first.courseId),
        moduleId: first.moduleId ? num(first.moduleId) : null,
        intakeId: num(intake.id),
        timeSlotId: num(first.timeSlotId),
        rows: chunk.map(r => ({
          rowIndex: r.rowIndex, fullName: r.fullName, phone: r.phone,
          gender: r.gender, firstPayment: r.firstPayment,
          paymentMethod: r.paymentMethod, discount: r.discount
        }))
      });
      totals.created += num(response.created);
      totals.skipped += num(response.skipped);
      totals.failed += num(response.failed);
      (response.results || []).forEach(r => serverResults.push(r));
      done += chunk.length;
      showProgress();
     }
    }
  } catch (err) {
    bulkImporting = false;
    progress.innerHTML = `<div class="fk-info-row">
      <i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
      <span>Import stopped: ${esc(err.message)} ${done
        ? `${done} rows were already sent; re-importing the same file is safe — duplicates are skipped.`
        : 'Nothing was imported.'}</span></div>`;
    form.querySelectorAll('input, select, button').forEach(el => { el.disabled = false; });
    refreshBulkPreview();
    return;
  }
  bulkImporting = false;
  const problems = [
    ...clientFailed, ...clientSkipped,
    ...serverResults.filter(r => r.status !== 'created')
      .map(r => ({ ...r, gender: '', firstPayment: null, paymentMethod: '', discount: null }))
  ].sort((a, b) => a.rowIndex - b.rowIndex);
  bulkImport.resultProblems = problems;
  bulkImport.resultIntakeId = intake.id;
  showToast(`Bulk upload done: ${totals.created} created, ${totals.skipped} skipped, ${totals.failed} failed.`,
    totals.failed ? 'info' : 'success');
  const container = document.getElementById('modal-container');
  container.innerHTML = modalShell('Bulk upload result', `
    <div class="bulk-summary">
      <div class="card"><strong style="color:var(--success,#15803d)">${totals.created}</strong><span>Created</span></div>
      <div class="card"><strong>${totals.skipped}</strong><span>Skipped (duplicates)</span></div>
      <div class="card"><strong style="color:var(--danger,#b91c1c)">${totals.failed}</strong><span>Failed</span></div>
      <div class="card"><strong>${bulkImport.rows.length}</strong><span>Rows in file</span></div>
    </div>
    ${problems.length ? `
      <div class="flex flex-wrap gap-2" style="margin-bottom:12px">
        ${btn('Download problem rows', 'downloadBulkResultProblems()', 'secondary', 'fa-download')}
      </div>
      ${tableWrap(['Row', 'Student', 'Phone', 'Result'],
        problems.slice(0, 200).map(r => `<tr>
          <td class="num">${r.rowIndex}</td>
          <td class="nowrap"><span class="font-semibold">${esc(titleCase(r.fullName) || '—')}</span></td>
          <td class="nowrap">${esc(r.phone || '—')}</td>
          <td>${r.status === 'skipped' || r.status === 'duplicate' ? badge('Skipped', 'amber') : badge('Failed', 'danger')}
            <span class="text-xs">${esc(r.reason || '')}</span></td>
        </tr>`).join(''))}
      ${problems.length > 200
        ? `<p class="text-xs mt-2" style="color:var(--text-3)">Showing first 200 problem rows. Download the CSV for all of them.</p>` : ''}`
    : '<p class="text-sm">Every row imported cleanly.</p>'}`,
    `${btn('Close', 'closeModal()', 'secondary')}
     ${primaryBtn('View students in this batch', 'viewBulkImportedStudents()', 'fa-users')}`);
  enhanceTables(container);
  modalTouched = false;
  modalSnapshot = modalControlValues();
  await reload(['students', 'enrollments', 'sections', 'dashboard', 'payments', 'intakes']);
  renderCurrentView();
}
function downloadBulkResultProblems() {
  const problems = bulkImport?.resultProblems || [];
  if (problems.length) downloadBulkCsv('tanaad-bulk-problem-rows.csv', bulkRowsToCsv(problems));
}
function viewBulkImportedStudents() {
  const intakeId = bulkImport?.resultIntakeId || '';
  ui.studentIntake = String(intakeId);
  ui.intakeScope = String(intakeId);
  closeModal();
  navigate('students');
}

async function viewStudent(studentId) {
  openModal(modalShell('Student Profile', '<p class="text-sm" style="color:var(--text-2)">Loading profile…</p>'), 'lg');
  let profile;
  try {
    profile = await api(`/api/students/${studentId}/profile`);
  } catch (err) {
    showToast(err.message, 'error');
    closeModal();
    return;
  }
  const s = profile.student || {};
  const fin = profile.financialSummary || {};
  const enrollments = profile.enrollments || [];
  const payments = enrollments.flatMap(e => (e.payments || []).map(p => ({ ...p, courseName: p.courseName || e.courseName })));
  const exams = profile.examResults || [];
  const certificates = profile.certificates || [];
  const hasDiploma = enrollments.some(e => isDiplomaCourse(e.courseName)) ||
    isDiplomaCourse(s.latestCourse);
  const primary = enrollments.find(e => e.status === 'Active') || enrollments[0] || null;
  const primaryInfo = primary
    ? stageInfo(primary.monthlyLedger || primary, primary.courseId, primary.totalPaid) ||
      stageInfo(primary, primary.courseId, primary.totalPaid)
    : null;
  // Diploma is paid stage by stage ($15 per component + certificate stage):
  // never show the whole-course total; show the current stage and its due.
  // Stage truth for every course: current stage, due now (unpaid
  // already-due stages), stages paid count, paid so far. No total.
  const summaryCards = [
    ['Current stage', primaryInfo?.label || primary?.moduleName || s.moduleName || '—'],
    ['Due now', num(fin.dueNowAmount) > 0 ? money(fin.dueNowAmount) : 'Up to date'],
    ['Stages paid', primaryInfo?.totalStages
       ? `${num(primaryInfo.paidStages)} / ${num(primaryInfo.totalStages)}` : '—'],
    ['Paid so far', money(fin.totalPaid)]];
  openModal(modalShell(`${s.fullName || 'Student'} · ${s.studentId || ''}`, `
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
      ${summaryCards
        .map(([label, value]) => `<div class="bg-slate-50 rounded-2xl p-4">
          <p class="text-xs font-bold text-slate-500 uppercase">${esc(label)}</p>
          <p class="text-lg font-semibold text-slate-900">${esc(value)}</p></div>`).join('')}
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm mb-6">
      <p><span class="font-bold text-slate-500">Student status:</span> ${statusBadge(s.status)}</p>
      <p><span class="font-bold text-slate-500">Payment status:</span> ${statusBadge(fin.status || s.paymentStatus || '—')}</p>
      ${[['Gender', s.gender], ['Phone', s.phone], ['City', s.city],
         ['Registered', fmtDate(s.registrationDate)],
         ['Current branch', s.branchName || branchNameById(s.branchId)],
         ...(s.originalBranchName && s.originalBranchName !== s.branchName
           ? [['Original branch', s.originalBranchName]] : [])]
        .map(([label, value]) => `<p><span class="font-bold text-slate-500">${label}:</span> ${esc(value || '—')}</p>`).join('')}
    </div>
    <div class="flex flex-wrap gap-2 mb-6">
      ${btn('Add course', `openEnrollmentForm({studentId:${s.id}})`, 'secondary', 'fa-user-check')}
      ${btn('Record Payment', `openPaymentForm({studentId:${s.id}})`, 'dark', 'fa-dollar-sign')}
      ${btn('Edit Student', `openStudentForm(${s.id})`)}
      ${btn('Transfer Branch', `openTransferBranch(${s.id})`, 'amber', 'fa-arrow-right-arrow-left')}
    </div>
    <h4 class="font-semibold text-slate-900 mb-3">Course &amp; Time / Study Details</h4>
    ${enrollments.length ? tableWrap(['Course / Component', 'Batch', 'Time / Section', 'Payment Stage', 'Status', ''],
      enrollments.map(e => {
        const diploma = isDiplomaCourse(e.courseName);
        const info = stageInfo(e.monthlyLedger || e, e.courseId, e.totalPaid) ||
          stageInfo(e, e.courseId, e.totalPaid);
        const stageCell = info ? esc(stageText(info)) : '—';
        const hasTime = enrollmentHasTime(e);
        const timeSection = hasTime
          ? ([enrollmentTimeLabel(e), e.moduleName].filter(Boolean).join(' · ') ||
             enrollmentSectionLabel(e))
          : '';
        return `<tr>
        <td class="px-4 py-3 font-bold">${esc(e.courseName)}<span class="block text-xs text-slate-400 font-normal">${esc(e.moduleName || e.categoryName || '')}</span></td>
        <td class="px-4 py-3">${esc(e.intakeName)}</td>
        <td class="px-4 py-3">${hasTime ? esc(timeSection || '—') : noTimeBadge()}
          ${(e.schedules || []).map(sc => `<span class="block text-xs text-slate-400">${esc(sc.dayOfWeek)} ${esc(sc.timeSlot)} · ${esc(sc.room)}</span>`).join('')}</td>
        <td class="px-4 py-3 font-semibold">${stageCell}</td>
        <td class="px-4 py-3">${statusBadge(e.status)} ${statusBadge(e.paymentStatus)}</td>
        <td class="px-4 py-3"><div class="flex flex-wrap gap-1.5 justify-end">
          ${rowActions([!e.allStagesPaid ? {label:'Pay',icon:'fa-dollar-sign',onclick:`openPaymentForm({enrollmentId:${e.id}})`} : null,
            {label:'Edit',icon:'fa-pen',onclick:`openEnrollmentForm({enrollmentId:${e.id}})`}])}
        </div></td></tr>`;
      }).join(''))
      : '<p class="text-sm text-slate-500 mb-4">No course yet. Use Enroll in Course above.</p>'}
    ${enrollments.filter(e => e.status === 'Active').map(e => {
      const currentSlotId = (e.schedules || [])[0]?.timeSlotId || '';
      if (ui.profileAssignTime[e.id] === undefined && currentSlotId) {
        ui.profileAssignTime[e.id] = currentSlotId;
      }
      const slots = timeSlotComboOptions();
      return `<div class="border ${enrollmentHasTime(e) ? 'border-slate-200' : 'border-amber-300 bg-amber-50/60'} rounded-2xl p-4 mb-4">
        <div class="flex flex-wrap items-end gap-3">
          <div class="flex-1 min-w-[220px]">
            <p class="text-sm font-semibold text-slate-900 mb-1">Assign class time
              <span class="font-semibold text-slate-500">· ${esc([e.courseName, e.moduleName, e.intakeName].filter(Boolean).join(' · '))}</span></p>
            <p class="text-xs text-slate-500 mb-2">${enrollmentHasTime(e)
              ? `Current time: <strong class="text-slate-800">${esc(enrollmentTimeLabel(e) || enrollmentSectionLabel(e))}</strong>. Pick a different time to move the student.`
              : 'This student has <strong class="text-amber-800">no time assigned</strong>, so they are not in a class section or in Attendance yet. Pick their class time:'}</p>
            ${slots.length
              ? comboInput(`assignTime${e.id}`, slots, ui.profileAssignTime[e.id] || '',
                  { placeholder: 'Select class time',
                    onchange: `ui.profileAssignTime[${e.id}]=this.value` })
              : '<p class="text-sm text-slate-500">No time slots yet — add them in Rooms &amp; Faculty.</p>'}
          </div>
          ${slots.length ? `<button type="button" onclick="assignTimeToEnrollment(${e.id}, ${s.id}, ${e.moduleId ? num(e.moduleId) : 0})"
            class="btn btn-primary"><i class="fa-solid fa-clock"></i> Assign time</button>` : ''}
        </div>
      </div>`;
    }).join('')}
    ${enrollments.map(e => {
      const ledger = e.monthlyLedger || {};
      const months = ledger.months || [];
      if (!months.length && !(ledger.missingMonths || []).length) return '';
      const info = stageInfo(ledger, e.courseId, e.totalPaid);
      return `<div class="mt-4">
        <p class="text-sm font-bold text-slate-700 mb-2">${esc(e.courseName)}${e.intakeName ? ' · ' + esc(e.intakeName) : ''} — payment stages
          ${info && (info.label || info.due !== null)
            ? `<span class="font-normal text-slate-500">· current stage <strong class="text-slate-800">${esc(info.label || '—')}</strong>${info.due !== null ? `, due <strong class="text-rose-600">${money(info.due)}</strong>` : ''}${info.totalStages ? ` · ${num(info.paidStages)}/${num(info.totalStages)} stages paid` : ''}</span>`
            : (num(ledger.dueNowAmount) > 0
              ? `<span class="font-normal text-slate-500">· due now <strong class="text-rose-600">${money(ledger.dueNowAmount)}</strong></span>` : '')}</p>
        ${(ledger.missingMonths || []).length ? `<div class="mb-2 flex flex-wrap items-center gap-2"><span class="text-xs font-bold text-rose-700">Missing:</span>${missingChips(ledger.missingMonths)}</div>` : ''}
        ${months.length ? tableWrap(['Stage', 'Stage fee', 'Paid', 'Stage balance', 'Status'],
          months.map(m => {
            const stageLabel = m.label || m.monthLabel || formatFeeMonth(m.month);
            const isCurrent = m.isCurrentMonth ||
              (ledger.currentStageLabel && stageLabel === ledger.currentStageLabel);
            const missing = /missing|unpaid|overdue/i.test(String(m.status || '')) || (num(m.balance) > 0 && !isCurrent && /partial/i.test(String(m.status || '')));
            return `<tr class="${missing ? 'bg-rose-50' : (isCurrent ? 'bg-amber-50' : '')}">
              <td class="px-4 py-2.5 font-bold">${esc(stageLabel)}${m.isCertificate ? ' ' + badge('Certificate', 'amber') : ''}${m.monthLabel && m.label && m.monthLabel !== m.label ? `<span class="block text-xs text-slate-400 font-normal">${esc(m.monthLabel)}</span>` : ''}${isCurrent ? ' ' + badge('Current stage', 'amber') : ''}</td>
              <td class="px-4 py-2.5">${money(m.expected)}</td>
              <td class="px-4 py-2.5">${money(m.paid)}</td>
              <td class="px-4 py-2.5 font-bold ${num(m.balance) > 0 ? 'text-rose-600' : 'text-emerald-700'}">${money(m.balance)}</td>
              <td class="px-4 py-2.5">${statusBadge(m.status || (num(m.balance) > 0 ? 'Unpaid' : 'Paid'))}</td></tr>`;
          }).join('')) : ''}
      </div>`;
    }).join('')}
    <h4 class="font-semibold text-slate-900 mt-6 mb-3">Payments</h4>
    ${payments.length ? tableWrap(['Receipt', 'Course', 'Fee Month', 'Date', 'Method', 'Amount', ''],
      payments.map(p => `<tr class="${p.isVoided ? 'opacity-50 line-through' : ''}">
        <td class="px-4 py-3 font-mono text-xs">${esc(p.receiptNumber)}</td>
        <td class="px-4 py-3">${esc(p.courseName)}</td>
        <td class="px-4 py-3">${esc(formatFeeMonth(p.feeMonth))}</td>
        <td class="px-4 py-3">${fmtDate(p.paymentDate)}</td>
        <td class="px-4 py-3">${esc(p.paymentMethod)}${p.isVoided ? ' ' + statusBadge('Voided') : ''}</td>
        <td class="px-4 py-3 font-bold">${money(p.amount)}</td>
        <td class="px-4 py-3 text-right">${rowActions([{label:'Receipt',icon:'fa-eye',onclick:`showReceiptModal('${esc(p.receiptNumber)}')`}])}</td></tr>`).join(''))
      : '<p class="text-sm text-slate-500 mb-4">No payments yet.</p>'}
    <h4 class="font-semibold text-slate-900 mt-6 mb-3">Exam Results</h4>
    ${exams.length ? tableWrap(['Exam', 'Course', 'Component', 'Marks', 'Percentage', 'Grade', 'Result'],
      exams.map(r => `<tr><td class="px-4 py-3 font-bold">${esc(r.examTitle)}</td>
        <td class="px-4 py-3">${esc(r.courseName || '—')}</td>
        <td class="px-4 py-3">${esc(r.moduleName || '—')}</td>
        <td class="px-4 py-3">${r.isAbsent ? 'Absent' : `${num(r.marksObtained)} / ${num(r.maxMarks)}`}</td>
        <td class="px-4 py-3">${r.isAbsent ? '—' : `${num(r.percentage).toFixed(2)}%`}</td>
        <td class="px-4 py-3 font-semibold">${esc(r.isAbsent ? 'Absent' : r.grade)}</td>
        <td class="px-4 py-3">${statusBadge(r.isAbsent ? 'Absent' : (r.isPass ? 'Passed' : 'Failed'))}</td></tr>`).join(''))
      : '<p class="text-sm text-slate-500 mb-4">No exam results yet.</p>'}
    <h4 class="font-semibold text-slate-900 mt-6 mb-3">Certificates</h4>
    ${certificates.length ? tableWrap(['Number', 'Course', 'Issued', 'Classification', 'Status'],
      certificates.map(c => `<tr><td class="px-4 py-3 font-mono text-xs">${esc(c.certificateNumber)}</td>
        <td class="px-4 py-3">${esc(c.courseName)}</td><td class="px-4 py-3">${fmtDate(c.issueDate)}</td>
        <td class="px-4 py-3">${esc(c.classification)}</td>
        <td class="px-4 py-3">${statusBadge(c.isRevoked ? 'Revoked' : 'Active')}</td></tr>`).join(''))
      : '<p class="text-sm text-slate-500">No certificates yet.</p>'}
  `), true);
}

function openTransferBranch(studentId) {
  if (!(state.students || []).some(x => x.id === studentId)) {
    ensureStudentCached(studentId)
      .then(student => { if (student) openTransferBranch(studentId); })
      .catch(err => showToast(err.message, 'error'));
    return;
  }
  const s = state.students.find(x => x.id === studentId) || {};
  const targets = branchOptions(null).filter(o => num(o.value) !== num(s.branchId));
  openModal(modalShell('Transfer Branch', `
    <form id="transfer-form" style="display:grid;row-gap:20px">
      <p class="text-sm" style="color:var(--text-2)">Move <strong>${esc(s.fullName || 'this student')}</strong>${s.branchName ? ` from <strong>${esc(s.branchName)}</strong>` : ''} to another branch.
      Course, time, payment history, balances and unpaid stages are preserved.</p>
      ${field('Target branch *', selectInput('toBranchId', targets, '', 'required',
        { placeholder: 'Select branch', required: true }))}
      ${field('Notes', textareaInput('notes', '', 'maxlength="2000"'))}
      ${formButtons('Transfer Student')}
    </form>`), 'sm');
  document.getElementById('transfer-form').addEventListener('submit', event => submitForm(event, async fd => {
    await apiJson(`/api/students/${studentId}/transfer-branch`, 'POST', {
      toBranchId: num(fd.get('toBranchId')), notes: fd.get('notes').trim()
    });
    closeModal();
    showToast('Student transferred. History, balances and unpaid stages preserved.', 'success');
    await reload(['students', 'enrollments', 'payments', 'dashboard']);
    renderCurrentView();
  }));
}

// ------------------------------------------- bulk batch move (Students page)
function bulkSectionOptions(targetIntakeId, selected = '') {
  const options = [{ value: '', label: 'No section (keep current / unassigned)' },
    ...(state.sections || [])
      .filter(sec => sec.status === 'Active' && (!targetIntakeId || sec.intakeId === num(targetIntakeId)))
      .map(sectionComboOption)];
  return comboInput('bulkTargetSection', options, selected,
    { placeholder: 'Select target section', onchange: 'ui.bulkTargetSection=this.value' });
}
function toggleEnrollmentCheck(id, checked) {
  if (checked) ui.enrollmentChecked[id] = true; else delete ui.enrollmentChecked[id];
  updateBulkCount();
}
function updateBulkCount() {
  const el = document.getElementById('bulk-count');
  if (el) el.textContent = `${Object.keys(ui.enrollmentChecked).length} selected`;
}
function selectAllEnrollments(checked) {
  (ui.visibleEnrollmentIds || []).forEach(id => {
    if (checked) ui.enrollmentChecked[id] = true; else delete ui.enrollmentChecked[id];
  });
  document.querySelectorAll('[data-enrollment-check]').forEach(cb => { if (!cb.disabled) cb.checked = checked; });
  updateBulkCount();
}
function refreshBulkSections(hiddenInput) {
  ui.bulkTargetIntake = hiddenInput.value;
  ui.bulkTargetSection = '';
  const wrap = document.getElementById('bulk-section-wrap');
  if (wrap) wrap.innerHTML = bulkSectionOptions(ui.bulkTargetIntake);
}
async function bulkMoveEnrollments() {
  const enrollmentIds = Object.keys(ui.enrollmentChecked).map(num).filter(Boolean);
  if (!enrollmentIds.length) { showToast('Select at least one student to move.', 'error'); return; }
  if (!ui.bulkTargetIntake) { showToast('Select the target batch first.', 'error'); return; }
  try {
    const result = await apiJson('/api/enrollments/bulk-move-batch', 'POST', {
      enrollmentIds,
      targetIntakeId: num(ui.bulkTargetIntake),
      targetSectionId: ui.bulkTargetSection ? num(ui.bulkTargetSection) : null
    });
    const moved = result?.moved || [];
    ui.enrollmentChecked = {};
    await reload(['enrollments', 'payments', 'students', 'sections', 'dashboard']);
    renderCurrentView();
    showToast(result?.message || `${moved.length || enrollmentIds.length} student(s) moved. Payment history preserved.`, 'success');
    openModal(modalShell('Batch Move Complete', `
      <p class="text-sm text-slate-600 mb-4">${esc(result?.message || 'Students moved. Payment history, balances and unpaid months preserved.')}
      Current stage due for the cashier:</p>
      ${moved.length ? tableWrap(['Student', 'Course / Batch', 'Current Stage Due', 'Missing Stages'],
        moved.map(m => `<tr>
          <td class="px-4 py-3"><span class="font-bold text-slate-900">${esc(m.studentName || '—')}</span>
            <span class="block text-xs text-slate-400 font-mono">${esc(m.studentCode || '')}${m.studentPhone ? ' · ' + esc(m.studentPhone) : ''}</span></td>
          <td class="px-4 py-3">${esc(m.courseName || '—')}<span class="block text-xs text-slate-400">${esc([m.moduleName, m.intakeName, m.primarySectionLabel || m.classTimeLabel].filter(Boolean).join(' · '))}</span></td>
          <td class="px-4 py-3 font-semibold ${num(m.currentStageDue) > 0 ? 'text-rose-600' : 'text-emerald-700'}">${m.currentStageLabel ? `<span class="block text-xs font-semibold text-slate-500">${esc(m.currentStageLabel)}</span>` : ''}${money(m.currentStageDue)}</td>
          <td class="px-4 py-3">${missingChips(m.missingMonths)}</td></tr>`).join(''))
      : '<p class="text-sm text-slate-500">Move completed.</p>'}`,
      btn('Close', 'closeModal()', 'green')), true);
  } catch (err) { showToast(err.message, 'error'); }
}


// ---------------------------------------------------------- assign class time
// Backend: POST /api/enrollments/{id}/assign-time { timeSlotId, moduleId? }
//          POST /api/enrollments/bulk-assign-time { enrollmentIds, timeSlotId }
// Assigning a time puts the student into the matching class section
// (course + component + batch + branch + time), which is what makes
// them appear in Class Sections and Attendance.
function selectNoTimeEnrollments() {
  (ui.visibleNoTimeEnrollmentIds || []).forEach(id => { ui.enrollmentChecked[id] = true; });
  document.querySelectorAll('[data-enrollment-check]').forEach(cb => {
    const match = (cb.getAttribute('onchange') || '').match(/toggleEnrollmentCheck\((\d+)/);
    if (match && ui.enrollmentChecked[match[1]]) cb.checked = true;
  });
  updateBulkCount();
  showToast(`${(ui.visibleNoTimeEnrollmentIds || []).length} student(s) with no time selected. Now pick a time and press Assign time.`, 'info');
}
async function assignTimeRequest(enrollmentId, timeSlotId, moduleId) {
  const body = { timeSlotId: num(timeSlotId) };
  if (moduleId) body.moduleId = num(moduleId);
  return apiJson(`/api/enrollments/${num(enrollmentId)}/assign-time`, 'POST', body);
}
async function assignTimeToEnrollment(enrollmentId, studentId, moduleId) {
  const timeSlotId = ui.profileAssignTime[enrollmentId];
  if (!timeSlotId) { showToast('Pick a class time first — type to search, then choose one.', 'error'); return; }
  try {
    const result = await assignTimeRequest(enrollmentId, timeSlotId, moduleId);
    showToast(result?.message || 'Class time assigned. The student is now in that class section.', 'success');
    await reload(['enrollments', 'students', 'sections', 'dashboard']);
    renderCurrentView();
    if (studentId) await viewStudent(studentId); // refresh the open profile
  } catch (err) { showToast(err.message, 'error'); }
}
async function bulkAssignTime() {
  const enrollmentIds = Object.keys(ui.enrollmentChecked).map(num).filter(Boolean);
  if (!enrollmentIds.length) { showToast('Tick at least one student first.', 'error'); return; }
  if (!ui.bulkAssignTimeSlotId) { showToast('Pick a class time first — type to search, then choose one.', 'error'); return; }
  const timeSlotId = num(ui.bulkAssignTimeSlotId);
  try {
    let message = '';
    try {
      const result = await apiJson('/api/enrollments/bulk-assign-time', 'POST',
        { enrollmentIds, timeSlotId });
      message = result?.message || '';
    } catch (err) {
      // Older backend without the bulk endpoint: assign one by one.
      if (err.status !== 404 && !/404|not found/i.test(err.message || '')) throw err;
      const failures = [];
      for (const id of enrollmentIds) {
        const enrollment = (state.enrollments || []).find(e => e.id === id);
        try { await assignTimeRequest(id, timeSlotId, enrollment?.moduleId); }
        catch (oneErr) { failures.push(oneErr.message); }
      }
      if (failures.length === enrollmentIds.length) throw new Error(failures[0]);
      message = failures.length
        ? `Time assigned to ${enrollmentIds.length - failures.length} of ${enrollmentIds.length} student(s). ${failures.length} failed: ${failures[0]}`
        : '';
    }
    ui.enrollmentChecked = {};
    await reload(['enrollments', 'students', 'sections', 'dashboard']);
    renderCurrentView();
    showToast(message || `Class time assigned to ${enrollmentIds.length} student(s). They now appear in that class section and in Attendance.`, 'success');
  } catch (err) { showToast(err.message, 'error'); }
}

function refreshEnrollmentCourse(form) {
  refreshCourseModules(form, 'enrollment-module-wrap');
  refreshFirstPayment(form);
  refreshStudentSectionInfo(form);
}
function openEnrollmentForm(preset = {}) {
  const existing = preset.enrollmentId ? state.enrollments.find(e => e.id === preset.enrollmentId) : null;
  const studentId = existing?.studentId || preset.studentId || '';
  if (studentId && !(state.students || []).some(x => x.id === num(studentId))) {
    ensureStudentCached(studentId)
      .then(student => { if (student) openEnrollmentForm(preset); })
      .catch(err => showToast(err.message, 'error'));
    return;
  }
  const courseId = existing?.courseId || preset.courseId || '';
  const intakeId = existing?.intakeId || preset.intakeId || '';
  const course = state.courses.find(c => c.id === num(courseId));
  const students = state.students.filter(s => s.status === 'Active' || s.id === num(studentId));
  openModal(modalShell(existing ? 'Edit Study Details' : 'Enroll in Course', `
    <form id="enrollment-form" class="fk-form-grid">
      ${formSection('Student')}
      <div class="fk-span-2">${field('Student *', comboInput('studentId',
        studentComboOptions(students), studentId,
        { placeholder: 'Select student', required: true, forceCombo: true }),
        '', { prefilled: !!preset.studentId })}</div>
      ${formSection('Course & time')}
      ${field('Course *', comboInput('courseId',
        courseComboOptions(state.courses.filter(c => c.isActive || c.id === num(courseId)), true), courseId,
        { placeholder: 'Select course', required: true, onchange: 'refreshEnrollmentCourse(this.form)' }),
        '', { prefilled: !!preset.courseId })}
      <div id="enrollment-module-wrap" class="contents">${moduleField(courseId, existing?.moduleId || '', 'refreshStudentSectionInfo(this.form)')}</div>
      ${field('Batch *', comboInput('intakeId', batchComboOptions(state.intakes), intakeId,
        { placeholder: 'Select batch', required: true, onchange: 'refreshStudentSectionInfo(this.form)' }),
        '', { prefilled: !!preset.intakeId })}
      ${studentTimeField(existing?.timeSlotId || '')}
      <div class="fk-span-2">${field('Schedule type', optionTiles('scheduleType', [
        { value: 'Normal', label: 'Normal', description: 'Sat–Wed', icon: 'fa-calendar-days' },
        { value: 'Weekend', label: 'Weekend', description: 'Thu–Fri', icon: 'fa-calendar-week' }
      ], existing?.scheduleType || (course?.defaultScheduleType === 'Weekend' ? 'Weekend' : 'Normal'),
        '', { ariaLabel: 'Schedule type' }))}</div>
      ${field('Start date', dateInput('startDate', existing?.startDate || todayInput()))}
      ${formSection('Payment')}
      ${existing
        ? field('Discount', numberInput('discount', existing?.discount ?? 0, 'min="0" step="0.01"', { prefix: '$' }))
        : firstPaymentFields(courseId)}
      ${formButtons(existing ? 'Save Changes' : 'Enroll Student')}
    </form>`), 'lg');
  refreshStudentSectionInfo(document.getElementById('enrollment-form'));
  refreshFirstPaymentSummary(document.getElementById('enrollment-form'));
  document.getElementById('enrollment-form').addEventListener('submit', event => submitForm(event, async fd => {
    const chosenCourse = state.courses.find(c => c.id === num(fd.get('courseId')));
    const student = state.students.find(s => s.id === num(fd.get('studentId')));
    const startDate = fd.get('startDate') || todayInput();
    const timeSlotId = fd.get('timeSlotId') ? num(fd.get('timeSlotId')) : null;
    const body = {
      studentId: num(fd.get('studentId')), courseId: num(fd.get('courseId')),
      intakeId: num(fd.get('intakeId')),
      moduleId: fd.get('moduleId') ? num(fd.get('moduleId')) : null,
      timeSlotId,
      branchId: student?.branchId ?? existing?.branchId ?? null,
      // With a time chosen the backend finds or creates the matching section;
      // without one, keep any section already assigned when editing.
      primarySectionId: timeSlotId ? null : (existing?.primarySectionId ?? null),
      scheduleType: fd.get('scheduleType'), status: existing?.status || 'Active',
      startDate, expectedEndDate: existing?.expectedEndDate || startDate,
      // No tuition/certificate sent: backend derives stage fees.
      discount: num(fd.get('discount'))
    };
    if (existing) {
      await apiJson(`/api/enrollments/${existing.id}`, 'PUT', body);
      closeModal();
      showToast('Study details updated.', 'success');
    } else {
      const enrolled = await apiJson('/api/enrollments', 'POST', body);
      const enrollmentId = enrolled?.enrollmentId ?? enrolled?.enrollment?.id ?? enrolled?.id;
      try {
        await recordFirstPayment(body.studentId, enrollmentId, fd);
        closeModal();
        showToast('Student enrolled.', 'success');
      } catch (payErr) {
        closeModal();
        showToast(`Enrollment created, but first payment failed: ${payErr.message}`, 'error');
      }
    }
    await reload(['enrollments', 'students', 'sections', 'dashboard', 'payments']);
    renderCurrentView();
  }));
}


// ------------------------------------------------------------- class sections
// Cards are labelled time first · component/course · batch · branch ·
// room/teacher, sorted by class time. Sections that would look identical
// under that label (legacy duplicates differing only by an old
// "Afternoon"/"Evening" name) are merged into one card with the combined
// student count; the underlying sections stay listed in the card footer
// so the Manager can still edit/delete each one.
function groupClassSections(sections) {
  const groups = new Map();
  for (const sec of sections || []) {
    const parts = sectionDisplayParts(sec);
    const key = [parts.time, parts.component || parts.course, parts.batch,
      parts.branch, parts.room, parts.teacher, sec.status || '']
      .join('|').toLowerCase();
    if (!groups.has(key)) {
      groups.set(key, { key, parts, sections: [], enrolledCount: 0, maxCapacity: 0, schedules: [] });
    }
    const group = groups.get(key);
    group.sections.push(sec);
    group.enrolledCount += num(sec.enrolledCount ?? sec.studentCount);
    group.maxCapacity += num(sec.maxCapacity);
    for (const sc of sec.schedules || []) {
      const scheduleKey = [sc.dayOfWeek, scheduleTimeLabel(sc),
        sc.roomName || '', sc.instructorName || ''].join('|').toLowerCase();
      if (!group.schedules.some(x => x._key === scheduleKey)) {
        group.schedules.push({ ...sc, _key: scheduleKey, _sectionId: sec.id });
      }
    }
  }
  return [...groups.values()].sort((a, b) =>
    sectionTimeSortKey(a.sections[0]) - sectionTimeSortKey(b.sections[0]) ||
    String(a.parts.component || a.parts.course).localeCompare(String(b.parts.component || b.parts.course)) ||
    String(a.parts.batch).localeCompare(String(b.parts.batch)));
}
// "Saturday, Sunday, Monday · 8:00 AM – 9:00 AM · Room 1 · Teacher"
function scheduleSummaryLines(schedules) {
  const byTime = new Map();
  for (const sc of schedules || []) {
    const key = [scheduleTimeLabel(sc), sc.roomName || '', sc.instructorName || '']
      .join('|').toLowerCase();
    if (!byTime.has(key)) byTime.set(key, { sc, days: [] });
    if (sc.dayOfWeek && !byTime.get(key).days.includes(sc.dayOfWeek)) {
      byTime.get(key).days.push(sc.dayOfWeek);
    }
  }
  return [...byTime.values()].map(({ sc, days }) => {
    const orderedDays = [...days].sort((a, b) => DAYS.indexOf(a) - DAYS.indexOf(b));
    return [orderedDays.join(', '), scheduleTimeLabel(sc), sc.roomName, sc.instructorName]
      .filter(Boolean).join(' · ');
  });
}
function renderClasses() {
  const term = ui.classSearch.toLowerCase();
  const scopeName = scopedIntakeName();
  const visible = (state.sections || []).filter(sec =>
    (!ui.intakeScope || String(sec.intakeId ?? '') === String(ui.intakeScope) || sec.intakeName === scopeName) &&
    (!term ||
    [sectionDisplayLabel(sec, true), sec.sectionName, sec.courseName, sec.moduleName,
     sec.intakeName, sec.branchName].join(' ').toLowerCase().includes(term)));
  const groups = groupClassSections(visible);
  const emptyGroups = groups.filter(g => g.enrolledCount === 0).length;
  return pageHeader('Class Sections',
      `${groups.length} class time${groups.length === 1 ? '' : 's'} · ${state.sections.length} sections` +
      (emptyGroups ? ` · ${emptyGroups} with no students yet` : ''),
      isManager() ? primaryBtn('Add section', 'openSectionForm()', 'fa-plus') : '') + `
    <div class="flex flex-wrap gap-3 mb-5">
      ${searchBox(ui.classSearch, "ui.classSearch=this.value;renderCurrentViewKeepFocus(this)",
        'Search by time, component, course or batch…')}
    </div>
    ${groups.length ? `<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      ${groups.map(group => {
        const sec = group.sections[0];
        const parts = group.parts;
        const merged = group.sections.length > 1;
        const ids = group.sections.map(x => x.id).join(',');
        return `<section class="bg-white rounded-2xl border ${group.enrolledCount === 0 ? 'border-amber-300' : 'border-slate-200'} p-5">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <h4 class="font-semibold text-slate-900 text-lg leading-tight">${esc(parts.time || 'No time set')}</h4>
            <p class="text-sm font-bold text-slate-700">${esc(parts.component || parts.course || sec.sectionName)}${parts.component && parts.course ? ` <span class="font-semibold text-slate-400">· ${esc(parts.course)}</span>` : ''}</p>
            <p class="text-xs text-slate-500 mt-0.5">${esc([parts.batch, parts.branch, parts.room, parts.teacher].filter(Boolean).join(' · ') || '—')}</p>
            <p class="flex flex-wrap gap-1.5 mt-2">
              ${group.enrolledCount > 0
                ? badge(`${group.enrolledCount} student${group.enrolledCount === 1 ? '' : 's'}`, 'green')
                : badge('No students assigned yet', 'warning')}
              ${merged ? badge(`${group.sections.length} duplicate sections merged`, 'blue') : ''}
              ${parts.branch ? branchBadge(parts.branch) : ''}
            </p>
          </div>
          ${statusBadge(sec.status)}
        </div>
        ${group.maxCapacity ? `<div class="mt-4">
          <div class="flex justify-between text-xs font-bold text-slate-500 mb-1">
            <span>${group.enrolledCount} enrolled</span><span>${Math.max(0, group.maxCapacity - group.enrolledCount)} seats left of ${group.maxCapacity}</span></div>
          <div class="h-2 bg-slate-100 rounded-full overflow-hidden">
            <div class="h-full bg-emerald-500" style="width:${Math.min(100, group.enrolledCount / group.maxCapacity * 100)}%"></div></div>
        </div>` : ''}
        <div class="mt-4 space-y-2">
          ${scheduleSummaryLines(group.schedules).length
            ? scheduleSummaryLines(group.schedules).map(line => `
            <div class="bg-slate-50 rounded-xl px-3 py-2 text-sm font-semibold text-slate-700">${esc(line)}</div>`).join('')
            : '<p class="text-sm text-slate-500">No schedule yet.</p>'}
        </div>
        <div class="flex flex-wrap gap-2 mt-4">
          ${rowActions([{label:'Students',icon:'fa-eye',onclick:`viewSectionStudents('${ids}')`},
            group.enrolledCount === 0 ? {label:'Assign student times',icon:'fa-clock',onclick:"navigate('students')"} : null,
            !merged && isManager() ? {label:'Add Schedule',icon:'fa-calendar-plus',onclick:`openScheduleForm(${sec.id})`} : null,
            !merged && isManager() ? {label:'Edit',icon:'fa-pen',onclick:`openSectionForm(${sec.id})`} : null,
            !merged && isManager() ? {label:'Delete',icon:'fa-trash',danger:true,onclick:`deleteSection(${sec.id})`} : null])}
        </div>
        ${merged ? `<div class="mt-4 pt-3 border-t border-slate-100 space-y-1.5">
          <p class="text-xs font-bold text-slate-400 uppercase tracking-wide">Sections in this class time</p>
          ${group.sections.map(x => `<div class="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span class="font-semibold text-slate-600">${esc(x.sectionName)}
              <span class="text-xs text-slate-400">· ${num(x.enrolledCount ?? x.studentCount)} students</span></span>
            ${isManager() ? `<span class="flex gap-1.5">
              ${rowActions([{label:'Add Schedule',icon:'fa-calendar-plus',onclick:`openScheduleForm(${x.id})`},
              {label:'Edit',icon:'fa-pen',onclick:`openSectionForm(${x.id})`},
              {label:'Delete',icon:'fa-trash',danger:true,onclick:`deleteSection(${x.id})`}])}</span>` : ''}
          </div>`).join('')}
        </div>` : ''}
      </section>`;
      }).join('')}</div>`
    : emptyState('fa-presentation', term ? 'No class sections match your search' : 'No class sections yet',
        term ? 'Clear the search to see every class time.' : 'Assign a student a class time from Students and their section is created here automatically.',
        isManager() && !term ? `<div class="mt-4">${primaryBtn('Add section', 'openSectionForm()', 'fa-plus')}</div>` : '')}`;
}

function openSectionForm(sectionId = null) {
  const s = sectionId ? state.sections.find(x => x.id === sectionId) : null;
  const courseId = s?.courseId || '';
  const modules = state.courses.find(c => c.id === num(courseId))?.modules || [];
  openModal(modalShell(s ? 'Edit Class Section' : 'Add Class Section', `
    <form id="section-form" class="fk-form-grid">
      ${formSection('Basics')}
      ${field('Section name *', textInput('sectionName', s?.sectionName || '', 'required maxlength="80" placeholder="e.g. 2pm Afternoon"'))}
      ${field('Course *', comboInput('courseId',
        courseComboOptions(state.courses.filter(c => c.isActive || c.id === num(courseId))), courseId,
        { placeholder: 'Select course', required: true, onchange: 'refreshSectionModules(this.form)' }))}
      <div id="section-module-wrap" class="contents">${sectionModuleField(courseId, modules, s?.moduleId || '')}</div>
      ${field('Batch *', comboInput('intakeId', batchComboOptions(state.intakes), s?.intakeId || '',
        { placeholder: 'Select batch', required: true }))}
      ${formSection('Capacity & location')}
      ${field('Max capacity *', numberInput('maxCapacity', s?.maxCapacity ?? 30,
        'required min="1" max="10000" step="1"', { suffix: 'seats', stepper: true }))}
      ${field('Room', comboInput('roomId',
        [{ value: '', label: 'No default room' },
         ...roomComboOptions(state.rooms.filter(r => r.status === 'Available' || r.id === s?.roomId))],
        s?.roomId || '', { placeholder: 'Select room' }))}
      ${field('Instructor', comboInput('instructorId',
        [{ value: '', label: 'No default instructor' },
         ...instructorComboOptions(state.instructors.filter(i => i.status === 'Active' || i.id === s?.instructorId))],
        s?.instructorId || '', { placeholder: 'Select instructor' }))}
      ${field('Branch', selectInput('branchId', branchOptions('Shared / all branches'), s?.branchId ?? ''))}
      <div class="fk-span-2">${field('Status *', optionTiles('status', [
        { value: 'Active', label: 'Active', icon: 'fa-circle-check' },
        { value: 'Inactive', label: 'Inactive', icon: 'fa-circle-pause' },
        { value: 'Completed', label: 'Completed', icon: 'fa-flag-checkered' },
        { value: 'Cancelled', label: 'Cancelled', icon: 'fa-ban' }
      ], s?.status || 'Active', '', { ariaLabel: 'Status' }))}</div>
      ${formButtons(s ? 'Save Changes' : 'Create Section')}
    </form>`), 'lg');
  document.getElementById('section-form').addEventListener('submit', event => submitForm(event, async fd => {
    const body = {
      sectionName: fd.get('sectionName').trim(), status: fd.get('status') || 'Active',
      courseId: num(fd.get('courseId')), moduleId: fd.get('moduleId') ? num(fd.get('moduleId')) : null,
      intakeId: num(fd.get('intakeId')), maxCapacity: num(fd.get('maxCapacity')),
      roomId: fd.get('roomId') ? num(fd.get('roomId')) : null,
      instructorId: fd.get('instructorId') ? num(fd.get('instructorId')) : null,
      branchId: fd.get('branchId') ? num(fd.get('branchId')) : null
    };
    if (s) await apiJson(`/api/classsections/${s.id}`, 'PUT', body);
    else await apiJson('/api/classsections', 'POST', body);
    closeModal();
    showToast(s ? 'Section updated.' : 'Section created.', 'success');
    await reload(['sections', 'timetable', 'enrollments']);
    renderCurrentView();
  }));
}
function sectionModuleField(courseId, modules, selected = '') {
  if (!courseId) {
    return field('Component', selectInput('moduleId', [], '', 'disabled',
      { placeholder: 'Select component' }), 'Choose a course first');
  }
  if (!(modules || []).length) return '';
  return field('Component', comboInput('moduleId',
    [{ value: '', label: 'Whole course' },
     ...modules.map(m => ({ value: m.id, label: m.name,
       sub: m.sequenceOrder ? `Component ${num(m.sequenceOrder)}` : '' }))],
    selected, { placeholder: 'Select component' }));
}
function refreshSectionModules(form) {
  const courseId = form.querySelector('[name="courseId"]').value;
  const course = state.courses.find(c => c.id === num(courseId));
  document.getElementById('section-module-wrap').innerHTML =
    sectionModuleField(courseId, course?.modules || []);
}
async function deleteSection(sectionId) {
  if (!await confirmAction('Delete Section',
    'Delete this section and its schedules? This only works if no students are enrolled in it.', 'Delete')) return;
  try {
    await apiJson(`/api/classsections/${sectionId}`, 'DELETE');
    showToast('Section deleted.', 'success');
    await reload(['sections', 'timetable']);
    renderCurrentView();
  } catch (err) { showToast(err.message, 'error'); }
}
async function viewSectionStudents(sectionIds) {
  const ids = String(sectionIds).split(',').map(num).filter(Boolean);
  try {
    const sections = await Promise.all(ids.map(id => api(`/api/classsections/${id}`)));
    const seen = new Set();
    const students = sections.flatMap(section => section.students || []).filter(st => {
      const key = st.id ?? st.studentId ?? `${st.studentCode}|${st.fullName}`;
      if (seen.has(key)) return false;
      seen.add(key); return true;
    });
    const titleSection = sections[0] || sectionById(ids[0]) || {};
    openModal(modalShell(`${sectionDisplayLabel(titleSection, true) || titleSection.sectionName || 'Class'} — Students`,
      students.length
      ? tableWrap(['Student', 'Phone', 'Status', 'Enrolled'],
          students.map(st => `<tr><td class="px-4 py-3"><span class="font-bold">${esc(st.fullName)}</span>
            <span class="block text-xs text-slate-400 font-mono">${esc(st.studentCode)}</span></td>
            <td class="px-4 py-3">${esc(st.phone || '—')}</td>
            <td class="px-4 py-3">${statusBadge(st.status)}</td>
            <td class="px-4 py-3">${fmtDate(st.enrolledAt)}</td></tr>`).join(''))
      : `<p class="text-sm text-slate-600 mb-4">No students assigned to this time yet — assign student times from Students.</p>
         ${btn('Go to Students', "closeModal();navigate('students')", 'green', 'fa-graduation-cap')}`), true);
  } catch (err) { showToast(err.message, 'error'); }
}

function openScheduleForm(sectionId, scheduleId = null) {
  const section = state.sections.find(s => s.id === sectionId);
  const schedule = scheduleId ? (section?.schedules || []).find(sc => sc.id === scheduleId) : null;
  openModal(modalShell(schedule ? 'Edit Schedule' : 'Add Schedule', `
    <form id="schedule-form" class="fk-form-grid">
      <p class="fk-span-2 text-sm" style="color:var(--text-2)">${esc(sectionDisplayLabel(section, true) || section?.sectionName || '')}</p>
      ${field('Day *', selectInput('dayOfWeek', DAYS, schedule?.dayOfWeek || '', 'required',
        { placeholder: 'Select day', required: true }))}
      ${field('Time slot *', comboInput('timeSlotId', timeSlotComboOptions(),
        schedule?.timeSlotId || '', { placeholder: 'Select time slot', required: true }))}
      ${field('Room', comboInput('roomId',
        [{ value: '', label: `Section default (${section?.roomName || 'none'})` },
         ...roomComboOptions(state.rooms.filter(r => r.status === 'Available'))],
        schedule && schedule.roomId !== section?.roomId ? schedule.roomId : '',
        { placeholder: 'Select room' }))}
      ${field('Instructor', comboInput('instructorId',
        [{ value: '', label: `Section default (${section?.instructorName || 'none'})` },
         ...instructorComboOptions(state.instructors.filter(i => i.status === 'Active'))],
        schedule && schedule.instructorId !== section?.instructorId ? schedule.instructorId : '',
        { placeholder: 'Select instructor' }))}
      ${formButtons(schedule ? 'Save Schedule' : 'Add Schedule')}
    </form>`));
  document.getElementById('schedule-form').addEventListener('submit', event => submitForm(event, async fd => {
    const body = {
      classSectionId: sectionId, dayOfWeek: fd.get('dayOfWeek'),
      timeSlotId: num(fd.get('timeSlotId')),
      roomId: fd.get('roomId') ? num(fd.get('roomId')) : null,
      instructorId: fd.get('instructorId') ? num(fd.get('instructorId')) : null
    };
    if (schedule) await apiJson(`/api/classsections/schedule/${schedule.id}`, 'PUT', body);
    else await apiJson('/api/classsections/schedule', 'POST', body);
    closeModal();
    showToast('Schedule saved with no conflicts.', 'success');
    await reload(['sections', 'timetable', 'dashboard']);
    renderCurrentView();
  }));
}
async function deleteSchedule(scheduleId) {
  if (!await confirmAction('Delete Schedule', 'Remove this class from the timetable?', 'Delete')) return;
  try {
    await apiJson(`/api/classsections/schedule/${scheduleId}`, 'DELETE');
    showToast('Schedule deleted.', 'success');
    await reload(['sections', 'timetable', 'dashboard']);
    renderCurrentView();
  } catch (err) { showToast(err.message, 'error'); }
}

// ----------------------------------------------------------------- timetable
function renderTimetable() {
  const days = state.timetable?.days || [];
  const selected = ui.timetableDay || DAYS[new Date().getDay()] || 'Saturday';
  const day = days.find(d => d.day === selected) || { day: selected, totalClasses: 0, timeSlots: [] };
  return pageHeader('Timetable', `${num(state.timetable?.totalSchedules)} scheduled classes each week`,
      isManager() ? btn('Manage Sections', "navigate('classes')", 'dark', 'fa-presentation') : '') + `
    <div class="chip-row">
      ${DAYS.map(d => {
        const count = days.find(x => x.day === d)?.totalClasses || 0;
        return `<button onclick="ui.timetableDay='${d}';renderCurrentView()" class="section-chip"
          aria-pressed="${d === selected}">${d}${count > 0 ? ` · ${count}` : ''}</button>`;
      }).join('')}
    </div>
    ${(day.timeSlots || []).length ? `<div class="space-y-4">${day.timeSlots.map(slot => `
      <section class="card">
        <div class="flex flex-wrap items-center gap-3 mb-4">
          <h4 class="font-semibold text-slate-900">${esc(slot.timeSlotName)}</h4>
          ${badge(slot.sessionType, 'slate')}
          ${slot.hasParallelClasses ? badge(`${slot.parallelCount} parallel classes`, 'amber') : ''}
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          ${(slot.classes || []).map(c => `<div class="border border-slate-100 bg-slate-50/60 rounded-2xl p-4">
            <p class="font-semibold text-slate-900">${esc(c.courseName)}</p>
            <p class="text-sm text-slate-500">${esc(c.moduleName || c.categoryName || '')}</p>
            <p class="text-xs text-slate-500 mt-2">${esc(c.sectionName)} · ${esc(c.intakeName)}${c.branchName ? ' · ' + esc(c.branchName) : ''}</p>
            <p class="text-xs text-slate-500">${esc(c.roomName)} · ${esc(c.instructorName)}</p>
          </div>`).join('')}
        </div>
      </section>`).join('')}</div>`
    : emptyState('fa-calendar-clock', `No classes on ${selected}`, 'Add a schedule from Class Sections to fill this day.')}`;
}


// ---------------------------------------------------------------- attendance
// Sheets-style grid, Diploma in ICT sections only: students are rows,
// dates are columns (college week Saturday-Friday, or a whole month).
// Click a cell to cycle P -> A -> L -> E; blank means not marked yet.
// Only changed cells are sent on Save, grouped by date, through the
// existing POST /api/attendance/mark.
//
// Data loading is defensive about the backend shape:
//   1. Preferred: GET /api/attendance/grid?sectionId=&from=&to= returning
//      students plus records by date (top-level records/marks array, or
//      per-student records/marks/byDate/statusByDate maps or arrays).
//   2. Fallback (older backend, single-date grid only): fetch the grid
//      per date in the visible range. That API defaults unmarked
//      students to "Present", so the sections endpoint's markedCount
//      for the date decides whether a day is really marked (week view);
//      in month view an all-Present day with no other marks is treated
//      as unmarked. Either way blank cells are never invented marks.
let attendanceSeq = 0;
let attModel = null; // { section, dates, students, cells: Map }
let attPendingMarkAll = false;
const ATT_STATUSES = ['Present', 'Absent', 'Late', 'Excused'];
const ATT_LETTER = { Present: 'P', Absent: 'A', Late: 'L', Excused: 'E' };
const ATT_CELL_CLASS = {
  Present: 'att-p', Absent: 'att-a', Late: 'att-l', Excused: 'att-e', '': 'att-blank'
};

function attNormalizeStatus(raw) {
  if (raw === null || raw === undefined) return '';
  const value = String(raw).trim();
  if (!value) return '';
  const byLetter = { P: 'Present', A: 'Absent', L: 'Late', E: 'Excused' };
  if (byLetter[value.toUpperCase()] && value.length === 1) return byLetter[value.toUpperCase()];
  return ATT_STATUSES.find(st => st.toLowerCase() === value.toLowerCase()) || '';
}
function attKey(studentId, date) { return `${studentId}|${date}`; }
function isoDateOf(date) { return date.toISOString().slice(0, 10); }
function dateFromIso(iso) {
  const [y, m, d] = String(iso).split('-').map(num);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}
function addDaysIso(iso, days) {
  const date = dateFromIso(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return isoDateOf(date);
}
// Visible range for the current mode/anchor. Week = Saturday..Friday
// (the college week), month = the calendar month of the anchor.
function attendanceRange() {
  const anchor = ui.attendanceDate || todayInput();
  const dates = [];
  if (ui.attendanceMode === 'month') {
    const first = anchor.slice(0, 8) + '01';
    const start = dateFromIso(first);
    const daysInMonth = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
    for (let i = 0; i < daysInMonth; i++) dates.push(addDaysIso(first, i));
    return {
      from: dates[0], to: dates[dates.length - 1], dates,
      label: start.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    };
  }
  const dow = dateFromIso(anchor).getUTCDay(); // 0 Sun .. 6 Sat
  const saturday = addDaysIso(anchor, -((dow + 1) % 7));
  for (let i = 0; i < 7; i++) dates.push(addDaysIso(saturday, i));
  return {
    from: dates[0], to: dates[6], dates,
    label: `${fmtDate(dates[0])} – ${fmtDate(dates[6])}`
  };
}
function attDayName(iso) {
  return dateFromIso(iso).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
}
function attStudentTotals(model, studentId) {
  const totals = { Present: 0, Absent: 0, Late: 0, Excused: 0, marked: 0 };
  for (const date of model.dates) {
    const status = model.cells.get(attKey(studentId, date))?.status || '';
    if (status) { totals[status]++; totals.marked++; }
  }
  totals.percent = totals.marked
    ? Math.round(((totals.Present + totals.Late) / totals.marked) * 100) : null;
  return totals;
}
function attDirtyCells(model) {
  if (!model) return [];
  const dirty = [];
  for (const [key, cell] of model.cells) {
    if (cell.status !== cell.original) {
      const [studentId, date] = key.split('|');
      dirty.push({ studentId: num(studentId), date, status: cell.status, enrollmentId: cell.enrollmentId });
    }
  }
  return dirty;
}
function attBlankModel(section, dates, students) {
  const cells = new Map();
  for (const st of students) {
    for (const date of dates) {
      cells.set(attKey(st.studentId, date),
        { status: '', original: '', enrollmentId: st.enrollmentId ?? null });
    }
  }
  return { section: section || {}, dates, students, cells };
}
function attSetCell(model, studentId, date, rawStatus) {
  const cell = model.cells.get(attKey(studentId, date));
  if (!cell) return;
  cell.status = attNormalizeStatus(rawStatus);
  cell.original = cell.status;
}
// Parse a range-shaped grid response; returns null when the response is
// the legacy single-date shape so the caller can fall back per date.
function parseAttendanceRange(data, dates) {
  const students = (data?.students || data?.rows || []).map(st => ({
    studentId: st.studentId ?? st.id,
    studentCode: st.studentCode || st.studentIdCode || '',
    studentName: st.studentName || st.fullName || '',
    enrollmentId: st.enrollmentId ?? null,
    _raw: st
  })).filter(st => st.studentId !== undefined && st.studentId !== null);
  const topRecords = data?.records || data?.marks || data?.attendanceRecords || null;
  const perStudent = students.some(st =>
    st._raw.records || st._raw.marks || st._raw.byDate ||
    st._raw.statusByDate || st._raw.recordsByDate || st._raw.attendance);
  const rangeShaped = Array.isArray(data?.dates) || Array.isArray(topRecords) ||
    !!(data?.from || data?.to) || perStudent;
  if (!rangeShaped) return null;
  const model = attBlankModel(data?.section || {}, dates, students);
  const dateSet = new Set(dates);
  const applyRecord = (studentId, date, status) => {
    const day = String(date || '').slice(0, 10);
    if (dateSet.has(day)) attSetCell(model, studentId, day, status);
  };
  for (const record of topRecords || []) {
    applyRecord(record.studentId ?? record.id, record.date, record.status);
  }
  for (const st of students) {
    const raw = st._raw;
    for (const source of [raw.records, raw.marks, raw.attendance]) {
      if (Array.isArray(source)) {
        source.forEach(r => applyRecord(st.studentId, r.date, r.status));
      } else if (source && typeof source === 'object') {
        Object.entries(source).forEach(([date, status]) =>
          applyRecord(st.studentId, date, typeof status === 'object' ? status?.status : status));
      }
    }
    for (const source of [raw.byDate, raw.statusByDate, raw.recordsByDate]) {
      if (source && typeof source === 'object' && !Array.isArray(source)) {
        Object.entries(source).forEach(([date, status]) =>
          applyRecord(st.studentId, date, typeof status === 'object' ? status?.status : status));
      }
    }
    delete st._raw;
  }
  return model;
}
// Build a model from legacy single-date grids: { isoDate: gridResponse },
// with markedCountByDate from the sections endpoint when available.
function modelFromDailyGrids(gridsByDate, dates, markedCountByDate = {}) {
  const studentsById = new Map();
  let section = {};
  for (const date of dates) {
    const grid = gridsByDate[date];
    if (grid?.section) section = grid.section;
    for (const st of grid?.students || []) {
      if (!studentsById.has(st.studentId)) {
        studentsById.set(st.studentId, {
          studentId: st.studentId, studentCode: st.studentCode || '',
          studentName: st.studentName || '', enrollmentId: st.enrollmentId ?? null
        });
      }
    }
  }
  const students = [...studentsById.values()]
    .sort((a, b) => String(a.studentName).localeCompare(String(b.studentName)));
  const model = attBlankModel(section, dates, students);
  for (const date of dates) {
    const rows = gridsByDate[date]?.students || [];
    const markedCount = markedCountByDate[date];
    // Legacy grid defaults unmarked students to Present. A day nobody
    // marked must stay blank, not become a column of invented P's.
    const unmarkedDay = markedCount !== undefined && markedCount !== null
      ? num(markedCount) === 0
      : rows.length > 0 && rows.every(st => attNormalizeStatus(st.status) === 'Present');
    if (unmarkedDay) continue;
    for (const st of rows) {
      if (st.status === null || st.status === undefined) continue;
      attSetCell(model, st.studentId, date, st.status);
    }
  }
  return model;
}
// Section picker options: time · component · batch · branch, sorted by
// time. Identical-looking labels get a distinguishing suffix so the
// searchable picker never hides a section.
function attendanceSectionOptions(sections) {
  const sorted = [...(sections || [])].sort((a, b) =>
    sectionTimeSortKey(a) - sectionTimeSortKey(b) ||
    sectionDisplayLabel(a).localeCompare(sectionDisplayLabel(b)));
  const labelCounts = new Map();
  sorted.forEach(sec => {
    const label = sectionDisplayLabel(sec);
    labelCounts.set(label, (labelCounts.get(label) || 0) + 1);
  });
  const used = new Set();
  return sorted.map(sec => {
    let label = sectionDisplayLabel(sec);
    if (labelCounts.get(label) > 1) {
      const parts = sectionDisplayParts(sec);
      const extra = [parts.room, parts.teacher].filter(Boolean).join(' · ') ||
        sec.sectionName || `${num(sec.studentCount)} students`;
      label = `${label} · ${extra}`;
      if (used.has(label.toLowerCase())) label = `${label} · #${sec.sectionId ?? sec.id}`;
    }
    used.add(label.toLowerCase());
    return {
      value: sec.sectionId ?? sec.id,
      label,
      sub: [`${num(sec.studentCount)} students`, sec.sectionName,
        num(sec.markedCount) ? `${num(sec.markedCount)} marked today` : '']
        .filter(Boolean).join(' · '),
      search: [sec.sectionName, sec.courseName, sec.moduleName, sec.intakeName,
        sec.branchName, timeLabelForSection(sec)].filter(Boolean).join(' ')
    };
  });
}

function renderAttendance() {
  if (!ui.attendanceDate) ui.attendanceDate = todayInput();
  return `<div id="attendance-toolbar"><div class="skeleton" style="height:96px" aria-busy="true"></div></div>
    <div id="attendance-grid"></div>`;
}
function attendanceVisibleSections() {
  const sections = [...(state.attendanceSections || [])]
    .sort((a, b) => sectionTimeSortKey(a) - sectionTimeSortKey(b) ||
      sectionDisplayLabel(a).localeCompare(sectionDisplayLabel(b)));
  if (!ui.intakeScope) return sections;
  const name = scopedIntakeName();
  const filtered = sections.filter(sec =>
    String(sec.intakeId ?? '') === String(ui.intakeScope) || (name && sec.intakeName === name));
  return filtered.length ? filtered : sections;
}
function friendlyDate(iso) {
  return dateFromIso(iso).toLocaleDateString('en-GB',
    { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}
function renderAttendanceToolbar() {
  const box = document.getElementById('attendance-toolbar');
  if (!box) return;
  const sections = attendanceVisibleSections();
  const range = attendanceRange();
  const date = ui.attendanceDate || todayInput();
  const scopeName = scopedIntakeName();
  box.innerHTML = `
    <div class="toolbar att-toolbar" style="margin-bottom:8px">
      <div class="seg att-view-seg" role="group" aria-label="Attendance view">
        ${[['roster', 'Roster'], ['sheet', 'Sheet']].map(([view, label]) =>
          `<button type="button" aria-pressed="${ui.attendanceView === view}" class="seg-p"
            onclick="attendanceSetView('${view}')">${label}</button>`).join('')}
      </div>
      ${ui.attendanceView === 'sheet' ? `<div class="seg att-view-seg" role="group" aria-label="Sheet range">
        ${['week', 'month'].map(mode => `<button type="button" aria-pressed="${ui.attendanceMode === mode}" class="seg-p"
          onclick="attendanceSetMode('${mode}')">${mode === 'week' ? 'Week' : 'Month'}</button>`).join('')}
      </div>` : ''}
      <span class="att-date-nav"><button type="button" class="btn btn-secondary" aria-label="Previous" onclick="attendanceShift(-1)"><i class="fa-solid fa-chevron-left"></i></button>
      <button type="button" class="btn btn-secondary" onclick="attendanceGoToday()">Today</button>
      <button type="button" class="btn btn-secondary" aria-label="Next" onclick="attendanceShift(1)"><i class="fa-solid fa-chevron-right"></i></button></span>
      <strong class="att-date-label">${esc(ui.attendanceView === 'roster' ? friendlyDate(date) : range.label)}</strong>
      <span class="fk-toolbar-control att-date-picker">${dateInput('attendanceJump', date, '',
        { ariaLabel: 'Jump to date', onchange: 'attendanceJumpToDate(this.value)' })}</span>
    </div>
    <div class="chip-row att-chip-row" role="group" aria-label="Class section">
      ${sections.length ? sections.map(sec => {
        const id = sec.sectionId ?? sec.id;
        const p = sectionDisplayParts(sec);
        const count = num(sec.studentCount);
        const otherIntake = scopeName && sec.intakeName && sec.intakeName !== scopeName;
        return `<button type="button" class="section-chip" aria-pressed="${String(id) === String(ui.attendanceSectionId)}"
          title="${esc(sectionDisplayLabel(sec, true))}" onclick="attendancePickSection('${esc(id)}')">
          ${esc(p.time || 'No time')}${p.branch ? ' · ' + esc(titleCase(p.branch)) : ''}${count > 0 ? ` · ${count}` : ''}
          ${otherIntake ? badge(titleCase(sec.intakeName), 'neutral') : ''}</button>`;
      }).join('') : '<p class="text-sm" style="color:var(--text-2)">No Diploma in ICT sections yet.</p>'}
    </div>`;
}
async function attendanceSetView(view) {
  if (ui.attendanceView === view) return;
  ui.attendanceView = view;
  renderAttendanceToolbar();
  renderAttendanceSheet();
}
async function attendanceGuardUnsaved() {
  if (!attDirtyCells(attModel).length) return true;
  return confirmAction('Unsaved attendance',
    'You have attendance changes that are not saved yet. Leave this view and lose them?',
    'Discard changes');
}
async function attendancePickSection(sectionId) {
  if (!sectionId) { renderAttendanceToolbar(); return; } // cleared picker: keep current sheet
  if (!(await attendanceGuardUnsaved())) { renderAttendanceToolbar(); return; }
  ui.attendanceSectionId = sectionId;
  loadAttendanceGrid();
}
async function attendanceSetMode(mode) {
  if (ui.attendanceMode === mode) return;
  if (!(await attendanceGuardUnsaved())) return;
  ui.attendanceMode = mode;
  renderAttendanceToolbar();
  loadAttendanceGrid();
}
async function attendanceShift(direction) {
  if (!(await attendanceGuardUnsaved())) return;
  const anchor = ui.attendanceDate || todayInput();
  if (ui.attendanceView === 'roster') {
    ui.attendanceDate = addDaysIso(anchor, direction);
  } else if (ui.attendanceMode === 'month') {
    const date = dateFromIso(anchor);
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + direction);
    ui.attendanceDate = isoDateOf(date);
  } else {
    ui.attendanceDate = addDaysIso(anchor, direction * 7);
  }
  renderAttendanceToolbar();
  loadAttendanceGrid();
}
async function attendanceGoToday() {
  if (!(await attendanceGuardUnsaved())) return;
  ui.attendanceDate = todayInput();
  renderAttendanceToolbar();
  loadAttendanceGrid();
}
async function attendanceJumpToDate(value) {
  if (!value) return;
  if (!(await attendanceGuardUnsaved())) { renderAttendanceToolbar(); return; }
  ui.attendanceDate = value;
  renderAttendanceToolbar();
  loadAttendanceGrid();
}

async function loadAttendance() {
  const seq = ++attendanceSeq;
  let sections;
  try {
    const data = await api(`/api/attendance/sections?date=${encodeURIComponent(todayInput())}`);
    sections = Array.isArray(data) ? data : (data?.sections || data?.items || []);
  } catch (err) {
    if (seq !== attendanceSeq || currentView() !== 'attendance') return;
    const box = document.getElementById('attendance-toolbar');
    if (box) box.innerHTML = `<p class="text-sm text-rose-700 font-semibold">Attendance sections could not be loaded: ${esc(err.message)}</p>`;
    return;
  }
  if (seq !== attendanceSeq || currentView() !== 'attendance') return;
  state.attendanceSections = sections;
  if (!sections.some(sec => String(sec.sectionId ?? sec.id) === String(ui.attendanceSectionId))) {
    // Open on the first class time that actually has students.
    const firstWithStudents = [...sections]
      .sort((a, b) => sectionTimeSortKey(a) - sectionTimeSortKey(b))
      .find(sec => num(sec.studentCount) > 0);
    ui.attendanceSectionId = (firstWithStudents || sections[0])?.sectionId ??
      (firstWithStudents || sections[0])?.id ?? '';
  }
  renderAttendanceToolbar();
  await loadAttendanceGrid(seq);
}

async function fetchAttendanceModel(sectionId, range) {
  // 1) Range grid (newer backend).
  let legacyFirst = null;
  try {
    const data = await api(`/api/attendance/grid?sectionId=${encodeURIComponent(sectionId)}` +
      `&from=${range.from}&to=${range.to}&date=${range.from}`);
    const model = parseAttendanceRange(data, range.dates);
    if (model) {
      if (!model.section || !Object.keys(model.section).length) {
        model.section = (state.attendanceSections || [])
          .find(sec => String(sec.sectionId ?? sec.id) === String(sectionId)) || {};
      }
      return model;
    }
    legacyFirst = data; // single-date shape; reuse it below
  } catch (err) {
    if (err.status && err.status !== 400 && err.status !== 404) throw err;
  }
  // 2) Legacy per-date grids.
  const gridsByDate = {};
  if (legacyFirst && String(legacyFirst.date || '').slice(0, 10) === range.from) {
    gridsByDate[range.from] = legacyFirst;
  }
  const missingDates = range.dates.filter(date => !gridsByDate[date]);
  const batchSize = 8;
  for (let i = 0; i < missingDates.length; i += batchSize) {
    const batch = missingDates.slice(i, i + batchSize);
    const results = await Promise.all(batch.map(date =>
      api(`/api/attendance/grid?sectionId=${encodeURIComponent(sectionId)}&date=${date}`)));
    batch.forEach((date, j) => { gridsByDate[date] = results[j]; });
  }
  // Week view: ask the sections endpoint how many were really marked
  // each day, so unmarked days stay blank instead of default-Present.
  const markedCountByDate = {};
  if (ui.attendanceMode === 'week') {
    const results = await Promise.all(range.dates.map(date =>
      api(`/api/attendance/sections?date=${date}`).catch(() => null)));
    range.dates.forEach((date, i) => {
      const list = Array.isArray(results[i]) ? results[i] : (results[i]?.sections || []);
      const mine = list.find(sec => String(sec.sectionId ?? sec.id) === String(sectionId));
      if (mine) markedCountByDate[date] = num(mine.markedCount);
    });
  }
  return modelFromDailyGrids(gridsByDate, range.dates, markedCountByDate);
}

async function loadAttendanceGrid(parentSeq) {
  const seq = parentSeq ?? ++attendanceSeq;
  const box = document.getElementById('attendance-grid');
  if (!box) return;
  const sections = state.attendanceSections || [];
  if (!sections.length) {
    attModel = null;
    box.innerHTML = emptyState('fa-clipboard-check', 'No Diploma in ICT sections yet',
      'Attendance is only for Diploma in ICT. Assign students a class time from Students and their section will appear here.',
      `<div class="mt-4">${btn('Go to Students', "navigate('students')", 'green', 'fa-graduation-cap')}</div>`);
    return;
  }
  if (!ui.attendanceSectionId) { box.innerHTML = ''; return; }
  box.innerHTML = '<p class="text-sm text-slate-500">Loading attendance sheet…</p>';
  const range = attendanceRange();
  let model;
  try {
    model = await fetchAttendanceModel(ui.attendanceSectionId, range);
  } catch (err) {
    if (seq !== attendanceSeq || currentView() !== 'attendance') return;
    box.innerHTML = `<p class="text-sm text-rose-700 font-semibold">Attendance sheet could not be loaded: ${esc(err.message)}</p>`;
    return;
  }
  if (seq !== attendanceSeq || currentView() !== 'attendance') return;
  attModel = model;
  state.attendanceGrid = model;
  renderAttendanceSheet();
  if (attPendingMarkAll) {
    attPendingMarkAll = false;
    markAllPresentToday();
  }
}

function attCellHtml(student, date) {
  const cell = attModel.cells.get(attKey(student.studentId, date)) || { status: '', original: '' };
  const dirty = cell.status !== cell.original;
  const isToday = date === todayInput();
  return `<td class="att-td ${isToday ? 'att-today-col' : ''}">
    <button type="button" class="att-cell ${ATT_CELL_CLASS[cell.status]} ${dirty ? 'att-dirty' : ''}"
      data-student-id="${esc(student.studentId)}" data-date="${esc(date)}"
      onclick="attCycleCell(${num(student.studentId)}, '${esc(date)}')"
      title="${esc(student.studentName)} · ${esc(fmtDate(date))}: ${cell.status || 'not marked'} — click to change"
      aria-label="${esc(student.studentName)}, ${esc(fmtDate(date))}, ${cell.status || 'not marked'}">${ATT_LETTER[cell.status] || ''}</button></td>`;
}
function attTotalsHtml(student) {
  const totals = attStudentTotals(attModel, student.studentId);
  return `<td class="att-td att-total" data-totals-for="${esc(student.studentId)}">
    <span class="font-semibold ${totals.percent === null ? 'text-slate-300' : totals.percent >= 80 ? 'text-emerald-700' : totals.percent >= 60 ? 'text-amber-700' : 'text-rose-700'}">${totals.percent === null ? '—' : totals.percent + '%'}</span>
    <span class="block text-xs text-slate-400 font-semibold">${totals.Present}P · ${totals.Absent}A · ${totals.Late}L · ${totals.Excused}E</span></td>`;
}
function renderAttendanceSheet() {
  const box = document.getElementById('attendance-grid');
  if (!box || !attModel) return;
  const range = attendanceRange();
  const section = (state.attendanceSections || [])
    .find(sec => String(sec.sectionId ?? sec.id) === String(ui.attendanceSectionId)) ||
    attModel.section || {};
  const students = attModel.students;
  const today = todayInput();
  if (ui.attendanceView === 'roster') { renderAttendanceRoster(section, students); return; }
  const header = `
    <section class="bg-white rounded-2xl border border-slate-200 p-4 md:p-5 att-sheet-card">
      <div class="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div class="min-w-0">
          <h4 class="font-semibold text-slate-900">${esc(sectionDisplayLabel(section, true) || section.sectionName || 'Class')}</h4>
          <p id="attendance-summary" class="text-sm text-slate-500 mt-1"></p>
        </div>
        <div class="flex flex-wrap gap-2 att-sheet-actions">
          ${btn('Mark all present (today)', 'markAllPresentToday()', 'slate', 'fa-check-double')}
          <button type="button" id="attendance-save" onclick="saveAttendance()"
            class="btn btn-primary">
            <i class="fa-solid fa-floppy-disk"></i><span id="attendance-save-label">Save</span></button>
        </div>
      </div>
      <p class="text-sm text-slate-600 bg-emerald-50 border border-emerald-100 rounded-xl px-3.5 py-2.5 mb-4">
        <strong>How it works:</strong> click a cell to change it —
        <strong class="text-emerald-700">P</strong> = Present,
        <strong class="text-rose-700">A</strong> = Absent,
        <strong class="text-amber-700">L</strong> = Late,
        <strong class="text-blue-700">E</strong> = Excused.
        Blank = not marked yet. When you finish, press <strong>Save</strong>.
        The % counts Present + Late out of the days marked.</p>`;
  if (!students.length) {
    box.innerHTML = header + `
      <div class="text-center py-12 px-6">
        <div class="w-14 h-14 mx-auto rounded-2xl bg-amber-50 text-amber-500 flex items-center justify-center text-2xl"><i class="fa-solid fa-clock"></i></div>
        <h3 class="mt-4 font-bold text-slate-800">No students assigned to this time yet — assign student times from Students</h3>
        <p class="text-sm text-slate-500 mt-1">Tick the students there, pick this class time, and press Assign time. They will appear on this sheet.</p>
        <div class="mt-4">${btn('Go to Students', "navigate('students')", 'green', 'fa-graduation-cap')}</div>
      </div>
    </section>`;
    updateAttendanceSummary();
    return;
  }
  box.innerHTML = header + `
      <div class="att-wrap custom-scrollbar">
        <table class="att-sheet">
          <thead><tr>
            <th class="att-student att-corner" scope="col">Student</th>
            ${attModel.dates.map(date => `<th scope="col" class="att-date ${date === today ? 'att-today-head' : ''}">
              <span class="block text-xs uppercase tracking-wide ${date === today ? 'text-amber-700' : 'text-slate-400'}">${date === today ? 'Today' : attDayName(date)}</span>
              <span class="block">${num(date.slice(8, 10))} ${dateFromIso(date).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}</span>
            </th>`).join('')}
            <th scope="col" class="att-date att-total-head">Total</th>
          </tr></thead>
          <tbody>
            ${students.map((student, index) => `<tr>
              <td class="att-student">
                <span class="text-slate-300 font-semibold mr-1.5">${index + 1}</span>
                <span class="font-bold text-slate-900">${esc(student.studentName || '—')}</span>
                <span class="block text-xs text-slate-400 font-mono ml-6">${esc(student.studentCode || '')}</span>
              </td>
              ${attModel.dates.map(date => attCellHtml(student, date)).join('')}
              ${attTotalsHtml(student)}
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <p class="text-xs text-slate-400 mt-3">${esc(range.label)} · ${students.length} students · scroll sideways to see ${ui.attendanceMode === 'month' ? 'the rest of the month' : 'all days'}; student names stay fixed on the left.</p>
    </section>`;
  updateAttendanceSummary();
  // Bring today's column into view in month mode.
  const todayHead = box.querySelector('.att-today-head');
  const wrap = box.querySelector('.att-wrap');
  if (todayHead && wrap && ui.attendanceMode === 'month') {
    wrap.scrollLeft = Math.max(0, todayHead.offsetLeft - 260);
  }
}

function rosterStatus(studentId, date) {
  return attModel.cells.get(attKey(studentId, date))?.status || 'Present';
}
function renderAttendanceRoster(section, students) {
  const box = document.getElementById('attendance-grid');
  const date = ui.attendanceDate || todayInput();
  if (!students.length) {
    box.innerHTML = emptyState('fa-clipboard-check', 'No students in this section yet',
      'Assign student times from Students and they will appear here.',
      `<div class="mt-4">${primaryBtn('Go to Students', "navigate('students')", 'fa-graduation-cap')}</div>`);
    return;
  }
  box.innerHTML = `<section class="card att-roster-card" style="padding:0;overflow:hidden">
    <div style="padding:16px 16px 8px" class="flex flex-wrap items-center gap-3 att-roster-head">
      <div class="min-w-0"><h2 class="font-semibold" style="font-size:16px;line-height:24px">${esc(sectionDisplayLabel(section, true) || 'Class')}</h2>
      <p class="text-sm" style="color:var(--text-2)">${plural(students.length, 'student')} · ${esc(friendlyDate(date))} · everyone starts Present, tap only exceptions</p></div>
      <span class="spacer" style="flex:1"></span>
      ${btn('Mark all present', 'markAllPresentRoster()', 'secondary', 'fa-check-double')}
    </div>
    <div class="att-roster-list">${students.map(student => {
      const status = rosterStatus(student.studentId, date);
      return `<div class="flex flex-wrap items-center gap-3 att-student-row" style="padding:10px 16px;border-top:1px solid #f1f5f9">
        <span class="avatar" aria-hidden="true">${esc(initials(student.studentName))}</span>
        <span class="min-w-0" style="flex:1;min-width:160px"><span class="block font-semibold truncate">${esc(titleCase(student.studentName || '—'))}</span>
        <span class="block text-xs mono" style="color:var(--text-3)">${esc(student.studentCode || '')}</span></span>
        <span class="seg att-status-seg" role="group" aria-label="Attendance for ${esc(student.studentName)}">
          ${[['Present', 'seg-p'], ['Late', 'seg-l'], ['Absent', 'seg-a'], ['Excused', 'seg-e']].map(([label, cls]) =>
            `<button type="button" class="${cls}" aria-pressed="${status === label}"
              onclick="rosterSetStatus(${num(student.studentId)}, '${label}')">${label}</button>`).join('')}
        </span></div>`;
    }).join('')}</div>
    <div class="sticky-save att-save-bar"><span id="attendance-summary" class="text-sm font-semibold"></span>
      <span style="flex:1"></span><span id="attendance-unsaved" class="text-sm" style="color:var(--warning)"></span>
      <button type="button" id="attendance-save" class="btn btn-primary" onclick="saveAttendance()">
        <i class="fa-solid fa-floppy-disk"></i><span id="attendance-save-label">Save attendance</span></button></div>
  </section>`;
  updateAttendanceSummary();
}
function rosterSetStatus(studentId, status) {
  const date = ui.attendanceDate || todayInput();
  const cell = attModel?.cells.get(attKey(studentId, date));
  if (!cell) return;
  cell.status = status;
  renderAttendanceSheet();
}
function markAllPresentRoster() {
  const date = ui.attendanceDate || todayInput();
  for (const student of attModel.students) {
    const cell = attModel.cells.get(attKey(student.studentId, date));
    if (cell) cell.status = 'Present';
  }
  renderAttendanceSheet();
}
function updateAttendanceSummary() {
  const el = document.getElementById('attendance-summary');
  const saveLabel = document.getElementById('attendance-save-label');
  const saveButton = document.getElementById('attendance-save');
  if (!attModel) return;
  const dirtyCount = attDirtyCells(attModel).length;
  if (saveLabel) saveLabel.textContent = ui.attendanceView === 'roster' ? 'Save attendance'
    : (dirtyCount ? `Save (${dirtyCount} change${dirtyCount === 1 ? '' : 's'})` : 'Save');
  const unsaved = document.getElementById('attendance-unsaved');
  if (unsaved) unsaved.textContent = dirtyCount ? `${plural(dirtyCount, 'unsaved change')}` : '';
  if (saveButton) saveButton.classList.toggle('opacity-60', dirtyCount === 0);
  if (!el) return;
  const today = ui.attendanceView === 'roster' ? (ui.attendanceDate || todayInput()) : todayInput();
  const counts = { Present: 0, Absent: 0, Late: 0, Excused: 0, blank: 0 };
  if (attModel.dates.includes(today)) {
    for (const student of attModel.students) {
      const status = attModel.cells.get(attKey(student.studentId, today))?.status || (ui.attendanceView === 'roster' ? 'Present' : '');
      if (status) counts[status]++; else counts.blank++;
    }
    el.textContent = ui.attendanceView === 'roster'
      ? `${counts.Present} present · ${counts.Absent} absent · ${counts.Late} late${counts.Excused ? ` · ${counts.Excused} excused` : ''}`
      : `${attModel.students.length} students · today: ${counts.Present} present · ` +
      `${counts.Absent} absent · ${counts.Late} late · ${counts.Excused} excused · ${counts.blank} not marked` +
      (dirtyCount ? ` · ${dirtyCount} unsaved change${dirtyCount === 1 ? '' : 's'}` : '');
  } else {
    el.textContent = `${attModel.students.length} students · ${attendanceRange().label}` +
      (dirtyCount ? ` · ${dirtyCount} unsaved change${dirtyCount === 1 ? '' : 's'}` : '');
  }
}
function refreshAttCellButton(studentId, date) {
  const button = document.querySelector(
    `.att-cell[data-student-id="${studentId}"][data-date="${date}"]`);
  const cell = attModel?.cells.get(attKey(studentId, date));
  if (!button || !cell) return;
  button.textContent = ATT_LETTER[cell.status] || '';
  button.className = `att-cell ${ATT_CELL_CLASS[cell.status]} ${cell.status !== cell.original ? 'att-dirty' : ''}`;
}
function refreshAttRowTotals(studentId) {
  const cell = document.querySelector(`[data-totals-for="${studentId}"]`);
  const student = attModel?.students.find(st => String(st.studentId) === String(studentId));
  if (cell && student) cell.outerHTML = attTotalsHtml(student);
}
function attCycleCell(studentId, date) {
  const cell = attModel?.cells.get(attKey(studentId, date));
  if (!cell) return;
  // Blank -> P -> A -> L -> E -> back to P. A cell that was blank when
  // loaded can cycle back to blank (undo before saving); a saved mark
  // cannot be deleted through the mark API, so it cycles P..E only.
  const cycle = cell.original ? ATT_STATUSES : ['', ...ATT_STATUSES];
  const next = cycle[(cycle.indexOf(cell.status) + 1) % cycle.length];
  cell.status = next;
  refreshAttCellButton(studentId, date);
  refreshAttRowTotals(studentId);
  updateAttendanceSummary();
}
async function markAllPresentToday() {
  if (!attModel) return;
  const today = todayInput();
  if (!attModel.dates.includes(today)) {
    if (!(await attendanceGuardUnsaved())) return;
    attPendingMarkAll = true;
    ui.attendanceDate = today;
    renderAttendanceToolbar();
    loadAttendanceGrid();
    return;
  }
  for (const student of attModel.students) {
    const cell = attModel.cells.get(attKey(student.studentId, today));
    if (cell && cell.status !== 'Present') {
      cell.status = 'Present';
      refreshAttCellButton(student.studentId, today);
      refreshAttRowTotals(student.studentId);
    }
  }
  updateAttendanceSummary();
  showToast('Everyone marked Present for today. Press Save to keep it.', 'info');
}
async function saveAttendance() {
  if (!attModel || !ui.attendanceSectionId) { showToast('Nothing to save.', 'error'); return; }
  if (ui.attendanceView === 'roster') {
    const date = ui.attendanceDate || todayInput();
    for (const student of attModel.students) {
      const cell = attModel.cells.get(attKey(student.studentId, date));
      if (cell && !cell.status) cell.status = 'Present';
    }
  }
  const dirty = attDirtyCells(attModel).filter(cell => cell.status);
  if (!dirty.length) { showToast('Attendance already saved for this class.', 'info'); return; }
  const byDate = new Map();
  for (const cell of dirty) {
    if (!byDate.has(cell.date)) byDate.set(cell.date, []);
    byDate.get(cell.date).push({
      studentId: cell.studentId,
      enrollmentId: cell.enrollmentId ? num(cell.enrollmentId) : null,
      status: cell.status
    });
  }
  const saveButton = document.getElementById('attendance-save');
  if (saveButton) saveButton.disabled = true;
  let savedCount = 0;
  const failures = [];
  for (const [date, marks] of [...byDate.entries()].sort()) {
    try {
      await apiJson('/api/attendance/mark', 'POST', {
        classSectionId: num(ui.attendanceSectionId), date, marks
      });
      savedCount += marks.length;
      for (const mark of marks) {
        const cell = attModel.cells.get(attKey(mark.studentId, date));
        if (cell) cell.original = cell.status;
        refreshAttCellButton(mark.studentId, date);
      }
    } catch (err) {
      failures.push(`${fmtDate(date)}: ${err.message}`);
    }
  }
  if (saveButton) saveButton.disabled = false;
  updateAttendanceSummary();
  if (failures.length) {
    showToast(`Saved ${savedCount} mark(s), but some failed — ${failures.join('; ')}`, 'error');
    return;
  }
  showToast(`Attendance saved (${savedCount} mark${savedCount === 1 ? '' : 's'}).`, 'success');
  // Refresh section counts (students/marked today) without losing place.
  try {
    const data = await api(`/api/attendance/sections?date=${encodeURIComponent(todayInput())}`);
    state.attendanceSections = Array.isArray(data) ? data : (data?.sections || state.attendanceSections);
    renderAttendanceToolbar();
  } catch { /* counts refresh is best-effort; the marks are saved */ }
}

// ------------------------------------------------------------------- courses
function renderCourses() {
  const term = ui.courseSearch.toLowerCase();
  const courses = state.courses.filter(c => !term ||
    [c.name, c.code, c.categoryName].join(' ').toLowerCase().includes(term));
  const courseCard = c => `<section class="card ${c.isActive ? '' : 'opacity-60'}" style="display:flex;flex-direction:column">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0"><h3 class="font-semibold" style="font-size:16px;line-height:24px">${esc(titleCase(c.name))}</h3>
        <p class="text-xs mono" style="color:var(--text-3)">${esc(c.code)}</p></div>
        ${statusBadge(c.isActive ? 'Active' : 'Inactive')}
      </div>
      <p class="text-sm mt-2" style="color:var(--text-2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(c.description || '')}</p>
      <p class="text-sm mt-3 flex flex-wrap gap-4" style="color:var(--text-2)">
        <span><i class="fa-solid fa-dollar-sign"></i> ${esc(courseFeeLabel(c))}</span>
        <span><i class="fa-solid fa-calendar"></i> ${esc(c.defaultScheduleType || '')}</span>
        <span><i class="fa-solid fa-file-check"></i> ${c.hasExams ? 'Exams' : 'No exams'}</span>
        ${c.branchName ? `<span><i class="fa-solid fa-building"></i> ${esc(titleCase(c.branchName))}</span>` : ''}
      </p>
      ${(c.modules || []).length ? `<ol class="text-sm mt-3" style="color:var(--text-2);list-style:none;padding:0">
        ${c.modules.map(m => `<li class="flex justify-between gap-2" style="padding:4px 0;border-top:1px solid #f1f5f9">
          <span>${num(m.sequenceOrder)}. ${esc(m.name)}</span>${m.examRequired ? badge('Exam', 'info') : ''}</li>`).join('')}</ol>` : ''}
      <div class="flex items-center gap-2 mt-4" style="margin-top:auto;padding-top:16px">
        <span class="text-sm" style="color:var(--text-2)">${plural(num(c.totalEnrollments), 'student')}</span>
        <span style="flex:1"></span>
        ${rowActions(isManager() ? [{label:'Edit',icon:'fa-pen',onclick:`openCourseForm(${c.id})`},{label:'Delete course',icon:'fa-trash',danger:true,onclick:`deleteCourse(${c.id})`}] : [], { disabled: { view: 'No course view page', edit: 'Edit — Manager only', delete: 'Delete — Manager only' } })}
      </div>
    </section>`;
  return `<div class="toolbar">
      ${searchBox(ui.courseSearch, "ui.courseSearch=this.value;renderCurrentViewKeepFocus(this)", 'Search courses…')}
      <span class="text-sm" style="color:var(--text-2)">${plural(state.courses.length, 'course')} in ${plural(state.categories.length, 'category', 'categories')}</span>
      <span class="spacer"></span>
      ${isManager() ? btn('Add category', 'openCategoryForm()', 'secondary', 'fa-layer-group') : ''}
      ${isManager() ? primaryBtn('Add course', 'openCourseForm()', 'fa-plus') : ''}
    </div>
    ${state.categories.map(cat => {
      const inCat = courses.filter(c => c.categoryId === cat.id || c.categoryName === cat.name);
      if (term && !inCat.length) return '';
      return `<section style="margin-bottom:24px">
        <div class="flex flex-wrap items-center gap-3" style="margin-bottom:12px">
          <h2 class="font-semibold" style="font-size:16px;line-height:24px">${esc(titleCase(cat.name))}</h2>
          <span class="text-xs mono" style="color:var(--text-3)">${esc(cat.code)}</span>
          <span class="text-sm" style="color:var(--text-2)">${esc(cat.defaultDays || '')}${cat.hasExams ? ' · Exams' : ' · No exams'}</span>
          <span style="flex:1"></span>
          ${rowActions(isManager() ? [
            { label: 'Edit category', icon: 'fa-pen', onclick: `openCategoryForm(${cat.id})` },
            { label: 'Delete category', icon: 'fa-trash', danger: true, onclick: `deleteCategory(${cat.id})` }] : [], { disabled: { view: 'No view page', edit: 'Edit — Manager only', delete: 'Delete — Manager only' } })}
        </div>
        ${inCat.length ? `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">${inCat.map(courseCard).join('')}</div>`
          : '<p class="text-sm" style="color:var(--text-2)">No courses in this category yet.</p>'}
      </section>`;
    }).join('')}
    ${courses.length ? '' : emptyState('fa-book-open', 'No courses found', 'Add a course or clear the search.',
      isManager() ? `<div class="mt-4">${primaryBtn('Add course', 'openCourseForm()', 'fa-plus')}</div>` : '')}`;
}

function openCategoryForm(categoryId = null) {
  const cat = categoryId ? state.categories.find(c => c.id === categoryId) : null;
  openModal(modalShell(cat ? 'Edit Category' : 'Add Category', `
    <form id="category-form" class="fk-form-grid">
      ${field('Name *', textInput('name', cat?.name || '', 'required maxlength="100" placeholder="Category name"'))}
      ${field('Code *', textInput('code', cat?.code || '', 'required maxlength="30" placeholder="Category code"'))}
      ${field('Default days', textInput('defaultDays', cat?.defaultDays || 'Saturday to Wednesday', 'maxlength="100"'))}
      ${field('Exams', switchInput('hasExams', cat?.hasExams ?? true,
        { label: 'Has exams', description: 'Courses in this category have exams' }))}
      <div class="fk-span-2">${field('Description', textareaInput('description', cat?.description || '', 'maxlength="500"'))}</div>
      ${formButtons(cat ? 'Save Changes' : 'Add Category')}
    </form>`));
  document.getElementById('category-form').addEventListener('submit', event => submitForm(event, async fd => {
    const body = {
      name: fd.get('name').trim(), code: fd.get('code').trim(),
      defaultDays: fd.get('defaultDays').trim(), hasExams: fd.get('hasExams') === 'true',
      description: fd.get('description').trim()
    };
    if (cat) await apiJson(`/api/courses/categories/${cat.id}`, 'PUT', body);
    else await apiJson('/api/courses/categories', 'POST', body);
    closeModal(); showToast('Category saved.', 'success');
    await reload(['categories', 'courses']); renderCurrentView();
  }));
}
async function deleteCategory(categoryId) {
  if (!await confirmAction('Delete Category', 'Delete this category? It must have no courses.', 'Delete')) return;
  try {
    await apiJson(`/api/courses/categories/${categoryId}`, 'DELETE');
    showToast('Category deleted.', 'success');
    await reload(['categories', 'courses']); renderCurrentView();
  } catch (err) { showToast(err.message, 'error'); }
}

function refreshCourseCategory(form) {
  if (!form) return;
  const category = state.categories.find(cat => cat.id === num(form.querySelector('[name="categoryId"]')?.value));
  const wrap = form.querySelector('[data-exams-switch]');
  if (!wrap) return;
  const button = wrap.querySelector('.fk-switch');
  const hidden = wrap.querySelector('input[type="hidden"]');
  const reason = wrap.querySelector('.fk-switch-reason');
  const noExams = !!category && category.hasExams === false;
  button.disabled = noExams;
  if (noExams) {
    hidden.value = 'false';
    button.setAttribute('aria-checked', 'false');
    reason.textContent = `The ${category.name} category has no exams, so exams are off for this course.`;
    reason.style.display = '';
  } else {
    reason.textContent = '';
    reason.style.display = 'none';
  }
}
function openCourseForm(courseId = null) {
  const c = courseId ? state.courses.find(x => x.id === courseId) : null;
  openModal(modalShell(c ? 'Edit Course' : 'Add Course', `
    <form id="course-form" class="fk-form-grid">
      ${field('Course name *', textInput('name', c?.name || '', 'required maxlength="120" placeholder="Course name"'))}
      ${field('Code', textInput('code', c?.code || '', 'maxlength="30"'), 'Auto-generated if blank')}
      ${field('Category *', comboInput('categoryId',
        state.categories.map(cat => ({ value: cat.id, label: cat.name, sub: cat.code || '' })),
        c?.categoryId || '', { placeholder: 'Select category', required: true,
          onchange: 'refreshCourseCategory(this.form)' }))}
      ${field('Duration *', numberInput('durationMonths', c?.durationMonths ?? 2,
        'required min="1" max="60" step="1"', { suffix: 'months', stepper: true }))}
      ${field('First stage fee *', numberInput('defaultFee', c?.defaultFee ?? 15,
        'required min="0" step="0.01"', { prefix: '$' }))}
      <div class="fk-span-2">${field('Schedule type', optionTiles('defaultScheduleType', [
        { value: 'Normal', label: 'Normal', description: 'Sat–Wed', icon: 'fa-calendar-days' },
        { value: 'Weekend', label: 'Weekend', description: 'Thu–Fri', icon: 'fa-calendar-week' },
        { value: 'Both', label: 'Both', description: 'Normal and weekend days', icon: 'fa-calendar' }
      ], c?.defaultScheduleType || 'Normal', '', { ariaLabel: 'Schedule type' }))}</div>
      <div data-exams-switch>${field('Exams', switchInput('hasExams', c?.hasExams ?? true,
        { label: 'Has exams', description: 'Students sit exams for this course' }))}</div>
      ${field('Certificate', switchInput('certificateRequired', c?.certificateRequired ?? true,
        { label: 'Certificate required', description: 'A certificate is issued on completion' }))}
      ${field('Status', switchInput('isActive', c?.isActive ?? true,
        { label: 'Active', description: 'Course is open for enrollment' }))}
      ${field('Branch', selectInput('branchId', branchOptions('Shared / all branches'), c?.branchId ?? ''))}
      <div class="fk-span-2">${field('Description', textareaInput('description', c?.description || '', 'maxlength="2000"'))}</div>
      ${formButtons(c ? 'Save Changes' : 'Add Course')}
    </form>`), 'lg');
  refreshCourseCategory(document.getElementById('course-form'));
  modalSnapshot = modalControlValues();
  document.getElementById('course-form').addEventListener('submit', event => submitForm(event, async fd => {
    const body = {
      name: fd.get('name').trim(), code: fd.get('code').trim(), categoryId: num(fd.get('categoryId')),
      durationMonths: num(fd.get('durationMonths')), defaultFee: num(fd.get('defaultFee')),
      defaultScheduleType: fd.get('defaultScheduleType'), hasExams: fd.get('hasExams') === 'true',
      certificateRequired: fd.get('certificateRequired') === 'true',
      isActive: fd.get('isActive') === 'true', description: fd.get('description').trim(),
      branchId: fd.get('branchId') ? num(fd.get('branchId')) : null
    };
    if (c) await apiJson(`/api/courses/${c.id}`, 'PUT', body);
    else await apiJson('/api/courses', 'POST', body);
    closeModal(); showToast('Course saved.', 'success');
    await reload(['courses', 'categories']); renderCurrentView();
  }));
}
async function deleteCourse(courseId) {
  if (!await confirmAction('Delete Course',
    'Delete this course and its modules? This only works if it has no enrollments, sections, exams or certificates. Otherwise set it Inactive.', 'Delete')) return;
  try {
    await apiJson(`/api/courses/${courseId}`, 'DELETE');
    showToast('Course deleted.', 'success');
    await reload(['courses', 'categories']); renderCurrentView();
  } catch (err) { showToast(err.message, 'error'); }
}


// ------------------------------------------------------------------- intakes
function renderIntakes() {
  const years = [...new Set(state.intakes.map(i => num(i.year) || new Date(i.startDate).getFullYear()))].sort((a, b) => b - a);
  const year = ui.intakeYear || String(new Date().getFullYear());
  const rows = state.intakes
    .filter(i => String(num(i.year) || new Date(i.startDate).getFullYear()) === year)
    .sort((a, b) => new Date(a.startDate) - new Date(b.startDate));
  return `<div class="toolbar">
      <span class="text-sm" style="color:var(--text-2)">${plural(state.intakes.length, 'intake batch', 'intake batches')}</span>
      <span class="spacer"></span>
      ${isManager() ? primaryBtn('New intake', 'openIntakeForm()', 'fa-calendar-plus') : ''}
    </div>
    <div class="tabs" role="tablist" aria-label="Intake year">
      ${years.map(y => `<button type="button" role="tab" aria-selected="${String(y) === year}" class="tab"
        onclick="ui.intakeYear='${y}';renderCurrentView()">${y}</button>`).join('')}
    </div>
    ${rows.length ? `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      ${rows.map(i => {
        const collected = num(i.totalFeesCollected), dueNow = num(i.dueNowAmount);
        return `<section class="card" style="display:flex;flex-direction:column">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0"><h3 class="font-semibold" style="font-size:16px;line-height:24px">${esc(titleCase(i.name))}</h3>
          <p class="text-xs mono" style="color:var(--text-3)">${esc(i.code)}</p>
          ${i.branchName ? `<p class="mt-1">${badge(titleCase(i.branchName), 'info')}</p>` : ''}</div>
          ${statusBadge(i.registrationOpen ? 'Open' : 'Closed')}
        </div>
        <dl class="text-sm mt-3" style="color:var(--text-2)">
          <div class="flex justify-between gap-3"><dt>Registration window</dt><dd class="font-semibold" style="color:var(--text)">${fmtDate(i.startDate)} – ${fmtDate(i.endDate)}</dd></div>
          <div class="flex justify-between gap-3 mt-1"><dt>Classes start</dt><dd class="font-semibold" style="color:var(--text)">${fmtDate(i.startDate)}</dd></div>
        </dl>
        <p class="text-sm mt-3" style="color:var(--text-2)">
          ${plural(num(i.totalStudentsEnrolled), 'student')} · ${num(i.activeStudents)} active · ${plural(num(i.totalSectionsCount), 'section')}</p>
        <p class="text-sm mt-3">Collected <strong style="color:var(--success)">${money(collected)}</strong>
          · due now <strong>${money(dueNow)}</strong></p>
        ${i.branchScopedStats ? `<p class="text-xs mt-2" style="color:var(--text-3)">Your branch only — other branches are not counted here.</p>` : ''}
        <div class="flex items-center gap-2" style="margin-top:auto;padding-top:16px">
          ${rowActions([{label:'Enroll student',icon:'fa-user-plus',onclick:`openStudentForm(null, {intakeId:${i.id}})`},
            isManager() ? {label:'Edit',icon:'fa-pen',onclick:`openIntakeForm(${i.id})`} : null,
            isManager() ? {label:'Delete intake',icon:'fa-trash',danger:true,onclick:`deleteIntake(${i.id})`} : null])}
        </div>
      </section>`; }).join('')}</div>`
    : emptyState('fa-calendar-range', `No intakes in ${year}`, 'Create an intake batch for this year.',
        isManager() ? `<div class="mt-4">${primaryBtn('New intake', 'openIntakeForm()', 'fa-calendar-plus')}</div>` : '')}`;
}

function openIntakeForm(intakeId = null) {
  const i = intakeId ? state.intakes.find(x => x.id === intakeId) : null;
  const now = new Date();
  const defaultStart = i?.startDate || new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const defaultEnd = i?.endDate || new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString();
  openModal(modalShell(i ? 'Edit Intake' : 'New Intake', `
    <form id="intake-form" class="fk-form-grid">
      ${field('Name *', textInput('name', i?.name || '', 'required maxlength="100" placeholder="January 2027 Batch"'),
        'A month name like February 2027 sets the dates to that month.')}
      ${field('Code', textInput('code', i?.code || '', 'maxlength="40" placeholder="BATCH-2027-01"'), 'Auto-generated if blank')}
      ${field('Start date *', dateInput('startDate', defaultStart, 'required', { ariaLabel: 'Start date' }))}
      ${field('End date *', dateInput('endDate', defaultEnd, 'required', { ariaLabel: 'End date' }))}
      ${field('Registration', switchInput('registrationOpen', i?.registrationOpen ?? true,
        { label: 'Registration open', description: 'Students can enroll in this intake' }))}
      ${field('Branch', selectInput('branchId', branchOptions('Shared / all branches'), i?.branchId ?? ''))}
      <div class="fk-span-2">${field('Notes', textareaInput('notes', i?.notes || '', 'maxlength="2000"'))}</div>
      ${formButtons(i ? 'Save Changes' : 'Create Intake')}
    </form>`));
  document.getElementById('intake-form').addEventListener('submit', event => submitForm(event, async fd => {
    const body = {
      name: fd.get('name').trim(), code: fd.get('code').trim(),
      startDate: fd.get('startDate'), endDate: fd.get('endDate'),
      registrationOpen: fd.get('registrationOpen') === 'true', notes: fd.get('notes').trim(),
      branchId: fd.get('branchId') ? num(fd.get('branchId')) : null
    };
    if (i) await apiJson(`/api/intakes/${i.id}`, 'PUT', body);
    else await apiJson('/api/intakes', 'POST', body);
    closeModal(); showToast('Intake saved.', 'success');
    await reload(['intakes', 'dashboard']); renderCurrentView();
  }));
}
async function deleteIntake(intakeId) {
  const i = state.intakes.find(x => x.id === intakeId);
  if (!await confirmAction('Delete Intake',
    `Delete ${i?.name || 'this intake'}? This only works if nothing references it.`, 'Delete')) return;
  try {
    await apiJson(`/api/intakes/${intakeId}`, 'DELETE');
    showToast('Intake deleted.', 'success');
    await reload(['intakes', 'dashboard']); renderCurrentView();
  } catch (err) { showToast(err.message, 'error'); }
}

// ------------------------------------------------------------------ payments
let monthlySeq = 0;
async function loadMonthlyLedgers() {
  const seq = ++monthlySeq;
  const params = new URLSearchParams();
  if (ui.monthlySearch) params.set('search', ui.monthlySearch);
  const monthlyFilter = parseCourseComponentFilter(ui.monthlyCourse);
  if (monthlyFilter.courseId) params.set('courseId', monthlyFilter.courseId);
  if (monthlyFilter.moduleId) params.set('moduleId', monthlyFilter.moduleId);
  if (ui.monthlyIntake) params.set('intakeId', ui.monthlyIntake);
  if (ui.monthlyMonth) params.set('month', ui.monthlyMonth);
  if (ui.monthlyMissingOnly) params.set('missingOnly', 'true');
  // Cash collected in the selected fee month comes from the paged
  // payments summary (filteredCollected), not from loaded rows.
  const cashParams = new URLSearchParams();
  if (ui.monthlyMonth) cashParams.set('month', ui.monthlyMonth);
  if (monthlyFilter.courseId) cashParams.set('courseId', monthlyFilter.courseId);
  if (monthlyFilter.moduleId) cashParams.set('moduleId', monthlyFilter.moduleId);
  if (ui.monthlyIntake) cashParams.set('intakeId', ui.monthlyIntake);
  cashParams.set('page', '1');
  cashParams.set('limit', '1');
  try {
    const [data, cash] = await Promise.all([
      api('/api/payments/monthly' + (params.toString() ? '?' + params.toString() : '')),
      ui.monthlyMonth
        ? api('/api/payments?' + cashParams.toString()).catch(() => null)
        : Promise.resolve(null)
    ]);
    if (seq !== monthlySeq || currentView() !== 'payments') return;
    state.monthlyLedgers = Array.isArray(data) ? data : (data?.ledgers || data?.items || []);
    state.monthlyCashMonth = cash
      ? { month: ui.monthlyMonth, amount: num(cash.summary?.filteredCollected) }
      : null;
  } catch (err) {
    if (seq !== monthlySeq || currentView() !== 'payments') return;
    state.monthlyLedgers = [];
    const box = document.getElementById('monthly-results');
    if (box) box.innerHTML = `<p class="text-sm text-rose-700 font-semibold">Monthly tracking could not be loaded: ${esc(err.message)}</p>`;
    return;
  }
  renderMonthlyResults();
}
function filteredMonthlyLedgers() {
  const term = ui.monthlySearch.toLowerCase();
  return (state.monthlyLedgers || []).filter(l =>
    (!term || [l.studentName, l.studentCode, l.studentPhone].join(' ').toLowerCase().includes(term)) &&
    matchesCourseComponentFilter(ui.monthlyCourse, l.courseId,
      l.moduleId ?? (state.enrollments || []).find(e => num(e.id) === num(l.enrollmentId))?.moduleId) &&
    (!ui.monthlyIntake || num(l.intakeId) === num(ui.monthlyIntake)) &&
    (!ui.monthlyMissingOnly || (ui.monthlyMonth
      ? (l.missingMonths || []).some(m => String(m.month || '').slice(0, 7) === ui.monthlyMonth)
      : (l.missingMonths || []).length > 0)) &&
    (!ui.monthlyMonth || (l.months || []).some(m => String(m.month || '').startsWith(ui.monthlyMonth)) ||
      (l.missingMonths || []).some(m => String(m.month || '').startsWith(ui.monthlyMonth))));
}
function renderMonthlyResults() {
  const box = document.getElementById('monthly-results');
  if (!box) return;
  const rows = filteredMonthlyLedgers();
  const monthLabel = ui.monthlyMonth ? formatFeeMonth(ui.monthlyMonth) : '';
  const monthEntry = l => (l.months || []).find(m => String(m.month || '').slice(0, 7) === ui.monthlyMonth);
  const summaryBox = document.getElementById('monthly-summary');
  if (summaryBox && ui.monthlyMonth) {
    const paidCount = rows.filter(l => monthEntry(l)?.status === 'Paid').length;
    const missingRows = rows.filter(l => ['Missing', 'Partial'].includes(monthEntry(l)?.status));
    const dueMonth = missingRows.reduce((sum, l) => sum + num(monthEntry(l)?.balance), 0);
    const paidMonth = rows.reduce((sum, l) => sum + num(monthEntry(l)?.paid), 0);
    const cashMonth = state.monthlyCashMonth?.month === ui.monthlyMonth
      ? num(state.monthlyCashMonth.amount) : 0;
    summaryBox.innerHTML = [
      [`Collected in ${monthLabel}`, money(cashMonth)],
      [`Paid for ${monthLabel}`, `${paidCount} students · ${money(paidMonth)}`],
      [`Missing ${monthLabel}`, `${missingRows.length} students`],
      [`Due for ${monthLabel}`, money(dueMonth)]
    ].map(([label, value]) => `<span><span class="block text-xs font-semibold uppercase" style="color:var(--text-3)">${esc(label)}</span>
      <span class="block font-semibold" style="font-size:16px">${esc(value)}</span></span>`).join('');
  }
  box.innerHTML = rows.length ? tableWrap(
    ['Student', 'Course / Batch', 'Branch', monthLabel || 'Month', 'Current Stage', 'Current Stage Due', 'Stages Paid', 'Paid so far', 'Payment Status', 'Missing Stages', ''],
    rows.map(l => {
      const diploma = isDiplomaCourse(l.courseName);
      const info = stageInfo(l, l.courseId, l.totalPaid);
      const stageLabel = info?.label || l.currentStageLabel || '—';
      const stageDue = info && info.due !== null ? info.due : l.currentStageDue;
      return `<tr class="hover:bg-slate-50">
      <td class="px-4 py-3"><span class="font-bold text-slate-900">${esc(l.studentName || '—')}</span>
        <span class="block text-xs text-slate-400 font-mono">${esc(l.studentCode || '')}${l.studentPhone ? ' · ' + esc(l.studentPhone) : ''}</span></td>
      <td class="px-4 py-3">${esc(l.courseName || '—')}<span class="block text-xs text-slate-400">${esc([l.moduleName, l.intakeName, l.primarySectionLabel || l.classTimeLabel].filter(Boolean).join(' · '))}</span></td>
      <td class="px-4 py-3">${esc(l.branchName || '—')}</td>
      <td class="px-4 py-3">${(() => { const m = monthEntry(l);
        if (!m) return '<span style="color:var(--text-3)">—</span>';
        const tone = m.status === 'Paid' ? 'success' : m.status === 'Upcoming' ? 'neutral' : 'danger';
        return badge(m.status, tone) +
          `<span class="block text-xs mt-1" style="color:var(--text-2)">${esc(m.label || '')}` +
          `${num(m.paid) > 0 ? ' · paid ' + money(m.paid) : ''}` +
          `${num(m.balance) > 0 ? ' · due ' + money(m.balance) : ''}</span>`; })()}</td>
      <td class="px-4 py-3 font-semibold">${esc(stageLabel)}${/certificate/i.test(stageLabel) ? ' ' + badge('Certificate', 'amber') : ''}</td>
      <td class="px-4 py-3 font-semibold ${num(stageDue) > 0 ? 'text-rose-600' : 'text-emerald-700'}">${money(stageDue)}</td>
      <td class="px-4 py-3">${info?.totalStages ? `${num(info.paidStages)} / ${num(info.totalStages)}` : '—'}</td>
      <td class="px-4 py-3 whitespace-nowrap"><span class="text-emerald-700 font-bold">${money(l.totalPaid)}</span></td>
      <td class="px-4 py-3">${statusBadge(l.paymentStatus || '—')}</td>
      <td class="px-4 py-3">${missingChips(l.missingMonths)}</td>
      <td class="px-4 py-3 text-right">${!l.allStagesPaid && l.enrollmentId ? rowActions([{label:'Pay',icon:'fa-dollar-sign',onclick:`openPaymentForm({enrollmentId:${num(l.enrollmentId)}})`}]) : ''}</td>
    </tr>`;
    }).join(''))
    : emptyState('fa-wallet', 'No payment records match', 'Clear a filter or choose another month.');
  enhanceTables(box);
}
function renderPayments() {
  if (!ui.monthlyMonth) ui.monthlyMonth = todayInput().slice(0, 7);
  // Ledger rows are the current server page, already filtered
  // server-side; summary numbers are server aggregates over all
  // branch-scoped payments (due now still from enrollments).
  const rows = state.paymentPage.data || [];
  const pageSummary = state.paymentPage.summary || {};
  const collectedMonth = num(pageSummary.collectedThisMonth);
  const dueNowTotal = (state.enrollments || [])
    .filter(e => ['Active', 'Suspended'].includes(e.status))
    .reduce((sum, e) => sum + Math.max(0, num(e.dueNowAmount)), 0);
  const voided = num(pageSummary.voidedCount);
  const summary = [['Collected this month', money(collectedMonth)], ['Due now', money(dueNowTotal)],
    ['Payments', num(pageSummary.totalPayments)], ['Voided', voided]];
  const tabs = `<div class="tabs-row"><span class="tabs" role="tablist" aria-label="Payments views">
    ${[['ledger', 'Ledger'], ['monthly', 'Monthly tracking']].map(([tab, label]) =>
      `<button type="button" role="tab" aria-selected="${ui.paymentTab === tab}" class="tab"
        onclick="ui.paymentTab='${tab}';renderCurrentView()">${label}</button>`).join('')}</span>
    <span style="flex:1"></span>${primaryBtn('Record payment', 'openPaymentForm()', 'fa-dollar-sign')}</div>`;
  const summaryStrip = `<div id="monthly-summary" class="card flex flex-wrap gap-6 summary-strip" style="margin-bottom:16px;padding:12px 16px">
    ${summary.map(([label, value]) => `<span><span class="block text-xs font-semibold uppercase" style="color:var(--text-3)">${label}</span>
      <span class="block font-semibold" style="font-size:16px">${esc(value)}</span></span>`).join('')}</div>`;
  if (ui.paymentTab === 'monthly') {
    return tabs + summaryStrip + `
    <div class="toolbar">
      ${searchBox(ui.monthlySearch, "ui.monthlySearch=this.value;loadMonthlyLedgers()", 'Search ID, name or phone…')}
      <div style="min-width:230px">${comboInput('monthlyCourse',
        courseComponentFilterOptions('All courses & components'), ui.monthlyCourse,
        { placeholder: 'Course / component', forceCombo: true,
          onchange: 'ui.monthlyCourse=this.value;loadMonthlyLedgers()' })}</div>
      <div style="min-width:200px">${comboInput('monthlyIntake',
        [{ value: '', label: 'All batches' }, ...batchComboOptions(state.intakes)], ui.monthlyIntake,
        { placeholder: 'Select batch', onchange: 'setIntakeScope(this.value)' })}</div>
      <div style="min-width:170px">${comboInput('monthlyMonthFilter',
        monthFilterOptions('All months'), ui.monthlyMonth,
        { placeholder: 'Month', onchange: 'ui.monthlyMonth=this.value;renderCurrentView()' })}</div>
      ${switchInput('monthlyMissingOnly', ui.monthlyMissingOnly,
        { label: 'Missing only', onchange: 'ui.monthlyMissingOnly=this.value===\'true\';loadMonthlyLedgers()' })}
    </div>
    <div id="monthly-results">${skeletonRows(4)}</div>`;
  }
  return tabs + summaryStrip + `
    <div class="toolbar">
      ${searchBox(ui.paymentSearch, "onPaymentSearch(this)", 'Search receipt or student…')}
      <div style="min-width:230px">${comboInput('paymentCourse',
        courseComponentFilterOptions('All courses & components'), ui.paymentCourse,
        { placeholder: 'Course / component', forceCombo: true,
          onchange: 'ui.paymentCourse=this.value;refreshPayments()' })}</div>
      <div style="min-width:170px">${comboInput('paymentMonthFilter',
        monthFilterOptions('All months'), ui.paymentMonth,
        { placeholder: 'Month', onchange: 'ui.paymentMonth=this.value;refreshPayments()' })}</div>
      <div style="min-width:180px">${comboInput('paymentIntake',
        [{ value: '', label: 'All batches' }, ...batchComboOptions(state.intakes)], ui.paymentIntake,
        { placeholder: 'Select batch', onchange: 'setIntakeScope(this.value)' })}</div>
      <span class="fk-toolbar-control">${field('From', dateInput('paymentFrom', ui.paymentFrom, '',
        { ariaLabel: 'From date', onchange: 'ui.paymentFrom=this.value;refreshPayments()' }))}</span>
      <span class="fk-toolbar-control">${field('To', dateInput('paymentTo', ui.paymentTo, '',
        { ariaLabel: 'To date', onchange: 'ui.paymentTo=this.value;refreshPayments()' }))}</span>
      ${filterControl('paymentMethodFilter', 'Method', ui.paymentMethod,
        [['', 'Method'], ...PAYMENT_METHODS.map(m => [m, m])],
        'ui.paymentMethod=this.value;refreshPayments()')}
      <span class="text-sm" style="color:var(--text-2)">${plural(state.paymentPage.total, 'payment')}${state.paymentPage.loading || !state.paymentPage.loaded ? ' · Loading…' : ''}</span>
    </div>
    ${filterChips([
      { label: 'Course', value: courseComponentFilterLabel(ui.paymentCourse),
        clear: "ui.paymentCourse='';refreshPayments()" },
      { label: 'Month', value: ui.paymentMonth ? formatFeeMonth(ui.paymentMonth) : '',
        clear: "ui.paymentMonth='';refreshPayments()" },
      { label: 'Method', value: ui.paymentMethod, clear: "ui.paymentMethod='';refreshPayments()" },
      { label: 'From', value: ui.paymentFrom ? fmtDate(ui.paymentFrom) : '', clear: "ui.paymentFrom='';refreshPayments()" },
      { label: 'To', value: ui.paymentTo ? fmtDate(ui.paymentTo) : '', clear: "ui.paymentTo='';refreshPayments()" }
    ])}
    ${!state.paymentPage.loaded && !rows.length ? skeletonRows(5)
    : state.paymentPage.error && !rows.length
      ? errorState(state.paymentPage.error, "state.paymentPage.loaded=false;renderCurrentView()")
    : rows.length ? tableWrap(['Receipt', 'Student', 'Course / Intake', 'Fee month', 'Branch', 'Date', 'Method', 'Amount', 'Actions'],
      rows.map(p => `<tr class="${p.isVoided ? 'opacity-60' : ''}">
        <td class="mono nowrap font-semibold">${esc(p.receiptNumber)}${p.isVoided ? ' ' + statusBadge('Voided') : ''}</td>
        <td class="nowrap"><span class="font-semibold">${esc(titleCase(p.studentName))}</span>
          <span class="block text-xs mono" style="color:var(--text-3)">${esc(p.studentCode)}${p.studentPhone ? ' · ' + esc(p.studentPhone) : ''}</span></td>
        <td>${esc(titleCase(p.courseName))}${p.moduleName ? ` · ${esc(p.moduleName)}` : ''}
          <span class="block text-xs" style="color:var(--text-3)">${esc(titleCase(p.intakeName))}</span></td>
        <td class="nowrap">${esc(formatFeeMonth(p.feeMonth))}</td>
        <td class="nowrap">${esc(titleCase(p.branchName || '—'))}</td>
        <td class="nowrap">${fmtDate(p.paymentDate)}<span class="block text-xs" style="color:var(--text-3)">by ${esc(p.recordedBy || '')}</span></td>
        <td class="nowrap">${esc(p.paymentMethod)}</td>
        <td class="num font-semibold ${p.isVoided ? 'line-through' : ''}" ${p.isVoided ? '' : 'style="color:var(--success)"'}>${money(p.amount)}</td>
        <td class="num nowrap">${rowActions([{label:'Receipt',icon:'fa-eye',onclick:`showReceiptModal('${esc(p.receiptNumber)}')`},
            isManager() && !p.isVoided ? {label:'Void payment',icon:'fa-ban',danger:true,onclick:`voidPayment(${p.id})`} : null], { disabled: { edit: 'Payments are not edited — void instead', delete: p.isVoided ? 'Already voided' : 'Void payment — Manager only' } })}</td></tr>`).join(''), { serverPaged: true, className: 'tbl-fixed', colWidths: [8.5,17,14.5,8,8.5,10,8,8,17.5] })
    : emptyState('fa-wallet', 'No payments found', 'Record a payment or clear the filters.',
        `<div class="mt-4">${primaryBtn('Record payment', 'openPaymentForm()', 'fa-dollar-sign')}</div>`)}
    ${serverPager(state.paymentPage, 'payment', 'goPaymentPage')}`;
}

function payableEnrollments() {
  // Anyone with an unpaid stage can pay (due now or a future stage).
  return state.enrollments.filter(e =>
    !e.allStagesPaid && ['Active', 'Suspended', 'Completed'].includes(e.status));
}
function openPaymentForm(preset = {}) {
  let options = payableEnrollments();
  if (preset.studentId) options = options.filter(e => e.studentId === preset.studentId);
  if (preset.enrollmentId && !options.some(e => e.id === preset.enrollmentId)) {
    const presetEnrollment = state.enrollments.find(e => e.id === preset.enrollmentId);
    if (presetEnrollment) options = [presetEnrollment, ...options];
  }
  const selected = options.find(e => e.id === preset.enrollmentId) ||
    (preset.studentId && options.length === 1 ? options[0] : null);
  if (!options.length) {
    openModal(modalShell('Record Payment',
      '<p class="text-sm text-slate-600">There is no student with an unpaid stage to pay. Enroll a student first, or check that every stage is already paid.</p>',
      btn('Close', 'closeModal()')));
    return;
  }
  const idempotencyKey = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());
  openModal(modalShell('Record Payment', `
    <form id="payment-form" style="display:grid;row-gap:20px">
      ${field('Student *', comboInput('enrollmentId', enrollmentComboOptions(options), selected?.id || '',
        { placeholder: 'Select student', required: true, forceCombo: true,
          onchange: 'refreshPaymentBalance(this.form)' }),
        '', { prefilled: !!selected })}
      <div id="payment-balance" class="card" style="display:none"></div>
      <div>
        ${field('Amount *', numberInput('amount', '', 'required min="0.01" step="0.01"', { prefix: '$' }))}
        <div id="payment-quick-fill" style="margin-top:8px"></div>
      </div>
      ${field('Method *', paymentMethodTiles('paymentMethod', PAYMENT_METHODS, 'Cash'))}
      ${field('Notes', textareaInput('notes', '', 'maxlength="2000"'))}
      ${formButtons('Record Payment')}
    </form>`));
  const form = document.getElementById('payment-form');
  refreshPaymentBalance(form);
  form.addEventListener('submit', event => submitForm(event, async fd => {
    const enrollment = state.enrollments.find(e => e.id === num(fd.get('enrollmentId')));
    const amount = num(fd.get('amount'));
    // No client-side grand-total cap: the server rejects payments
    // above the unpaid stage schedule without printing that total.
    const result = await apiJson('/api/payments', 'POST', {
      studentId: enrollment.studentId, enrollmentId: enrollment.id, amount,
      paymentMethod: fd.get('paymentMethod'), notes: fd.get('notes').trim(),
      idempotencyKey
    });
    closeModal();
    showToast('Payment recorded.', 'success');
    await reload(['payments', 'enrollments', 'students', 'dashboard', 'intakes']);
    renderCurrentView();
    if (result?.receipt?.receiptNumber) showReceiptModal(result.receipt.receiptNumber);
  }));
}
function refreshPaymentBalance(form) {
  const enrollment = state.enrollments.find(e => e.id === num(form.querySelector('[name="enrollmentId"]')?.value));
  const box = document.getElementById('payment-balance');
  const quickFill = document.getElementById('payment-quick-fill');
  if (!box) return;
  if (!enrollment) {
    box.style.display = 'none';
    box.innerHTML = '';
    if (quickFill) quickFill.innerHTML = '';
    return;
  }
  box.style.display = '';
  const ledger = (state.monthlyLedgers || []).find(l => num(l.enrollmentId) === num(enrollment.id));
  const info = stageInfo(ledger || enrollment, enrollment.courseId, enrollment.totalPaid) ||
    stageInfo(enrollment, enrollment.courseId, enrollment.totalPaid);
  const dueNow = num(ledger?.dueNowAmount ?? enrollment.dueNowAmount);
  const due = dueNow > 0 ? dueNow
    : (info && info.due !== null ? num(info.due) : num(enrollment.currentStageDue));
  const stageLine = info && (info.label || info.due !== null)
    ? `<span class="block mt-2">Current stage <strong>${esc(info.label || '—')}</strong> · ${dueNow > 0
        ? `due now <strong style="color:var(--danger)">${money(dueNow)}</strong>`
        : '<strong style="color:var(--success)">up to date</strong>'}</span>`
    : '';
  const progress = info?.totalStages
    ? `<span class="block mt-3"><span class="progress block"><span style="display:block;height:100%;width:${Math.min(100, Math.round(num(info.paidStages) / num(info.totalStages) * 100))}%;background:var(--brand)"></span></span>
       <span class="block text-xs mt-1" style="color:var(--text-2)">${num(info.paidStages)} of ${num(info.totalStages)} stages paid</span></span>`
    : '';
  box.innerHTML = `<span class="block text-sm">Paid so far <strong style="color:var(--success)">${money(enrollment.totalPaid)}</strong></span>`
    + stageLine + progress +
    `${ledger && (ledger.missingMonths || []).length ? `<span class="flex flex-wrap items-center gap-2 mt-2"><span class="text-xs font-bold" style="color:var(--danger)">Missing:</span>${missingChips(ledger.missingMonths)}</span>` : ''}`;
  const amount = form.querySelector('[name="amount"]');
  amount.removeAttribute('max');
  if (quickFill) {
    quickFill.innerHTML = due > 0
      ? `<button type="button" class="fk-quick-chip" onclick="fkFillAmount(this, ${due})">Pay due ${money(due)}</button>`
      : '';
  }
}
function fkFillAmount(button, amount) {
  const input = button.closest('form')?.querySelector('[name="amount"]');
  if (!input) return;
  input.value = amount;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.focus();
}
async function voidPayment(paymentId) {
  const reason = await reasonPrompt('Void Payment', 'Reason for voiding this payment *');
  if (!reason) return;
  try {
    await apiJson(`/api/payments/${paymentId}/void`, 'POST', { reason });
    showToast('Payment voided. Due stages updated.', 'success');
    await reload(['payments', 'enrollments', 'students', 'dashboard', 'intakes']);
    renderCurrentView();
  } catch (err) { showToast(err.message, 'error'); }
}

let currentReceipt = null;
async function showReceiptModal(receiptNumber) {
  try {
    currentReceipt = await api(`/api/payments/receipt/${encodeURIComponent(receiptNumber)}`);
  } catch (err) {
    showToast(err.message, 'error');
    return;
  }
  const r = currentReceipt;
  const set = (id, value) => { document.getElementById(id).textContent = value ?? '—'; };
  set('rcpt-num', r.receiptNumber);
  set('rcpt-date', fmtDateTime(r.paymentDate));
  set('rcpt-student-id', r.studentCode || r.studentId);
  set('rcpt-student-name', r.studentName);
  set('rcpt-course', r.courseName);
  set('rcpt-intake', r.intakeName);
  set('rcpt-method', r.paymentMethod + (r.isVoided ? ' (VOIDED)' : ''));
  set('rcpt-paid-so-far', money(r.paidSoFar ?? r.totalPaid));
  set('rcpt-amount', money(r.amount ?? r.amountPaid));
  set('rcpt-due-now', r.dueNowAmount === null || r.dueNowAmount === undefined
    ? '—' : (num(r.dueNowAmount) > 0 ? money(r.dueNowAmount) : 'Up to date'));
  set('rcpt-recorded-by', r.recordedBy);
  const modal = document.getElementById('receipt-modal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  modal.querySelector('button')?.focus();
}
function closeReceiptModal() {
  const modal = document.getElementById('receipt-modal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}
function printReceipt() {
  if (!currentReceipt) return;
  const r = currentReceipt;
  document.getElementById('print-area').innerHTML = `
    <div style="max-width:420px;margin:0 auto;text-align:center">
      <h1 style="font-size:22px;margin:0">TANAAD COLLEGE</h1>
      <p style="margin:4px 0">Center of Leading IT &amp; Technology</p>
      <p><strong>Official Payment Receipt${r.isVoided ? ' — VOIDED' : ''}</strong></p>
      <table style="width:100%;text-align:left;font-size:14px;border-collapse:collapse">
        ${[['Receipt Number', r.receiptNumber], ['Payment Date', fmtDateTime(r.paymentDate)],
           ['Student ID', r.studentCode || r.studentId], ['Student Name', r.studentName],
           ['Program / Course', r.courseName], ['Intake Cohort', r.intakeName],
           ['Payment Method', r.paymentMethod], ['Paid So Far', money(r.paidSoFar ?? r.totalPaid)],
           ['AMOUNT PAID', money(r.amount ?? r.amountPaid)],
           ['Due Now', r.dueNowAmount === null || r.dueNowAmount === undefined ? '—'
             : (num(r.dueNowAmount) > 0 ? money(r.dueNowAmount) : 'Up to date')],
           ['Recorded By', r.recordedBy]]
          .map(([label, value]) => `<tr><td style="padding:6px 0;border-bottom:1px dashed #ccc">${esc(label)}</td>
            <td style="padding:6px 0;border-bottom:1px dashed #ccc;text-align:right"><strong>${esc(value ?? '—')}</strong></td></tr>`).join('')}
      </table>
      <p style="font-size:12px;color:#666">Thank you for studying at Tanaad College. This receipt is computer generated and valid without stamp.</p>
    </div>`;
  window.print();
}

// --------------------------------------------------------------------- exams
// Exams & Grading is STUDENT-first (Mubarik 2026-12-19): no Create exam,
// no Edit exam, no exam cards. Two sections — Diploma in ICT and Basic
// Computer Application. Every student already has his full exam list
// (Diploma 6: A+ Month 1+2 combined, Multimedia, Web Design & Web
// Development combined, Networking, Database, Programming; Basic 6:
// Windows 11, MS Word, MS Excel, Access & PowerPoint, Publisher &
// Outlook, Ethics & Internet). Entering a mark find-or-creates the exam
// record behind the scenes; existing results show in the student list.
function examComponentGroups(course) {
  const modules = [...(course?.modules || [])]
    .filter(m => m.examRequired && m.isActive !== false)
    .sort((a, b) => num(a.sequenceOrder) - num(b.sequenceOrder) || num(a.id) - num(b.id));
  const isDiploma = /diploma/i.test(course?.name || '') || course?.code === 'DIP-ICT';
  const pairs = isDiploma ? [
    { label: 'A+', names: ['A+ Month 1', 'A+ Month 2'] },
    { label: 'Web Design & Web Development', names: ['Web Design', 'Web Development (JavaScript)'] }
  ] : [];
  const used = new Set();
  const groups = [];
  for (const pair of pairs) {
    const found = pair.names
      .map(name => modules.find(m => m.name.toLowerCase() === name.toLowerCase()))
      .filter(Boolean);
    if (found.length === pair.names.length) {
      found.forEach(m => used.add(m.id));
      groups.push({ label: pair.label, modules: found,
        sub: found.map(m => m.name).join(' + ') + ' · one exam' });
    }
  }
  for (const m of modules) {
    if (!used.has(m.id)) groups.push({ label: m.name, modules: [m], sub: '' });
  }
  return groups
    .sort((a, b) => num(a.modules[0].sequenceOrder) - num(b.modules[0].sequenceOrder))
    .map(g => ({ ...g, key: g.modules.map(m => m.id).join(','),
      moduleIds: g.modules.map(m => m.id) }));
}
function examTabCourse(tab) {
  const courses = (state.courses || []).filter(c => c.isActive !== false);
  return tab === 'basic'
    ? courses.find(c => /basic computer/i.test(c.name || ''))
    : courses.find(c => /diploma/i.test(c.name || '') || c.code === 'DIP-ICT');
}
function canEnterMarks() {
  const role = currentUser().role;
  return role === 'Manager' || role === 'Cashier';
}
// Map a saved result to its component group via its exam record.
function resultGroupKey(result, groups) {
  const exam = (state.exams || []).find(e => num(e.id) === num(result.examId));
  const ids = (exam?.componentModuleIds?.length ? exam.componentModuleIds
    : (exam?.moduleId ? [exam.moduleId] : [])).map(num);
  const byIds = groups.find(g => ids.length &&
    ids.every(id => g.moduleIds.includes(id)));
  if (byIds) return byIds.key;
  const label = String(exam?.moduleName || result.moduleName || '').trim().toLowerCase();
  return groups.find(g => g.label.toLowerCase() === label)?.key || '';
}
function studentTranscript(enrollment, course) {
  const groups = examComponentGroups(course);
  const mine = (state.examResults || [])
    .filter(r => num(r.enrollmentId) === num(enrollment.id));
  const rows = groups.map(group => {
    const matches = mine.filter(r => resultGroupKey(r, groups) === group.key)
      .sort((a, b) => String(b.gradedAt || '').localeCompare(String(a.gradedAt || '')));
    return { group, result: matches[0] || null };
  });
  const done = rows.filter(r => r.result && !r.result.isAbsent);
  const absent = rows.filter(r => r.result?.isAbsent).length;
  const average = done.length
    ? done.reduce((sum, r) => sum + num(r.result.percentage), 0) / done.length : null;
  return { rows, doneCount: done.length, absentCount: absent,
    total: rows.length, average };
}
// Unsaved inline marks survive search/filter re-renders.
const examMarkDrafts = new Map();
function markDraftKey(enrollmentId, groupKey) { return `${enrollmentId}:${groupKey}`; }
function rememberMarkDraft(row) {
  examMarkDrafts.set(markDraftKey(row.dataset.enrollmentId, row.dataset.groupKey), {
    marks: row.querySelector('[data-mark-input]').value,
    isAbsent: row.querySelector('[data-absent-toggle]')?.getAttribute('aria-pressed') === 'true'
  });
}
function examGradePreview(marks, isAbsent, maxMarks = 100, passMarks = 50) {
  if (isAbsent) return badge('Absent', 'danger');
  if (marks === '' || marks === null || marks === undefined)
    return '<span class="text-xs" style="color:var(--text-3)">Not marked</span>';
  const pct = num(maxMarks) > 0 ? num(marks) / num(maxMarks) * 100 : 0;
  const scale = [...(state.gradeScales || [])]
    .sort((a, b) => num(b.minPercentage) - num(a.minPercentage))
    .find(g => pct >= num(g.minPercentage) && pct <= num(g.maxPercentage));
  const grade = scale?.grade || (pct >= 90 ? 'A+' : pct >= 80 ? 'A' : pct >= 70 ? 'B' : pct >= 60 ? 'C' : pct >= 50 ? 'D' : 'F');
  const pass = num(marks) >= num(passMarks);
  return `<strong>${esc(grade)}</strong> <span class="text-xs" style="color:var(--text-3)">${pct.toFixed(0)}%</span> ${badge(pass ? 'Passed' : 'Failed', pass ? 'success' : 'danger')}`;
}
function updateTranscriptRow(row) {
  rememberMarkDraft(row);
  const input = row.querySelector('[data-mark-input]');
  const absent = row.querySelector('[data-absent-toggle]')?.getAttribute('aria-pressed') === 'true';
  row.classList.toggle('is-absent', absent);
  input.disabled = absent;
  row.querySelector('[data-grade-preview]').innerHTML =
    examGradePreview(absent ? '' : input.value, absent,
      num(row.dataset.maxMarks) || 100, num(row.dataset.passMarks) || 50);
}
function toggleTranscriptAbsent(button) {
  button.setAttribute('aria-pressed',
    String(button.getAttribute('aria-pressed') !== 'true'));
  updateTranscriptRow(button.closest('.transcript-row'));
}
function toggleExamStudent(enrollmentId) {
  ui.examExpanded[enrollmentId] = !ui.examExpanded[enrollmentId];
  renderCurrentView();
}
async function saveStudentMark(button) {
  const row = button.closest('.transcript-row');
  const enrollmentId = num(row.dataset.enrollmentId);
  const groupKey = row.dataset.groupKey;
  const absent = row.querySelector('[data-absent-toggle]')?.getAttribute('aria-pressed') === 'true';
  const value = row.querySelector('[data-mark-input]').value;
  if (!absent && value === '') { showToast('Enter a mark or tap Absent first.', 'error'); return; }
  const maxMarks = num(row.dataset.maxMarks) || 100;
  if (!absent && (num(value) < 0 || num(value) > maxMarks)) {
    showToast(`Marks must be between 0 and ${maxMarks}.`, 'error'); return;
  }
  button.disabled = true;
  try {
    await apiJson('/api/exams/student-mark', 'POST', {
      enrollmentId,
      componentModuleIds: groupKey.split(',').map(num).filter(v => v > 0),
      marksObtained: absent ? 0 : num(value), isAbsent: absent, remarks: ''
    });
    examMarkDrafts.delete(markDraftKey(enrollmentId, groupKey));
    ui.examExpanded[enrollmentId] = true;
    showToast(absent ? 'Marked absent.' : 'Mark saved and graded.', 'success');
    await reload(['exams', 'examResults', 'dashboard']);
    renderCurrentView();
  } catch (err) {
    button.disabled = false;
    showToast(err.message, 'error');
  }
}
async function clearStudentMark(examId, resultId, enrollmentId) {
  if (!await confirmAction('Clear Mark', 'Clear this mark? The exam goes back to Not yet.', 'Clear')) return;
  try {
    await apiJson(`/api/exams/${examId}/results/${resultId}`, 'DELETE');
    ui.examExpanded[enrollmentId] = true;
    showToast('Mark cleared.', 'success');
    await reload(['exams', 'examResults', 'dashboard']);
    renderCurrentView();
  } catch (err) { showToast(err.message, 'error'); }
}
function transcriptHtml(enrollment, course) {
  const t = studentTranscript(enrollment, course);
  const enter = canEnterMarks();
  return `<div class="transcript">
    <div class="transcript-head" aria-hidden="true"><span>Exam</span><span>Status</span>
      <span>Mark</span><span>Grade</span><span></span></div>
    ${t.rows.map(({ group, result }) => {
      const exam = result ? (state.exams || []).find(e => num(e.id) === num(result.examId)) : null;
      const maxMarks = num(exam?.maxMarks ?? result?.maxMarks) || 100;
      const passMarks = num(exam?.passMarks) || 50;
      const draft = examMarkDrafts.get(markDraftKey(enrollment.id, group.key));
      const absent = draft ? draft.isAbsent : !!result?.isAbsent;
      const marksValue = draft ? draft.marks : (result && !result.isAbsent ? num(result.marksObtained) : '');
      const status = absent ? badge('Absent', 'danger')
        : result ? badge('Done', 'success') : badge('Not yet', 'slate');
      return `<div class="transcript-row${absent ? ' is-absent' : ''}"
          data-enrollment-id="${enrollment.id}" data-group-key="${group.key}"
          data-max-marks="${maxMarks}" data-pass-marks="${passMarks}">
        <span class="transcript-exam"><span class="font-semibold">${esc(group.label)}</span>
          ${group.sub ? `<span class="block text-xs" style="color:var(--text-3)">${esc(group.sub)}</span>` : ''}
          ${result && exam ? `<span class="block text-xs" style="color:var(--text-3)">${fmtDate(exam.examDate)}</span>` : ''}</span>
        <span class="transcript-status">${status}</span>
        ${enter ? `<span class="transcript-entry">
          <span class="marks-input">${numberInput(`mark-${enrollment.id}-${group.key}`,
            draft ? draft.marks : marksValue,
            `data-mark-input min="0" max="${maxMarks}" step="0.01" placeholder="Mark"
             aria-label="Mark for ${esc(group.label)}" ${absent ? 'disabled' : ''}
             oninput="updateTranscriptRow(this.closest('.transcript-row'))"`,
            { suffix: `/ ${maxMarks}` })}</span>
          <button type="button" class="absent-toggle" data-absent-toggle
            aria-pressed="${absent}" onclick="toggleTranscriptAbsent(this)">Absent</button>
        </span>` : `<span class="font-semibold nowrap">${result && !result.isAbsent
          ? `${num(result.marksObtained)} / ${maxMarks}` : '—'}</span>`}
        <span class="marks-grade" data-grade-preview>${result && !draft
          ? `<strong>${esc(result.grade)}</strong> <span class="text-xs" style="color:var(--text-3)">${num(result.percentage).toFixed(0)}%</span> ${result.isAbsent ? '' : badge(result.isPass ? 'Passed' : 'Failed', result.isPass ? 'success' : 'danger')}`
          : examGradePreview(absent ? '' : marksValue, absent, maxMarks, passMarks)}</span>
        <span class="transcript-actions">
          ${enter ? btn(result ? 'Save' : 'Enter mark', 'saveStudentMark(this)', result ? 'secondary' : 'dark') : ''}
          ${result && isManager() ? rowActions([{ label: 'Clear mark', icon: 'fa-trash', danger: true,
            onclick: `clearStudentMark(${result.examId}, ${result.resultId ?? result.id}, ${enrollment.id})` }]) : ''}
        </span>
      </div>`;
    }).join('')}
  </div>`;
}
function renderExams() {
  const tab = ui.examTab === 'basic' ? 'basic' : 'diploma';
  const course = examTabCourse(tab);
  const term = ui.examSearch.toLowerCase();
  const enrollments = course ? (state.enrollments || [])
    .filter(en => num(en.courseId) === num(course.id) &&
      ['Active', 'Completed'].includes(en.status)) : [];
  const timeOptions = [...new Set(enrollments
    .map(en => enrollmentTimeLabel(en) || enrollmentSectionLabel(en) || '')
    .filter(Boolean))].sort();
  const rows = enrollments.filter(en => {
    const student = (state.students || []).find(s => s.id === en.studentId);
    const time = enrollmentTimeLabel(en) || enrollmentSectionLabel(en) || '';
    return (!ui.examBatch || String(en.intakeId) === String(ui.examBatch)) &&
      (!ui.examTime || time === ui.examTime) &&
      (!term || [en.studentName, student?.fullName, en.studentCode, student?.studentId,
        en.studentPhone, student?.phone, en.intakeName, en.branchName, time]
        .join(' ').toLowerCase().includes(term));
  }).sort((a, b) => String(a.studentName || '').localeCompare(String(b.studentName || '')));
  const tabBtn = (key, label) => `<button type="button" role="tab"
      aria-selected="${tab === key}" class="exam-tab${tab === key ? ' is-active' : ''}"
      onclick="ui.examTab='${key}';renderCurrentView()">${label}</button>`;
  return pageHeader('Exams & Grading',
      'Every student has his exam list — open a student and enter his marks') + `
    <div class="exam-tabs" role="tablist" aria-label="Course">
      ${tabBtn('diploma', 'Diploma in ICT')}${tabBtn('basic', 'Basic Computer Application')}
    </div>
    <div class="toolbar">
      ${searchBox(ui.examSearch, "ui.examSearch=this.value;renderCurrentViewKeepFocus(this)",
        'Search name, ID or phone…')}
      ${filterControl('examBatch', 'Batch', ui.examBatch,
        [['', 'All batches'], ...(state.intakes || []).map(i => [i.id, titleCase(i.name)])],
        'ui.examBatch=this.value;renderCurrentView()')}
      ${timeOptions.length ? filterControl('examTime', 'Class time', ui.examTime,
        [['', 'All class times'], ...timeOptions.map(t => [t, t])],
        'ui.examTime=this.value;renderCurrentView()') : ''}
      <span class="text-sm" style="color:var(--text-2)">${rows.length} of ${plural(enrollments.length, 'student')}</span>
    </div>
    ${!course ? emptyState('fa-file-check', 'Course not found',
        'This course is not set up yet, so there are no student exams to show.')
      : rows.length ? `<div class="exam-students">${rows.map(en => {
        const student = (state.students || []).find(s => s.id === en.studentId);
        const name = en.studentName || student?.fullName || 'Student';
        const t = studentTranscript(en, course);
        const open = !!ui.examExpanded[en.id];
        const meta = [en.studentCode || student?.studentId,
          en.intakeName, enrollmentTimeLabel(en) || enrollmentSectionLabel(en),
          en.branchName || student?.branchName].filter(Boolean).join(' · ');
        const pct = t.total ? Math.round(t.doneCount / t.total * 100) : 0;
        return `<section class="card exam-student">
          <button type="button" class="exam-student-head" aria-expanded="${open}"
              onclick="toggleExamStudent(${en.id})">
            <span class="avatar" aria-hidden="true">${esc(initials(name))}</span>
            <span class="exam-student-who"><span class="exam-student-name-line"><span class="font-semibold exam-student-name">${esc(titleCase(name))}</span><span class="exam-done-badge">${t.doneCount}/${t.total} done</span></span>
              <span class="exam-student-meta text-xs" style="color:var(--text-3)">${esc(meta)}</span></span>
            <span class="exam-progress" aria-label="${t.doneCount} of ${t.total} exams done">
              ${t.absentCount ? `<span class="block text-xs" style="color:var(--danger)">${t.absentCount} absent</span>` : ''}
              <span class="progress block"><span style="display:block;height:100%;width:${pct}%;background:var(--brand)"></span></span></span>
            <span class="exam-average nowrap">${t.average === null
              ? '<span style="color:var(--text-3)">No marks yet</span>'
              : `<strong>${t.average.toFixed(0)}%</strong> <span class="text-xs" style="color:var(--text-3)">average</span>`}</span>
            <i class="exam-chevron fa-solid fa-chevron-${open ? 'up' : 'down'}" aria-hidden="true"></i>
          </button>
          ${open ? transcriptHtml(en, course) : ''}
        </section>`;
      }).join('')}</div>`
      : emptyState('fa-graduation-cap', 'No students here yet',
          `No ${tab === 'basic' ? 'Basic Computer Application' : 'Diploma in ICT'} students match. Register students in this course and their exam lists appear here automatically.`)}`;
}

// -------------------------------------------------------------- certificates
function renderCertificates() {
  const term = ui.certificateSearch.toLowerCase();
  const rows = state.certificates.filter(c => !term ||
    [c.certificateNumber, c.studentName, c.studentCode, c.courseName].join(' ').toLowerCase().includes(term));
  return pageHeader('Certificates', `${state.certificates.length} certificates issued`,
      (isManager() ? primaryBtn('Issue certificate', 'openCertificateForm()', 'fa-award') : '') +
      btn('Verify certificate', 'openVerifyCertificate()', 'secondary', 'fa-magnifying-glass')) + `
    <div class="flex flex-wrap gap-3 mb-4">
      ${searchBox(ui.certificateSearch, "ui.certificateSearch=this.value;renderCurrentViewKeepFocus(this)", 'Search certificate, student or course…')}
    </div>
    ${rows.length ? `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      ${rows.map(c => `<section class="bg-white rounded-2xl border border-slate-200 p-5 ${c.isRevoked ? 'opacity-60' : ''}">
        <div class="flex items-start justify-between gap-2">
          <div class="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center text-xl"><i class="fa-solid fa-award"></i></div>
          ${statusBadge(c.isRevoked ? 'Revoked' : 'Active')}
        </div>
        <h4 class="font-semibold text-slate-900 mt-3">${esc(c.studentName)}</h4>
        <p class="text-sm text-slate-500">${esc(c.courseName)} · ${esc(c.intakeName)}</p>
        <p class="text-xs text-slate-400 font-mono mt-1">${esc(c.certificateNumber)} · ${esc(c.studentCode)}</p>
        <p class="text-sm mt-3">${badge(c.classification, 'amber')} <span class="text-slate-500">Issued ${fmtDate(c.issueDate)}</span></p>
        ${c.isRevoked ? `<p class="text-xs text-rose-600 mt-2">Revoked: ${esc(c.revokeReason || '')}</p>` : ''}
        <div class="flex flex-wrap gap-2 mt-4">
          ${rowActions([{label:'View / Print',icon:'fa-eye',onclick:`viewCertificate(${c.id})`},
            isManager() && !c.isRevoked ? {label:'Revoke',icon:'fa-ban',danger:true,onclick:`revokeCertificate(${c.id})`} : null])}
        </div>
      </section>`).join('')}</div>`
    : emptyState('fa-award', 'No certificates found',
        'Certificates can be issued when a student has Completed their course, all stages are paid and exams are passed.',
        isManager() ? `<div class="mt-4">${primaryBtn('Issue certificate', 'openCertificateForm()', 'fa-award')}</div>` : '')}`;
}

function openCertificateForm() {
  const eligible = state.enrollments.filter(e => e.status === 'Completed' && e.allStagesPaid);
  if (!eligible.length) {
    openModal(modalShell('Issue Certificate',
      '<p class="text-sm text-slate-600">No student is ready for a certificate yet. Their course must be <strong>Completed</strong> with <strong>all stages paid</strong> (and passed exams for exam courses).</p>',
      btn('Close', 'closeModal()')));
    return;
  }
  openModal(modalShell('Issue Certificate', `
    <form id="certificate-form" style="display:grid;row-gap:20px">
      ${field('Student *', comboInput('enrollmentId',
        enrollmentComboOptions(eligible), '',
        { placeholder: 'Select student', required: true, forceCombo: true }),
        'Completed course, all stages paid. Classification is calculated from exam results.')}
      ${field('Notes', textareaInput('notes', '', 'maxlength="2000"'))}
      ${formButtons('Issue Certificate')}
    </form>`));
  document.getElementById('certificate-form').addEventListener('submit', event => submitForm(event, async fd => {
    const enrollment = eligible.find(e => e.id === num(fd.get('enrollmentId')));
    const result = await apiJson('/api/certificates', 'POST', {
      studentId: enrollment.studentId, enrollmentId: enrollment.id,
      courseId: enrollment.courseId, intakeId: enrollment.intakeId,
      notes: fd.get('notes').trim()
    });
    closeModal();
    showToast('Certificate issued.', 'success');
    await reload(['certificates']);
    renderCurrentView();
    const certId = result?.certificate?.id;
    if (certId) viewCertificate(certId);
  }));
}
function viewCertificate(certificateId) {
  const c = state.certificates.find(x => x.id === certificateId);
  if (!c) return;
  openModal(modalShell('Certificate', `
    <div class="border-4 border-double border-amber-300 rounded-2xl p-8 text-center bg-amber-50/40">
      <img src="/images/tanaad-logo.jpg" alt="Tanaad College" class="w-20 h-20 rounded-full mx-auto border-2 border-emerald-500 object-cover">
      <h3 class="text-2xl font-semibold tracking-wide mt-4">TANAAD COLLEGE</h3>
      <p class="text-xs font-bold text-emerald-700 tracking-widest uppercase">Center of Leading IT &amp; Technology</p>
      <p class="mt-6 text-sm text-slate-500">This is to certify that</p>
      <p class="text-3xl font-semibold text-slate-900 mt-2">${esc(c.studentName)}</p>
      <p class="text-sm text-slate-500 mt-3">has successfully completed</p>
      <p class="text-xl font-bold text-slate-900 mt-1">${esc(c.courseName)}</p>
      <p class="mt-4">${badge(c.classification, 'amber')}</p>
      <div class="grid grid-cols-3 gap-3 text-xs mt-8 text-slate-600">
        <div><p class="font-bold">Certificate No.</p><p class="font-mono">${esc(c.certificateNumber)}</p></div>
        <div><p class="font-bold">Student ID</p><p class="font-mono">${esc(c.studentCode)}</p></div>
        <div><p class="font-bold">Issue Date</p><p>${fmtDate(c.issueDate)}</p></div>
      </div>
      ${c.isRevoked ? `<p class="mt-6 font-semibold text-rose-600">REVOKED — ${esc(c.revokeReason || '')}</p>` : ''}
    </div>`,
    btn('Close', 'closeModal()') + btn('Print Certificate', `printCertificate(${c.id})`, 'green', 'fa-print')), true);
}
function printCertificate(certificateId) {
  const c = state.certificates.find(x => x.id === certificateId);
  if (!c) return;
  document.getElementById('print-area').innerHTML = `
    <div class="cert-view" style="border:6px double #d4af37;padding:48px;text-align:center;max-width:900px;margin:0 auto">
      <h1 style="font-size:32px;margin:0">TANAAD COLLEGE</h1>
      <p style="letter-spacing:2px">CENTER OF LEADING IT &amp; TECHNOLOGY</p>
      <p style="margin-top:36px">This is to certify that</p>
      <h2 style="font-size:36px;margin:8px 0">${esc(c.studentName)}</h2>
      <p>has successfully completed</p>
      <h3 style="font-size:24px;margin:8px 0">${esc(c.courseName)}</h3>
      <p><strong>${esc(c.classification)}</strong></p>
      <table style="width:100%;margin-top:40px;font-size:13px">
        <tr><td>Certificate No.<br><strong>${esc(c.certificateNumber)}</strong></td>
        <td>Student ID<br><strong>${esc(c.studentCode)}</strong></td>
        <td>Issue Date<br><strong>${fmtDate(c.issueDate)}</strong></td></tr>
      </table>
      ${c.isRevoked ? `<p style="color:#c00;font-weight:bold">REVOKED — ${esc(c.revokeReason || '')}</p>` : ''}
    </div>`;
  window.print();
}
async function revokeCertificate(certificateId) {
  const reason = await reasonPrompt('Revoke Certificate', 'Reason for revoking this certificate *');
  if (!reason) return;
  try {
    await apiJson(`/api/certificates/${certificateId}/revoke`, 'POST', { reason });
    showToast('Certificate revoked.', 'success');
    await reload(['certificates']);
    renderCurrentView();
  } catch (err) { showToast(err.message, 'error'); }
}
function openVerifyCertificate() {
  openModal(modalShell('Verify Certificate', `
    <form id="verify-form" style="display:grid;row-gap:20px">
      ${field('Certificate number *', textInput('number', '', 'required placeholder="TC-CERT-2027-00001"'))}
      <div id="verify-result"></div>
      ${formButtons('Verify')}
    </form>`), 'sm');
  document.getElementById('verify-form').addEventListener('submit', event => submitForm(event, async fd => {
    const number = fd.get('number').trim();
    const result = await api(`/api/certificates/verify/${encodeURIComponent(number)}`);
    const box = document.getElementById('verify-result');
    const c = result.certificate;
    box.innerHTML = `<div class="rounded-2xl px-4 py-3 text-sm font-semibold ${result.valid ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'}">
      ${esc(result.message || (result.valid ? 'Certificate is valid.' : 'Certificate is not valid.'))}
      ${c ? `<span class="block mt-1 font-normal">${esc(c.studentName)} · ${esc(c.courseName)} · ${esc(c.classification)} · issued ${fmtDate(c.issueDate)}</span>` : ''}
    </div>`;
  }));
}

// ---------------------------------------------------------------- branches
function renderBranches() {
  return pageHeader('Branches', `${state.branches.length} branches · ${state.branches.filter(b => b.isActive).length} active`,
      isManager() ? primaryBtn('Add branch', 'openBranchForm()', 'fa-plus') : '') +
    (state.branches.length ? `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      ${state.branches.map(b => `<section class="card">
        <div class="flex items-start justify-between gap-2"><h5 class="font-semibold text-slate-900">${esc(b.name)}</h5>${statusBadge(b.isActive ? 'Active' : 'Inactive')}</div>
        ${b.code ? `<p class="text-xs font-bold text-emerald-700 mt-1">${esc(b.code)}</p>` : ''}
        ${b.address ? `<p class="text-sm text-slate-500 mt-2">${esc(b.address)}</p>` : ''}
        ${b.phone ? `<p class="text-xs text-slate-400 mt-1">${esc(b.phone)}</p>` : ''}
        <div class="flex gap-2 mt-4">${rowActions(isManager() ? [{label:'Edit',icon:'fa-pen',onclick:`openBranchForm(${b.id})`},{label:'Delete',icon:'fa-trash',danger:true,onclick:`deleteBranch(${b.id})`}] : [], { disabled: { view: 'No view page', edit: 'Edit — Manager only', delete: 'Delete — Manager only' } })}</div>
      </section>`).join('')}</div>`
    : emptyState('fa-building', 'No branches yet', isManager() ? 'Add your first branch to get started.' : 'No branches have been added yet.') +
      (isManager() ? `<div class="mt-4">${primaryBtn('Add branch', 'openBranchForm()', 'fa-plus')}</div>` : ''));
}
function openBranchForm(branchId = null) {
  const b = branchId ? state.branches.find(x => x.id === branchId) : null;
  openModal(modalShell(b ? 'Edit Branch' : 'Add Branch', `
    <form id="branch-form" class="fk-form-grid">
      ${field('Branch name *', textInput('name', b?.name || '', 'required maxlength="100" placeholder="Branch name"'))}
      ${field('Code', textInput('code', b?.code || '', 'maxlength="20" placeholder="Branch code"'))}
      <div class="fk-span-2">${field('Address', textInput('address', b?.address || '', 'maxlength="500" placeholder="Address"'))}</div>
      ${field('Phone', textInput('phone', b?.phone || '', 'maxlength="30" inputmode="tel" placeholder="Phone number"'))}
      ${field('Status', switchInput('isActive', b?.isActive ?? true,
        { label: 'Active', description: 'Branch is in use' }))}
      ${formButtons(b ? 'Save Changes' : 'Add Branch')}
    </form>`));
  document.getElementById('branch-form').addEventListener('submit', event => submitForm(event, async fd => {
    const body = { name: fd.get('name').trim(), code: fd.get('code').trim(),
      address: fd.get('address').trim(), phone: fd.get('phone').trim(),
      isActive: fd.get('isActive') === 'true' };
    if (b) await apiJson(`/api/branches/${b.id}`, 'PUT', body);
    else await apiJson('/api/branches', 'POST', body);
    closeModal(); showToast('Branch saved.', 'success');
    await reload(['branches']); renderCurrentView();
  }));
}
async function deleteBranch(branchId) {
  const b = state.branches.find(x => x.id === branchId);
  if (!await confirmAction('Delete Branch', `Delete ${b ? b.name : 'this branch'}? This cannot be undone.`, 'Delete')) return;
  try {
    await apiJson(`/api/branches/${branchId}`, 'DELETE');
    showToast('Branch deleted.', 'success');
    await reload(['branches']); renderCurrentView();
  } catch (err) { showToast(err.message, 'error'); }
}

// ------------------------------------------------------------ rooms & faculty
function renderRooms() {
  return pageHeader('Rooms & Faculty', `${state.rooms.length} rooms · ${state.instructors.length} instructors · ${state.slots.length} time slots`,
      isManager() ? primaryBtn('Add room', 'openRoomForm()', 'fa-plus') +
        btn('Add instructor', 'openInstructorForm()', 'secondary', 'fa-user-plus') +
        btn('Add time slot', 'openTimeSlotForm()', 'secondary', 'fa-clock') : '') + `
    <h4 class="font-semibold text-slate-900 mb-3">Rooms</h4>
    ${state.rooms.length ? `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mb-8">
      ${state.rooms.map(r => `<section class="card">
        <div class="flex items-start justify-between"><h5 class="font-semibold text-slate-900">${esc(r.name)}</h5>${statusBadge(r.status)}</div>
        <p class="text-sm text-slate-500 mt-2">${num(r.capacity)} seats · ${num(r.scheduledClassesCount)} scheduled classes/week</p>
        ${r.notes ? `<p class="text-xs text-slate-400 mt-1">${esc(r.notes)}</p>` : ''}
        <div class="flex gap-2 mt-4">${rowActions(isManager() ? [{label:'Edit',icon:'fa-pen',onclick:`openRoomForm(${r.id})`},{label:'Delete',icon:'fa-trash',danger:true,onclick:`deleteRoom(${r.id})`}] : [], { disabled: { view: 'No view page', edit: 'Edit — Manager only', delete: 'Delete — Manager only' } })}</div>
      </section>`).join('')}</div>`
    : '<p class="text-sm text-slate-500 mb-8">No rooms yet.</p>'}
    <h4 class="font-semibold text-slate-900 mb-3">Instructors</h4>
    ${state.instructors.length ? `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mb-8">
      ${state.instructors.map(i => `<section class="card">
        <div class="flex items-start justify-between"><h5 class="font-semibold text-slate-900">${esc(i.name)}</h5>${statusBadge(i.status)}</div>
        <p class="text-sm text-slate-500 mt-2">${esc(i.specialization || '')}</p>
        <p class="text-xs text-slate-400 mt-1">${esc(i.phone || '')} ${esc(i.email || '')}</p>
        <p class="text-xs text-slate-400">${num(i.scheduledClassesCount)} scheduled classes/week</p>
        <div class="flex gap-2 mt-4">${rowActions(isManager() ? [{label:'Edit',icon:'fa-pen',onclick:`openInstructorForm(${i.id})`},{label:'Delete',icon:'fa-trash',danger:true,onclick:`deleteInstructor(${i.id})`}] : [], { disabled: { view: 'No view page', edit: 'Edit — Manager only', delete: 'Delete — Manager only' } })}</div>
      </section>`).join('')}</div>`
    : '<p class="text-sm text-slate-500 mb-8">No instructors yet.</p>'}
    <h4 class="font-semibold text-slate-900 mb-3">Time Slots</h4>
    ${state.slots.length ? tableWrap(['Slot', 'Start', 'End', 'Session', 'Status', 'Actions'],
      state.slots.map(t => `<tr><td class="px-4 py-3 font-bold">${esc(t.name)}</td>
        <td class="px-4 py-3">${esc(t.startTime)}</td><td class="px-4 py-3">${esc(t.endTime)}</td>
        <td class="px-4 py-3">${badge(t.sessionType, 'slate')}</td>
        <td class="px-4 py-3">${statusBadge(t.isActive ? 'Active' : 'Inactive')}</td>
        <td class="px-4 py-3"><div class="flex gap-1.5 justify-end">
          ${rowActions(isManager() ? [{label:'Edit',icon:'fa-pen',onclick:`openTimeSlotForm(${t.id})`},{label:'Delete',icon:'fa-trash',danger:true,onclick:`deleteTimeSlot(${t.id})`}] : [], { disabled: { view: 'No view page', edit: 'Edit — Manager only', delete: 'Delete — Manager only' } })}
        </div></td></tr>`).join(''))
    : '<p class="text-sm text-slate-500">No time slots yet.</p>'}`;
}
function openRoomForm(roomId = null) {
  const r = roomId ? state.rooms.find(x => x.id === roomId) : null;
  openModal(modalShell(r ? 'Edit Room' : 'Add Room', `
    <form id="room-form" class="fk-form-grid">
      ${field('Room name *', textInput('name', r?.name || '', 'required maxlength="60" placeholder="e.g. Room 1"'))}
      ${field('Capacity *', numberInput('capacity', r?.capacity ?? 30,
        'required min="1" max="10000" step="1"', { suffix: 'seats', stepper: true }))}
      <div class="fk-span-2">${field('Status', segmentedInput('status',
        ['Available', 'Maintenance', 'Unavailable'],
        ['Available', 'Maintenance', 'Unavailable'].includes(r?.status) ? r.status : 'Available',
        '', { ariaLabel: 'Status' }))}</div>
      <div class="fk-span-2">${field('Notes', textareaInput('notes', r?.notes || '', 'maxlength="2000"'))}</div>
      ${formButtons(r ? 'Save Changes' : 'Add Room')}
    </form>`));
  document.getElementById('room-form').addEventListener('submit', event => submitForm(event, async fd => {
    const body = { name: fd.get('name').trim(), capacity: num(fd.get('capacity')),
      status: fd.get('status'), notes: fd.get('notes').trim() };
    if (r) await apiJson(`/api/rooms/${r.id}`, 'PUT', body);
    else await apiJson('/api/rooms', 'POST', body);
    closeModal(); showToast('Room saved.', 'success');
    await reload(['rooms', 'sections', 'timetable']); renderCurrentView();
  }));
}
async function deleteRoom(roomId) {
  if (!await confirmAction('Delete Room', 'Delete this room? It must not be used by sections or schedules.', 'Delete')) return;
  try {
    await apiJson(`/api/rooms/${roomId}`, 'DELETE');
    showToast('Room deleted.', 'success');
    await reload(['rooms']); renderCurrentView();
  } catch (err) { showToast(err.message, 'error'); }
}
function openInstructorForm(instructorId = null) {
  const i = instructorId ? state.instructors.find(x => x.id === instructorId) : null;
  openModal(modalShell(i ? 'Edit Instructor' : 'Add Instructor', `
    <form id="instructor-form" class="fk-form-grid">
      ${field('Name *', textInput('name', i?.name || '', 'required maxlength="120" placeholder="Instructor name"'))}
      ${field('Specialization', textInput('specialization', i?.specialization || '', 'maxlength="120" placeholder="Specialization"'))}
      ${field('Phone', textInput('phone', i?.phone || '', 'maxlength="30" inputmode="tel" placeholder="Phone number"'))}
      ${field('Email', textInput('email', i?.email || '', 'maxlength="120" placeholder="name@example.com"', { type: 'email' }))}
      ${field('Status', segmentedInput('status', ['Active', 'Inactive'],
        i?.status === 'Inactive' ? 'Inactive' : 'Active', '', { ariaLabel: 'Status' }))}
      <div class="fk-span-2">${field('Notes', textareaInput('notes', i?.notes || '', 'maxlength="2000"'))}</div>
      ${formButtons(i ? 'Save Changes' : 'Add Instructor')}
    </form>`));
  document.getElementById('instructor-form').addEventListener('submit', event => submitForm(event, async fd => {
    const body = { name: fd.get('name').trim(), specialization: fd.get('specialization').trim(),
      phone: fd.get('phone').trim(), email: fd.get('email').trim(),
      status: fd.get('status'), notes: fd.get('notes').trim() };
    if (i) await apiJson(`/api/instructors/${i.id}`, 'PUT', body);
    else await apiJson('/api/instructors', 'POST', body);
    closeModal(); showToast('Instructor saved.', 'success');
    await reload(['instructors', 'sections', 'timetable']); renderCurrentView();
  }));
}
async function deleteInstructor(instructorId) {
  if (!await confirmAction('Delete Instructor', 'Delete this instructor? They must not be used by sections or schedules.', 'Delete')) return;
  try {
    await apiJson(`/api/instructors/${instructorId}`, 'DELETE');
    showToast('Instructor deleted.', 'success');
    await reload(['instructors']); renderCurrentView();
  } catch (err) { showToast(err.message, 'error'); }
}
function openTimeSlotForm(slotId = null) {
  const t = slotId ? state.slots.find(x => x.id === slotId) : null;
  openModal(modalShell(t ? 'Edit Time Slot' : 'Add Time Slot', `
    <form id="slot-form" class="fk-form-grid">
      ${field('Start time *', timeInput('startTime', t?.startTime || '08:00', 'required'))}
      ${field('End time *', timeInput('endTime', t?.endTime || '09:00', 'required'))}
      ${field('Session', segmentedInput('sessionType', ['Morning', 'Afternoon', 'Evening'], t?.sessionType || 'Morning', '', { ariaLabel: 'Session' }))}
      ${field('Status', switchInput('isActive', t?.isActive ?? true,
        { label: 'Active', description: 'Time slot can be assigned' }))}
      <div class="fk-span-2">${field('Name', textInput('name', t?.name || '', 'maxlength="60"'),
        'Auto-generated from times if blank')}</div>
      ${formButtons(t ? 'Save Changes' : 'Add Time Slot')}
    </form>`));
  document.getElementById('slot-form').addEventListener('submit', event => submitForm(event, async fd => {
    const body = { name: fd.get('name').trim(), startTime: fd.get('startTime'),
      endTime: fd.get('endTime'), sessionType: fd.get('sessionType'),
      isActive: fd.get('isActive') === 'true' };
    if (body.endTime <= body.startTime) throw new Error('End time must be after start time.');
    if (t) await apiJson(`/api/timeslots/${t.id}`, 'PUT', body);
    else await apiJson('/api/timeslots', 'POST', body);
    closeModal(); showToast('Time slot saved.', 'success');
    await reload(['slots', 'timetable', 'sections']); renderCurrentView();
  }));
}
async function deleteTimeSlot(slotId) {
  if (!await confirmAction('Delete Time Slot', 'Delete this time slot? It must not be used by schedules. Deactivate it instead if it is in use.', 'Delete')) return;
  try {
    await apiJson(`/api/timeslots/${slotId}`, 'DELETE');
    showToast('Time slot deleted.', 'success');
    await reload(['slots', 'timetable']); renderCurrentView();
  } catch (err) { showToast(err.message, 'error'); }
}

// ------------------------------------------------------------------- reports
function renderReports() {
  const tabs = [
    ['revenue-course', 'Revenue by Course'], ['revenue-intake', 'Revenue by Intake'],
    ['balances', 'Due Now by Student'], ['exams', 'Exam Performance'],
    ['rooms', 'Room Utilization'], ['instructors', 'Instructor Schedules']
  ];
  const header = pageHeader('Reports & Analytics', 'Live figures from students, payments, exams and schedules',
    btn('Refresh reports', 'loadReports(true)', 'secondary', 'fa-rotate')) + `
    <div class="tabs tabs-wrap" role="tablist" aria-label="Report type">
      ${tabs.map(([key, label]) => `<button role="tab" aria-selected="${ui.reportTab === key}" onclick="ui.reportTab='${key}';renderCurrentView()"
        class="tab">${label}</button>`).join('')}
    </div>`;
  if (!state.reports) {
    loadReports(false);
    return header + '<p class="text-sm text-slate-500">Loading reports…</p>';
  }
  const r = state.reports;
  let body = '';
  if (ui.reportTab === 'revenue-course') {
    body = (r.revenueByCourse || []).length ? tableWrap(['Course', 'Category', 'Students', 'Collected', 'Due now'],
      r.revenueByCourse.map(c => `<tr><td class="px-4 py-3 font-bold">${esc(c.name)}</td>
        <td class="px-4 py-3">${esc(c.category)}</td><td class="px-4 py-3">${num(c.enrollmentsCount)}</td>
        <td class="px-4 py-3 font-bold text-emerald-700">${money(c.totalCollected)}</td>
        <td class="px-4 py-3 font-bold">${money(c.dueNowAmount)}</td></tr>`).join(''))
      : emptyState('fa-chart-column', 'No course revenue yet', 'Enroll students to see revenue here.');
  } else if (ui.reportTab === 'revenue-intake') {
    body = (r.revenueByIntake || []).length ? tableWrap(['Intake', 'Students', 'Collected', 'Due now'],
      r.revenueByIntake.map(i => `<tr><td class="px-4 py-3 font-bold">${esc(i.name)}<span class="block text-xs text-slate-400 font-mono font-normal">${esc(i.code)}</span></td>
        <td class="px-4 py-3">${num(i.studentsCount)}</td>
        <td class="px-4 py-3 font-bold text-emerald-700">${money(i.totalCollected)}</td>
        <td class="px-4 py-3 font-bold">${money(i.dueNowAmount)}</td></tr>`).join(''))
      : emptyState('fa-chart-column', 'No intake revenue yet', 'Enroll students to see revenue here.');
  } else if (ui.reportTab === 'balances') {
    body = (r.studentBalances || []).length ? tableWrap(['Student', 'Course', 'Intake', 'Paid so far', 'Due now', 'Stages paid', 'Status'],
      r.studentBalances.map(b => `<tr><td class="px-4 py-3"><span class="font-bold">${esc(b.studentName)}</span>
          <span class="block text-xs text-slate-400 font-mono">${esc(b.studentCode)}</span></td>
        <td class="px-4 py-3">${esc(b.courseName)}</td><td class="px-4 py-3">${esc(b.intakeName)}</td>
        <td class="px-4 py-3">${money(b.totalPaid)}</td>
        <td class="px-4 py-3 font-semibold text-rose-600">${money(b.dueNowAmount)}</td>
        <td class="px-4 py-3">${num(b.paidStages)} / ${num(b.totalStages)}</td>
        <td class="px-4 py-3">${statusBadge(b.status)} ${statusBadge(b.paymentStatus)}</td></tr>`).join(''))
      : emptyState('fa-scale-balanced', 'Nothing due now', 'Every student is up to date on due stages.');
  } else if (ui.reportTab === 'exams') {
    body = (r.examPerformance || []).length ? tableWrap(['Exam', 'Course', 'Candidates', 'Passed', 'Failed', 'Average %', 'Pass Rate'],
      r.examPerformance.map(e => `<tr><td class="px-4 py-3 font-bold">${esc(e.title)}<span class="block text-xs text-slate-400 font-normal">${fmtDate(e.examDate)}</span></td>
        <td class="px-4 py-3">${esc(e.courseName)}</td><td class="px-4 py-3">${num(e.candidates)}</td>
        <td class="px-4 py-3 text-emerald-700 font-bold">${num(e.passed)}</td>
        <td class="px-4 py-3 text-rose-600 font-bold">${num(e.failed)}</td>
        <td class="px-4 py-3">${num(e.averagePercentage).toFixed(1)}%</td>
        <td class="px-4 py-3 font-bold">${num(e.passRate).toFixed(1)}%</td></tr>`).join(''))
      : emptyState('fa-file-check', 'No exam performance yet', 'Record marks to see performance here.');
  } else if (ui.reportTab === 'rooms') {
    body = (r.roomUtilization || []).length ? tableWrap(['Room', 'Capacity', 'Status', 'Weekly Hours', 'Classes'],
      r.roomUtilization.map(room => `<tr><td class="px-4 py-3 font-bold">${esc(room.name)}</td>
        <td class="px-4 py-3">${num(room.capacity)}</td><td class="px-4 py-3">${statusBadge(room.status)}</td>
        <td class="px-4 py-3 font-bold">${num(room.weeklyHours).toFixed(1)}</td>
        <td class="px-4 py-3 text-xs">${(room.scheduledClasses || []).map(c =>
          `${esc(c.dayOfWeek)} ${esc(c.time)} · ${esc(c.courseName || c.course || '')}`).join('<br>') || '—'}</td></tr>`).join(''))
      : emptyState('fa-building', 'No rooms yet', 'Add rooms to see utilization.');
  } else {
    body = (r.instructorSchedules || []).length ? tableWrap(['Instructor', 'Specialization', 'Weekly Hours', 'Classes'],
      r.instructorSchedules.map(i => `<tr><td class="px-4 py-3 font-bold">${esc(i.name)}</td>
        <td class="px-4 py-3">${esc(i.specialization || '')}</td>
        <td class="px-4 py-3 font-bold">${num(i.weeklyTeachingHours).toFixed(1)}</td>
        <td class="px-4 py-3 text-xs">${(i.classes || []).map(c =>
          `${esc(c.dayOfWeek)} ${esc(c.time)} · ${esc(c.course)} (${esc(c.section)}) · ${esc(c.room)}`).join('<br>') || '—'}</td></tr>`).join(''))
      : emptyState('fa-chalkboard-user', 'No instructors yet', 'Add instructors to see schedules.');
  }
  return header + body;
}
let reportsLoading = false;
async function loadReports(force) {
  if (reportsLoading) return;
  if (state.reports && !force) return;
  reportsLoading = true;
  try {
    const [revenueByCourse, revenueByIntake, studentBalances, examPerformance, roomUtilization, instructorSchedules] =
      await Promise.all([
        api('/api/reports/revenue-by-course'), api('/api/reports/revenue-by-intake'),
        api('/api/reports/student-balances'), api('/api/reports/exam-performance'),
        api('/api/reports/room-utilization'), api('/api/reports/instructor-schedules')
      ]);
    state.reports = { revenueByCourse, revenueByIntake, studentBalances, examPerformance, roomUtilization, instructorSchedules };
  } catch (err) {
    showToast(err.message, 'error');
    state.reports = {};
  } finally {
    reportsLoading = false;
    if (currentView() === 'reports') renderCurrentView();
  }
}

// --------------------------------------------------------------------- users
function renderUsers() {
  return pageHeader('Users & Roles', `${state.users.length} accounts`,
      primaryBtn('Add user', 'openUserForm()', 'fa-user-plus')) +
    (state.users.length ? tableWrap(['User', 'Email', 'Role', 'Branch', 'Status', 'Last Login', 'Actions'],
      state.users.map(u => `<tr><td class="px-4 py-3"><span class="font-bold">${esc(u.fullName)}</span>
          <span class="block text-xs text-slate-400 font-mono">${esc(u.username)}</span></td>
        <td class="px-4 py-3">${esc(u.email)}</td>
        <td class="px-4 py-3">${badge(roleLabel(u.role), u.role === 'Manager' ? 'amber' : 'slate')}</td>
        <td class="px-4 py-3">${esc(u.branchName || branchNameById(u.branchId) || (u.role === 'Manager' ? 'All branches' : '—'))}</td>
        <td class="px-4 py-3">${statusBadge(u.isActive ? 'Active' : 'Inactive')}</td>
        <td class="px-4 py-3">${fmtDateTime(u.lastLoginAt)}</td>
        <td class="px-4 py-3"><div class="flex flex-wrap gap-1.5 justify-end">
          ${rowActions([{label:'Edit',icon:'fa-pen',onclick:`openUserForm(${u.id})`},
            {label:'Reset password',icon:'fa-key',onclick:`resetUserPassword(${u.id})`},
            {label:'Delete',icon:'fa-trash',danger:true,onclick:`deleteUser(${u.id})`}])}
        </div></td></tr>`).join(''))
    : emptyState('fa-users', 'No users', 'Add the first user account.'));
}
function refreshUserBranch(form) {
  if (!form) return;
  const role = form.querySelector('[name="role"]')?.value;
  const branch = form.querySelector('[name="branchId"]');
  if (!branch) return;
  branch.required = role !== 'Manager';
  if (role === 'Manager') branch.value = '';
}
function openUserForm(userId = null) {
  const u = userId ? state.users.find(x => x.id === userId) : null;
  openModal(modalShell(u ? 'Edit User' : 'Add User', `
    <form id="user-form" class="fk-form-grid">
      ${u ? '' : field('Username *', textInput('username', '', 'required minlength="3" maxlength="50" autocomplete="off" placeholder="Username"'))}
      ${field('Full name *', textInput('fullName', u?.fullName || '', 'required maxlength="100" placeholder="Full name"'))}
      ${field('Email *', textInput('email', u?.email || '', 'required maxlength="100" placeholder="name@example.com"', { type: 'email' }))}
      <div class="fk-span-2">${field('Role *', optionTiles('role', [
        { value: 'Manager', label: 'Manager', icon: 'fa-user-shield' },
        { value: 'Cashier', label: 'Cashier', icon: 'fa-cash-register' },
        { value: 'Teacher', label: 'Teacher', icon: 'fa-chalkboard-user' }
      ], u?.role || 'Cashier', 'onchange="refreshUserBranch(this.form)"', { ariaLabel: 'Role' }))}</div>
      ${field('Branch', selectInput('branchId',
        branchOptions('All branches (Manager)'), u?.branchId ?? ''),
        'Required for Cashier and Teacher. Manager sees all branches.')}
      ${u ? '' : field('Password *', textInput('password', '', 'required minlength="12" autocomplete="new-password"', { type: 'password' }),
        'At least 12 characters.')}
      ${field('Status', switchInput('isActive', u?.isActive ?? true,
        { label: 'Active', description: 'User can sign in' }))}
      ${formButtons(u ? 'Save Changes' : 'Add User')}
    </form>`), 'lg');
  refreshUserBranch(document.getElementById('user-form'));
  modalSnapshot = modalControlValues();
  document.getElementById('user-form').addEventListener('submit', event => submitForm(event, async fd => {
    const role = fd.get('role');
    const branchId = role === 'Manager' ? null : (fd.get('branchId') ? num(fd.get('branchId')) : null);
    if (role !== 'Manager' && !branchId) throw new Error('Branch is required for non-Manager users.');
    if (u) {
      await apiJson(`/api/users/${u.id}`, 'PUT', {
        email: fd.get('email').trim(), fullName: fd.get('fullName').trim(),
        role, branchId, isActive: fd.get('isActive') === 'true'
      });
    } else {
      await apiJson('/api/users', 'POST', {
        username: fd.get('username').trim(), email: fd.get('email').trim(),
        fullName: fd.get('fullName').trim(), password: fd.get('password'),
        role, branchId, isActive: fd.get('isActive') === 'true'
      });
    }
    closeModal(); showToast('User saved.', 'success');
    await reload(['users']); renderCurrentView();
  }));
}
async function resetUserPassword(userId) {
  const u = state.users.find(x => x.id === userId);
  openModal(modalShell('Reset Password', `
    <form id="reset-form" style="display:grid;row-gap:20px">
      <p class="text-sm" style="color:var(--text-2)">Set a new password for <strong>${esc(u?.fullName || '')}</strong> (${esc(u?.username || '')}).
      Their current sessions will be signed out.</p>
      ${field('New password *', textInput('newPassword', '', 'required minlength="12" autocomplete="new-password"', { type: 'password' }),
        'At least 12 characters.')}
      ${formButtons('Reset Password')}
    </form>`), 'sm');
  document.getElementById('reset-form').addEventListener('submit', event => submitForm(event, async fd => {
    await apiJson(`/api/users/${userId}/reset-password`, 'POST', { newPassword: fd.get('newPassword') });
    closeModal(); showToast('Password reset.', 'success');
  }));
}
async function deleteUser(userId) {
  const u = state.users.find(x => x.id === userId);
  if (!await confirmAction('Delete User',
    `Delete account ${u?.username || ''}? Deactivating is safer if they may return.`, 'Delete')) return;
  try {
    await apiJson(`/api/users/${userId}`, 'DELETE');
    showToast('User deleted.', 'success');
    await reload(['users']); renderCurrentView();
  } catch (err) { showToast(err.message, 'error'); }
}

// ------------------------------------------------------------------ settings
function renderSettings() {
  const user = currentUser();
  return pageHeader('Settings', 'Your account, grade scales and fee structures') + `
    <div class="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-6">
      <section class="card">
        <h4 class="font-semibold text-slate-900 mb-3">My Account</h4>
        <p class="text-sm"><strong>${esc(user.fullName || '')}</strong> · ${esc(user.username || '')} · ${badge(roleLabel(user.role), 'amber')}${user.branchName ? ' · ' + esc(user.branchName) : ''}</p>
        <form id="change-password-form" class="mt-5" style="display:grid;row-gap:20px" novalidate>
          ${field('Current password *', textInput('currentPassword', '', 'required autocomplete="current-password"', { type: 'password' }))}
          ${field('New password *', textInput('newPassword', '', 'required minlength="12" autocomplete="new-password"', { type: 'password' }),
            'At least 12 characters. You will be signed out after changing it.')}
          <div style="display:flex;justify-content:flex-end">
            <button type="submit" class="btn btn-primary">Change password</button>
          </div>
        </form>
      </section>
      <section class="card">
        <div class="flex items-center justify-between mb-3">
          <h4 class="font-semibold text-slate-900">Grade Scales</h4>
          ${isManager() ? btn('Add scale', 'openGradeScaleForm()', 'secondary', 'fa-plus') : ''}
        </div>
        ${state.gradeScales.length ? tableWrap(['Grade', 'Range', 'Points', 'Description', ''],
          [...state.gradeScales].sort((a, b) => num(b.minPercentage) - num(a.minPercentage)).map(g => `<tr>
            <td class="px-4 py-3 font-semibold">${esc(g.grade)}</td>
            <td class="px-4 py-3">${num(g.minPercentage)}–${num(g.maxPercentage)}%</td>
            <td class="px-4 py-3">${num(g.gradePoint).toFixed(2)}</td>
            <td class="px-4 py-3">${esc(g.description || '')}</td>
            <td class="px-4 py-3"><div class="flex gap-1.5 justify-end">
              ${rowActions(isManager() ? [{label:'Edit',icon:'fa-pen',onclick:`openGradeScaleForm(${g.id})`},{label:'Delete',icon:'fa-trash',danger:true,onclick:`deleteGradeScale(${g.id})`}] : [], { disabled: { view: 'No view page', edit: 'Edit — Manager only', delete: 'Delete — Manager only' } })}
            </div></td></tr>`).join(''))
        : '<p class="text-sm text-slate-500">No grade scales configured. Built-in A+–F grading is used.</p>'}
      </section>
    </div>
    <section class="card">
      <div class="flex items-center justify-between mb-4">
        <h4 class="font-semibold text-slate-900">Fee Structures</h4>
        ${isManager() ? btn('Add fee structure', 'openFeeStructureForm()', 'secondary', 'fa-plus') : ''}
      </div>
      ${state.feeStructures.length ? `<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        ${state.feeStructures.map(f => `<div class="border border-slate-100 rounded-2xl p-4">
          <div class="flex items-start justify-between gap-2">
            <div><p class="font-semibold text-slate-900">${esc(f.name)}</p>
            <p class="text-xs text-slate-400">${esc(f.courseName || '')}${f.intakeName ? ' · ' + esc(f.intakeName) : ''}</p></div>
            ${badge(plural((f.items || []).length, 'stage'), 'green')}
          </div>
          <div class="mt-3 space-y-1.5 text-sm">
            ${(f.items || []).map(item => {
              const isCertificate = item.isCertificate || /certificate/i.test(item.itemName || '');
              return `<p class="flex justify-between ${isCertificate ? 'bg-amber-50 border border-amber-200 rounded-lg px-2 py-1' : ''}"><span>${esc(isCertificate ? 'Certificate Fee' : item.itemName)}${isCertificate ? ' ' + badge('editable', 'amber') : ''} <span class="text-slate-400">(stage ${num(item.dueMonth)})</span></span><strong>${money(item.amount)}</strong></p>`;
            }).join('')}
          </div>
          ${isDiplomaCourse(f.courseName || state.courses.find(c => c.id === f.courseId)?.name) ? `<p class="text-xs text-slate-500 mt-3 bg-slate-50 rounded-xl px-3 py-2">
            Diploma is paid stage by stage: $15 per component, then the <strong>Certificate Fee</strong>
            ($65). Edit this fee structure to change the Certificate Fee if it ever changes.
            ${(f.items || []).some(item => item.isCertificate || /certificate/i.test(item.itemName || ''))
              ? '' : '<strong class="text-rose-600">No Certificate Fee item yet — add one named “Certificate Fee”.</strong>'}</p>` : ''}
          <div class="flex gap-2 mt-4">${rowActions(isManager() ? [{label:'Edit',icon:'fa-pen',onclick:`openFeeStructureForm(${f.id})`},{label:'Delete',icon:'fa-trash',danger:true,onclick:`deleteFeeStructure(${f.id})`}] : [], { disabled: { view: 'No view page', edit: 'Edit — Manager only', delete: 'Delete — Manager only' } })}</div>
        </div>`).join('')}</div>`
      : '<p class="text-sm text-slate-500">No fee structures yet.</p>'}
    </section>
`;
}
function bindSettings() {
  document.getElementById('change-password-form')?.addEventListener('submit', event => submitForm(event, async fd => {
    await apiJson('/api/auth/change-password', 'POST', {
      currentPassword: fd.get('currentPassword'), newPassword: fd.get('newPassword')
    });
    clearSession(); resetState();
    showLoginPage('Password changed. Sign in with your new password.');
  }));
}
function openGradeScaleForm(scaleId = null) {
  const g = scaleId ? state.gradeScales.find(x => x.id === scaleId) : null;
  openModal(modalShell(g ? 'Edit Grade Scale' : 'Add Grade Scale', `
    <form id="grade-form" class="fk-form-grid">
      ${field('Grade *', textInput('grade', g?.grade || '', 'required maxlength="10" placeholder="A+"'))}
      ${field('Grade point *', numberInput('gradePoint', g?.gradePoint ?? '',
        'required min="0" max="10" step="0.01"', { suffix: 'points' }))}
      ${field('Min *', numberInput('minPercentage', g?.minPercentage ?? '',
        'required min="0" max="100" step="0.01"', { suffix: '%' }))}
      ${field('Max *', numberInput('maxPercentage', g?.maxPercentage ?? '',
        'required min="0" max="100" step="0.01"', { suffix: '%' }))}
      <div class="fk-span-2">${field('Description', textInput('description', g?.description || '', 'maxlength="100" placeholder="Description"'))}</div>
      ${formButtons(g ? 'Save Changes' : 'Add Scale')}
    </form>`));
  document.getElementById('grade-form').addEventListener('submit', event => submitForm(event, async fd => {
    const body = { grade: fd.get('grade').trim(), gradePoint: num(fd.get('gradePoint')),
      minPercentage: num(fd.get('minPercentage')), maxPercentage: num(fd.get('maxPercentage')),
      description: fd.get('description').trim() };
    if (body.minPercentage > body.maxPercentage) throw new Error('Min % cannot be more than max %.');
    if (g) await apiJson(`/api/settings/grade-scales/${g.id}`, 'PUT', body);
    else await apiJson('/api/settings/grade-scales', 'POST', body);
    closeModal(); showToast('Grade scale saved.', 'success');
    await reload(['gradeScales']); renderCurrentView();
  }));
}
async function deleteGradeScale(scaleId) {
  if (!await confirmAction('Delete Grade Scale', 'Delete this grade scale?', 'Delete')) return;
  try {
    await apiJson(`/api/settings/grade-scales/${scaleId}`, 'DELETE');
    showToast('Grade scale deleted.', 'success');
    await reload(['gradeScales']); renderCurrentView();
  } catch (err) { showToast(err.message, 'error'); }
}
function feeItemRow(item = {}) {
  const isCertificate = item.isCertificate || /certificate/i.test(item.itemName || '');
  return `<div>
  <div class="fee-item fk-form-grid" style="row-gap:12px">
    ${field('Item name *', textInput('itemName', item.itemName || '', 'required placeholder="Item name"'))}
    ${field('Amount *', numberInput('itemAmount', item.amount ?? '',
      'required min="0" step="0.01" placeholder="Amount"', { prefix: '$' }))}
    ${field('Due stage *', numberInput('itemDueMonth', item.dueMonth ?? 1,
      'required min="1" max="60" step="1"', { suffix: 'stage', stepper: true }))}
    <div style="display:flex;align-items:flex-end">
      <button type="button" onclick="this.closest('.fee-item').parentElement.remove()" class="btn btn-ghost" style="color:var(--danger)">Remove</button>
    </div>
  </div>
  ${isCertificate ? '<p class="fk-hint" style="color:var(--warning);font-weight:600">Certificate Fee — $65. Change the amount here if it ever changes.</p>' : ''}
  </div>`;
}
function openFeeStructureForm(feeId = null) {
  const f = feeId ? state.feeStructures.find(x => x.id === feeId) : null;
  openModal(modalShell(f ? 'Edit Fee Structure' : 'Add Fee Structure', `
    <form id="fee-form" style="display:grid;row-gap:20px">
      <div class="fk-form-grid">
        ${field('Name *', textInput('name', f?.name || '', 'required maxlength="100" placeholder="Fee structure name"'))}
        ${field('Course *', comboInput('courseId', courseComboOptions(state.courses), f?.courseId || '',
          { placeholder: 'Select course', required: true }))}
        ${field('Batch', comboInput('intakeId',
          [{ value: '', label: 'All batches' }, ...batchComboOptions(state.intakes)], f?.intakeId || '',
          { placeholder: 'Select batch' }))}
      </div>
      <p class="fk-info-row"><span>For Diploma, keep one stage per component ($15 each) plus an item named
        <strong>Certificate Fee</strong> — $65; change it here if it ever changes.</span></p>
      <div>
        ${formSection('Fee items')}
        <div id="fee-items" style="display:grid;row-gap:16px;margin-top:16px">
          ${(f?.items?.length ? f.items : [{}]).map(item => feeItemRow(item)).join('')}
        </div>
        <button type="button" onclick="document.getElementById('fee-items').insertAdjacentHTML('beforeend', feeItemRow())"
          class="btn btn-secondary btn-sm" style="margin-top:12px">+ Add Item</button>
      </div>
      ${formButtons(f ? 'Save Changes' : 'Add Fee Structure')}
    </form>`), 'lg');
  document.getElementById('fee-form').addEventListener('submit', event => submitForm(event, async fd => {
    const names = fd.getAll('itemName'), amounts = fd.getAll('itemAmount'), months = fd.getAll('itemDueMonth');
    const items = names.map((name, i) => ({
      itemName: name.trim(), amount: num(amounts[i]),
      sequenceOrder: i + 1, dueMonth: num(months[i]) || 1
    })).filter(item => item.itemName);
    if (!items.length) throw new Error('Add at least one fee item.');
    const body = { name: fd.get('name').trim(), courseId: num(fd.get('courseId')),
      intakeId: fd.get('intakeId') ? num(fd.get('intakeId')) : null, items };
    if (f) await apiJson(`/api/settings/fee-structures/${f.id}`, 'PUT', body);
    else await apiJson('/api/settings/fee-structures', 'POST', body);
    closeModal(); showToast('Fee structure saved.', 'success');
    await reload(['feeStructures']); renderCurrentView();
  }));
}
async function deleteFeeStructure(feeId) {
  if (!await confirmAction('Delete Fee Structure', 'Delete this fee structure template?', 'Delete')) return;
  try {
    await apiJson(`/api/settings/fee-structures/${feeId}`, 'DELETE');
    showToast('Fee structure deleted.', 'success');
    await reload(['feeStructures']); renderCurrentView();
  } catch (err) { showToast(err.message, 'error'); }
}

// ---------------------------------------------------------------------- boot
document.addEventListener('DOMContentLoaded', async () => {
  canonicalizeRoute();
  refreshIcons();
  const token = getToken();
  if (!token || tokenExpired(token)) {
    // No session, malformed session, or locally-expired JWT: clean login,
    // shell never shown.
    clearSession();
    showLoginPage(token ? 'Your session has expired. Please sign in again.' : '');
    return;
  }
  try {
    const me = await api('/api/auth/me');
    const session = getSession();
    saveSession({ ...session, userId: me.id, username: me.username, fullName: me.fullName, role: me.role,
      branchId: me.branchId ?? null, branchName: me.branchName ?? null, isManager: me.isManager });
    await initApp();
  } catch (err) {
    // 401 already cleared the session and showed login via api(); a network
    // failure keeps the token for the next refresh but still shows a clean,
    // usable login instead of a half-loaded dashboard.
    if (!document.getElementById('login-overlay')) {
      showLoginPage(err.message === 'Session expired.' ? '' : 'Could not verify your session. Please sign in again.');
    }
  }
});
