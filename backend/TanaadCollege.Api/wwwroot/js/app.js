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
function refreshIcons() { if (window.lucide) lucide.createIcons(); }

// ------------------------------------------------------------------- session
function getSession() {
  try { return JSON.parse(localStorage.getItem(AUTH_KEY) || 'null'); } catch { return null; }
}
function saveSession(data) { localStorage.setItem(AUTH_KEY, JSON.stringify(data)); }
function clearSession() { localStorage.removeItem(AUTH_KEY); }
function getToken() { return getSession()?.token || null; }
function currentUser() { return getSession() || {}; }
function isAdmin() { return currentUser().role === 'Admin'; }
function isSuperAdmin() {
  const u = currentUser();
  return u.isSuperAdmin === true || (u.isSuperAdmin === undefined && u.role === 'Admin');
}
function roleLabel(role) { return role === 'Admin' ? 'Admin (Super Admin)' : (role || '—'); }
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
  document.getElementById('login-overlay')?.remove();
  const overlay = document.createElement('div');
  overlay.id = 'login-overlay';
  overlay.className = 'fixed inset-0 z-[60] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4';
  overlay.innerHTML = `
    <div class="w-full max-w-md bg-white rounded-3xl shadow-2xl p-8">
      <div class="text-center">
        <img src="/images/tanaad-logo.jpg" alt="Tanaad College" class="w-20 h-20 rounded-full mx-auto border-2 border-emerald-500 shadow object-cover">
        <h1 class="mt-4 text-2xl font-semibold text-slate-900 tracking-tight">TANAAD COLLEGE</h1>
        <p class="text-xs font-semibold text-emerald-700 tracking-wider uppercase mt-1">Center of Leading IT &amp; Technology</p>
      </div>
      <form id="login-form" class="mt-8 space-y-4">
        <div>
          <label for="login-username" class="block text-xs font-bold text-slate-600 mb-1.5">Username</label>
          <input id="login-username" autocomplete="username" required class="w-full border border-slate-300 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" placeholder="admin">
        </div>
        <div>
          <label for="login-password" class="block text-xs font-bold text-slate-600 mb-1.5">Password</label>
          <div class="relative">
            <input id="login-password" type="password" autocomplete="current-password" required class="w-full border border-slate-300 rounded-xl px-4 py-3 pr-12 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" placeholder="Your password">
            <button type="button" id="toggle-password" aria-label="Show or hide password" class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"><i class="fa-solid fa-eye"></i></button>
          </div>
        </div>
        <p id="login-error-msg" role="alert" class="${errorMsg ? '' : 'hidden'} text-sm font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-4 py-3"></p>
        <button id="login-submit" type="submit" class="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 rounded-xl shadow transition">Sign In</button>
      </form>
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
  submit.textContent = 'Signing in…';
  try {
    const data = await apiJson('/api/auth/login', 'POST', { username, password });
    saveSession({
      token: data.token, userId: data.userId ?? data.user?.id, username: data.username ?? data.user?.username,
      fullName: data.fullName ?? data.user?.fullName, role: data.role ?? data.user?.role,
      branchId: data.branchId ?? data.user?.branchId ?? null,
      branchName: data.branchName ?? data.user?.branchName ?? null,
      isSuperAdmin: data.isSuperAdmin ?? data.user?.isSuperAdmin
    });
    document.getElementById('login-overlay')?.remove();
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
  payments: [], exams: [], certificates: [], enrollments: [], users: [],
  gradeScales: [], feeStructures: [], reports: null, loadErrors: [],
  monthlyLedgers: [], attendanceSections: [], attendanceGrid: null
};
const ui = {
  studentSearch: '', studentStatus: '',
  paymentSearch: '', paymentMethod: '', examSearch: '', certificateSearch: '',
  intakeYear: '', timetableDay: '', courseSearch: '', reportTab: 'revenue-course',
  monthlySearch: '', monthlyCourse: '', monthlyIntake: '', monthlyMonth: '', monthlyMissingOnly: false,
  paymentCourse: '', paymentIntake: '', paymentMonth: '',
  attendanceDate: '', attendanceSectionId: '', attendanceMode: 'week',
  enrollmentChecked: {}, bulkTargetIntake: '', bulkTargetSection: '', visibleEnrollmentIds: [],
  bulkAssignTimeSlotId: '', profileAssignTime: {}, visibleNoTimeEnrollmentIds: [],
  classSearch: '', intakeScope: '', studentCourse: '', studentIntake: '',
  studentPayment: '', studentBranch: '', paymentTab: 'ledger', paymentFrom: '', paymentTo: '',
  attendanceView: 'roster'
};
function resetState() {
  for (const key of Object.keys(state)) {
    state[key] = Array.isArray(state[key]) ? [] : null;
  }
  state.loadErrors = [];
}

let appInitialized = false;
async function initApp() {
  const user = currentUser();
  document.getElementById('sidebar-user-name').textContent = user.fullName || user.username || 'User';
  document.getElementById('sidebar-user-role').textContent = roleLabel(user.role) + (user.branchName ? ' · ' + user.branchName : '');
  document.getElementById('nav-users').style.display = isAdmin() ? '' : 'none';
  document.getElementById('topbar-avatar').textContent = initials(user.fullName || user.username || 'User');
  if (localStorage.getItem('tanaad_sidebar_collapsed') === '1' && window.innerWidth >= 768) {
    document.getElementById('sidebar').classList.add('sidebar-collapsed');
  }
  if (!appInitialized) {
    window.addEventListener('hashchange', renderCurrentView);
    appInitialized = true;
  }
  renderLoading();
  await loadAllData();
  renderCurrentView();
}

function renderLoading() {
  document.getElementById('main-view').innerHTML = skeletonRows(6);
}

async function loadAllData() {
  const endpoints = [
    ['dashboard', '/api/dashboard'], ['students', '/api/students'],
    ['courses', '/api/courses?includeInactive=true'], ['categories', '/api/courses/categories'],
    ['intakes', '/api/intakes'], ['branches', '/api/branches'], ['rooms', '/api/rooms'],
    ['instructors', '/api/instructors'], ['sections', '/api/classsections'],
    ['slots', '/api/timetable/slots'], ['timetable', '/api/timetable'],
    ['payments', '/api/payments'], ['exams', '/api/exams'],
    ['certificates', '/api/certificates'], ['enrollments', '/api/enrollments'],
    ['gradeScales', '/api/settings/grade-scales'],
    ['feeStructures', '/api/settings/fee-structures']
  ];
  if (isAdmin()) endpoints.push(['users', '/api/users']);
  const results = await Promise.allSettled(endpoints.map(([, url]) => api(url)));
  state.loadErrors = [];
  results.forEach((result, i) => {
    const key = endpoints[i][0];
    if (result.status === 'fulfilled') {
      state[key] = result.value;
    } else if (result.reason?.message !== 'Session expired.') {
      state.loadErrors.push(`${key}: ${result.reason?.message || 'failed to load'}`);
    }
  });
  renderIntakeScope();
}

async function reload(keys) {
  const map = {
    dashboard: '/api/dashboard', students: '/api/students', courses: '/api/courses?includeInactive=true',
    categories: '/api/courses/categories', intakes: '/api/intakes', branches: '/api/branches', rooms: '/api/rooms',
    instructors: '/api/instructors', sections: '/api/classsections',
    slots: '/api/timetable/slots', timetable: '/api/timetable',
    payments: '/api/payments', exams: '/api/exams', certificates: '/api/certificates',
    enrollments: '/api/enrollments', users: '/api/users',
    gradeScales: '/api/settings/grade-scales', feeStructures: '/api/settings/fee-structures'
  };
  await Promise.all(keys.map(async key => {
    try { state[key] = await api(map[key]); } catch (err) { showToast(err.message, 'error'); }
  }));
  renderIntakeScope();
}

// ------------------------------------------------------------ intake scope
const INTAKE_SCOPE_VIEWS = ['students', 'attendance', 'payments', 'classes'];
function renderIntakeScope() {
  const wrap = document.getElementById('intake-scope-wrap');
  const select = document.getElementById('intake-scope');
  if (!wrap || !select) return;
  wrap.style.display = INTAKE_SCOPE_VIEWS.includes(currentView()) ? '' : 'none';
  const current = ui.intakeScope;
  select.innerHTML = '<option value="">All intakes</option>' + (state.intakes || [])
    .map(i => `<option value="${i.id}" ${String(i.id) === String(current) ? 'selected' : ''}>${esc(titleCase(i.name))}</option>`).join('');
}
function setIntakeScope(value) {
  ui.intakeScope = value;
  ui.studentIntake = value;
  ui.paymentIntake = value;
  ui.monthlyIntake = value;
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
  payments: ['Payments Ledger', 'Fee payments, receipts and balances'],
  exams: ['Exams & Grading', 'Schedule exams and record marks'],
  certificates: ['Certificates', 'Issue, verify and print certificates'],
  branches: ['Branches', 'College campuses and branches'],
  rooms: ['Rooms & Faculty', 'Rooms, instructors and time slots'],
  reports: ['Reports & Analytics', 'Revenue, balances, utilization and performance'],
  users: ['Users & Roles', 'Admin and staff accounts'],
  settings: ['Settings', 'Profile, password, grade scales and fee structures']
};
function currentView() {
  const view = (location.hash || '#dashboard').slice(1).split('?')[0];
  return VIEWS[view] ? view : 'dashboard';
}
function navigate(view) {
  if (location.hash === '#' + view) renderCurrentView();
  else location.hash = view;
}
function renderCurrentView() {
  if (!getToken()) { showLoginPage(); return; }
  const view = currentView();
  if (view === 'users' && !isAdmin()) { location.hash = 'dashboard'; return; }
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
  if (view === 'payments') loadMonthlyLedgers();
  refreshIcons();
  enhanceTables(main);
  main.scrollTop = 0;
}
async function retryLoad() {
  renderLoading();
  await loadAllData();
  renderCurrentView();
}

// --------------------------------------------------------------------- modal
let modalReturnFocus = null;
function openModal(html, wide = false) {
  const backdrop = document.getElementById('modal-backdrop');
  const container = document.getElementById('modal-container');
  modalReturnFocus = document.activeElement;
  container.className = `w-full ${wide ? 'max-w-4xl' : 'max-w-2xl'} bg-white rounded-2xl shadow-2xl overflow-hidden border border-slate-200 flex flex-col max-h-[92vh]`;
  container.innerHTML = html;
  backdrop.classList.remove('hidden');
  backdrop.classList.add('flex');
  const first = container.querySelector('input, select, textarea, button');
  if (first) first.focus();
  refreshIcons();
}
function closeModal() {
  const backdrop = document.getElementById('modal-backdrop');
  backdrop.classList.add('hidden');
  backdrop.classList.remove('flex');
  document.getElementById('modal-container').innerHTML = '';
  if (modalReturnFocus?.focus) modalReturnFocus.focus();
}
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') { closeModal(); closeReceiptModal(); toggleMobileSidebar(false); }
});
document.getElementById('modal-backdrop').addEventListener('click', event => {
  if (event.target.id === 'modal-backdrop') closeModal();
});
document.getElementById('receipt-modal').addEventListener('click', event => {
  if (event.target.id === 'receipt-modal') closeReceiptModal();
});

function modalShell(title, bodyHtml, footerHtml = '') {
  return `
    <div class="flex items-center justify-between px-6 py-4 border-b border-slate-100">
      <h3 class="text-base font-semibold text-slate-900">${esc(title)}</h3>
      <button type="button" onclick="closeModal()" aria-label="Close" class="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-100"><i class="fa-solid fa-xmark"></i></button>
    </div>
    <div class="overflow-y-auto px-6 py-5 custom-scrollbar">${bodyHtml}</div>
    ${footerHtml ? `<div class="px-6 py-4 border-t border-slate-100 flex flex-wrap gap-3 justify-end">${footerHtml}</div>` : ''}`;
}
function field(label, inputHtml, hint = '') {
  return `<label class="block">
    <span class="block text-xs font-bold text-slate-600 mb-1.5">${esc(label)}</span>
    ${inputHtml}
    ${hint ? `<span class="block text-xs text-slate-400 mt-1">${esc(hint)}</span>` : ''}
  </label>`;
}
const inputCls = 'w-full border border-slate-300 rounded-lg px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600';
function textInput(name, value = '', attrs = '') {
  return `<input name="${name}" value="${esc(value)}" class="${inputCls}" ${attrs}>`;
}
function numberInput(name, value = '', attrs = '') {
  return `<input name="${name}" type="number" value="${esc(value)}" class="${inputCls}" ${attrs}>`;
}
function dateInput(name, value = '', attrs = '') {
  return `<input name="${name}" type="date" value="${esc(dateInputValue(value))}" class="${inputCls}" ${attrs}>`;
}
function selectInput(name, options, selected = '', attrs = '') {
  const opts = options.map(o => {
    const value = typeof o === 'object' ? o.value : o;
    const label = typeof o === 'object' ? o.label : o;
    return `<option value="${esc(value)}" ${String(value) === String(selected) ? 'selected' : ''}>${esc(label)}</option>`;
  }).join('');
  return `<select name="${name}" class="${inputCls}" ${attrs}>${opts}</select>`;
}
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
    if (seenValues.has(valueKey) || seenLabels.has(labelKey)) continue;
    seenValues.add(valueKey); seenLabels.add(labelKey);
    out.push({ value, label, sub: o.sub || '', search: o.search || '' });
  }
  return out;
}
function comboInput(name, options, selected = '', opts = {}) {
  const id = 'combo-' + (++comboSeq);
  const normalized = dedupeComboOptions(options);
  comboRegistry.set(id, { options: normalized, onchange: opts.onchange || '', required: !!opts.required, filtered: normalized });
  if (comboRegistry.size > 400) { // prune entries whose DOM is gone
    for (const key of comboRegistry.keys()) {
      if (comboRegistry.size <= 200) break;
      if (!document.querySelector(`[data-combo-id="${key}"]`)) comboRegistry.delete(key);
    }
  }
  const sel = normalized.find(o => String(o.value) === String(selected ?? ''));
  const label = sel ? sel.label : '';
  return `<div class="combo relative" data-combo-id="${id}">
    <input type="text" class="combo-text ${inputCls} pr-9" value="${esc(label)}"
      placeholder="${esc(opts.placeholder || 'Type to search…')}" autocomplete="off" spellcheck="false"
      role="combobox" aria-expanded="false" aria-autocomplete="list"${opts.required ? ' required' : ''}${opts.disabled ? ' disabled' : ''}>
    <button type="button" tabindex="-1" aria-label="Clear selection"
      class="combo-clear absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 ${label ? '' : 'hidden'}"><i class="fa-solid fa-xmark text-xs pointer-events-none"></i></button>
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
  list.innerHTML = entry.filtered.length ? entry.filtered.map((o, i) => `
    <div class="combo-option px-3.5 py-2 text-sm ${i === active ? 'combo-active' : ''}" role="option"
      aria-selected="${String(o.value) === String(selectedValue)}" data-index="${i}">
      <span class="block font-semibold text-slate-800">${esc(o.label)}</span>
      ${o.sub ? `<span class="block text-xs text-slate-400">${esc(o.sub)}</span>` : ''}
    </div>`).join('')
    : '<div class="px-3.5 py-2.5 text-sm text-slate-400">No matches</div>';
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
  root.querySelector('.combo-clear').classList.remove('hidden');
  closeCombo(root);
  fireComboChange(root);
}
function clearCombo(root, focus = true) {
  const hidden = root.querySelector('.combo-value');
  const text = root.querySelector('.combo-text');
  const hadValue = hidden.value !== '' || text.value !== '';
  hidden.value = '';
  text.value = '';
  root.querySelector('.combo-clear').classList.add('hidden');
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
  root.querySelector('.combo-clear').classList.toggle('hidden', !sel);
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
  root.querySelector('.combo-clear').classList.toggle('hidden', !sel && !text.value);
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
  root.querySelector('.combo-clear').classList.toggle('hidden', !event.target.value);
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
  if (clear) { event.preventDefault(); clearCombo(clear.closest('.combo')); }
});
document.addEventListener('click', event => {
  const root = event.target.closest?.('.combo');
  if (!root) { document.querySelectorAll('.combo').forEach(closeCombo); return; }
  if (event.target.closest('.combo-option') || event.target.closest('.combo-clear')) {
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
function courseComboOptions(courses, withFee = false) {
  return (courses || []).map(c => ({
    value: c.id, label: c.name,
    sub: [c.code, c.categoryName, withFee ? money(c.defaultFee) : ''].filter(Boolean).join(' · '),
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
    value: s.id, label: studentComboLabel(s),
    sub: [s.latestCourse, s.latestIntake, s.branchName].filter(Boolean).join(' · '),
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
    return {
      value: e.id,
      label: [e.studentCode || student?.studentId, e.studentName || student?.fullName,
        e.studentPhone || student?.phone || 'no phone'].filter(Boolean).join(' · '),
      sub: [e.courseName, e.moduleName, e.intakeName, enrollmentSectionLabel(e),
        num(e.remainingBalance) > 0 ? `balance ${money(e.remainingBalance)}` : '']
        .filter(Boolean).join(' · '),
      search: `${e.courseName || ''} ${e.intakeName || ''} ${e.branchName || ''}`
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
  return `<button type="button" onclick="closeModal()" class="btn btn-secondary">Cancel</button>
    <button type="submit" class="btn btn-primary">${esc(submitLabel)}</button>`;
}
async function submitForm(event, handler) {
  event.preventDefault();
  const form = event.target;
  const missingCombo = [...form.querySelectorAll('.combo')].find(root =>
    comboEntry(root)?.required && !root.querySelector('.combo-value').value);
  if (missingCombo) {
    showToast('Please choose an option from the list — type to search, then pick one.', 'error');
    missingCombo.querySelector('.combo-text').focus();
    openCombo(missingCombo);
    return;
  }
  const submit = form.querySelector('[type="submit"]');
  if (submit) { submit.disabled = true; submit.classList.add('opacity-60'); }
  try {
    await handler(new FormData(form), form);
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (submit && document.body.contains(submit)) {
      submit.disabled = false; submit.classList.remove('opacity-60');
    }
  }
}
function confirmAction(title, message, confirmLabel = 'Confirm') {
  return new Promise(resolve => {
    openModal(modalShell(title, `<p class="text-sm text-slate-600" id="confirm-message"></p>`,
      `<button type="button" id="confirm-cancel" class="btn btn-secondary">Cancel</button>
       <button type="button" id="confirm-ok" class="btn btn-destructive">${esc(confirmLabel)}</button>`));
    document.getElementById('confirm-message').textContent = message;
    document.getElementById('confirm-cancel').onclick = () => { closeModal(); resolve(false); };
    document.getElementById('confirm-ok').onclick = () => { closeModal(); resolve(true); };
  });
}
function reasonPrompt(title, label) {
  return new Promise(resolve => {
    openModal(modalShell(title, `
      <form id="reason-form" class="space-y-4">
        ${field(label, `<textarea name="reason" required rows="3" class="${inputCls}"></textarea>`)}
        <div class="flex gap-3 justify-end">${formButtons('Confirm')}</div>
      </form>`));
    document.getElementById('reason-form').addEventListener('submit', event => {
      event.preventDefault();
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
let menuSeq = 0;
function rowMenu(items) {
  const id = 'menu-' + (++menuSeq);
  const visible = items.filter(Boolean);
  if (!visible.length) return '';
  return `<span class="row-menu"><button type="button" class="btn btn-ghost btn-sm" aria-haspopup="menu"
      aria-expanded="false" aria-label="More actions" onclick="toggleRowMenu(event, '${id}')">⋯</button>
    <span id="${id}" class="row-menu-list hidden" role="menu">${visible.map(item =>
      `<button type="button" role="menuitem" class="${item.danger ? 'menu-danger' : ''}"
        onclick="closeRowMenus();${item.onclick}">${item.icon ? `<i class="fa-solid ${item.icon}"></i>` : ''}${esc(item.label)}</button>`).join('')}
    </span></span>`;
}
function toggleRowMenu(event, id) {
  event.stopPropagation();
  const list = document.getElementById(id);
  const wasHidden = list.classList.contains('hidden');
  closeRowMenus();
  if (wasHidden) {
    list.classList.remove('hidden');
    event.currentTarget.setAttribute('aria-expanded', 'true');
  }
}
function closeRowMenus() {
  document.querySelectorAll('.row-menu-list').forEach(el => el.classList.add('hidden'));
}
document.addEventListener('click', closeRowMenus);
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
  return `<div class="relative flex-1" style="min-width:200px;max-width:420px">
    <i class="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-sm" style="color:var(--text-3)"></i>
    <input value="${esc(value)}" oninput="${oninput}" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}"
      class="w-full border border-slate-300 rounded-lg pl-9 pr-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
  </div>`;
}
function tableWrap(headers, rowsHtml) {
  return `<div class="ds-table-wrap"><div class="ds-table-scroll"><table class="ds-table">
      <thead><tr>${headers.map(h => `<th scope="col" tabindex="0" title="Sort by ${esc(h)}">${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${rowsHtml}</tbody></table></div>
    <div class="ds-pagination flex items-center justify-between gap-3 px-4 py-2 text-sm" style="color:var(--text-2)"></div></div>`;
}
function enhanceTables(root = document) {
  root.querySelectorAll('.ds-table').forEach(table => {
    if (table.dataset.enhanced) return;
    table.dataset.enhanced = '1';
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

// ----------------------------------------------------------------- dashboard
function renderDashboard() {
  const d = state.dashboard || {};
  const stats = d.stats || {};
  const kpis = [
    ['fa-graduation-cap', 'Total Students', num(d.totalStudents), `${num(d.activeStudents)} active`],
    ['fa-user-check', 'Students in Courses', num(d.activeEnrollments), `${num(stats.newRegistrationsThisMonth)} new this month`],
    ['fa-wallet', 'Collected This Month', money(d.monthlyRevenue), `${money(stats.todaysPayments)} today`],
    ['fa-scale-balanced', 'Outstanding Balance', money(d.outstandingBalance), `${money(stats.totalFeesExpected)} expected total`],
    ['fa-book-open', 'Active Courses', num(stats.activeCourses), `${num(stats.upcomingExams)} upcoming exams`],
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
            <td class="px-4 py-3 text-right">${s.id ? btn('View', `viewStudent(${num(s.id)})`) : ''}</td>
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
function renderStudents() {
  const term = ui.studentSearch.toLowerCase();
  const intakeName = (state.intakes || []).find(i => String(i.id) === String(ui.studentIntake))?.name || '';
  const courseNameFilter = (state.courses || []).find(c => String(c.id) === String(ui.studentCourse))?.name || '';
  const rows = state.students.filter(s => {
    const e = primaryEnrollmentForStudent(s);
    return (!ui.studentStatus || s.status === ui.studentStatus) &&
      (!ui.studentPayment || (s.paymentStatus || '') === ui.studentPayment) &&
      (!ui.studentBranch || String(s.branchId ?? '') === String(ui.studentBranch) ||
        (s.branchName || '') === branchNameById(ui.studentBranch)) &&
      (!ui.studentIntake || String(e?.intakeId ?? '') === String(ui.studentIntake) ||
        (s.latestIntake || e?.intakeName || '') === intakeName) &&
      (!ui.studentCourse || String(e?.courseId ?? '') === String(ui.studentCourse) ||
        (s.latestCourse || e?.courseName || '') === courseNameFilter) &&
      (!term || [s.fullName, s.studentId, s.phone, s.branchName, s.latestCourse,
        s.latestIntake, s.moduleName, s.classTimeLabel, s.primarySectionLabel,
        e?.courseName, e?.intakeName, e?.moduleName, enrollmentSectionLabel(e),
        e && !studentHasTime(s, e) ? 'no time assigned' : '']
        .join(' ').toLowerCase().includes(term));
  });
  ui.visibleEnrollmentIds = rows.map(s => primaryEnrollmentForStudent(s)?.id).filter(Boolean);
  ui.visibleNoTimeEnrollmentIds = rows
    .filter(s => { const e = primaryEnrollmentForStudent(s); return e && !studentHasTime(s, e); })
    .map(s => primaryEnrollmentForStudent(s).id);
  const filterSelect = (label, value, options, onchange) =>
    `<select aria-label="${label}" onchange="${onchange}" class="border border-slate-300 rounded-lg px-2 bg-white text-sm">
      ${options.map(([v, l]) => `<option value="${esc(v)}" ${String(value) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  return `<div class="toolbar">
      ${searchBox(ui.studentSearch, "ui.studentSearch=this.value;renderCurrentViewKeepFocus(this)", 'Search name, ID or phone…')}
      ${filterSelect('Status', ui.studentStatus, [['', 'Status'], ...['Active', 'Inactive', 'Suspended', 'Completed'].map(x => [x, x])],
        'ui.studentStatus=this.value;renderCurrentView()')}
      ${filterSelect('Course', ui.studentCourse, [['', 'Course'], ...state.courses.map(c => [c.id, titleCase(c.name)])],
        'ui.studentCourse=this.value;renderCurrentView()')}
      ${filterSelect('Intake', ui.studentIntake, [['', 'Intake'], ...state.intakes.map(i => [i.id, titleCase(i.name)])],
        'ui.studentIntake=this.value;ui.intakeScope=this.value;renderCurrentView()')}
      ${filterSelect('Payment status', ui.studentPayment, [['', 'Payment'], ...['Paid', 'Partial', 'Unpaid', 'Overdue'].map(x => [x, x])],
        'ui.studentPayment=this.value;renderCurrentView()')}
      ${filterSelect('Branch', ui.studentBranch, [['', 'Branch'], ...(state.branches || []).map(b => [b.id, titleCase(b.name)])],
        'ui.studentBranch=this.value;renderCurrentView()')}
      <span class="text-sm" style="color:var(--text-2)">${rows.length} of ${plural(state.students.length, 'student')}</span>
      <span class="spacer"></span>
      ${primaryBtn('Register student', 'openStudentForm()', 'fa-user-plus')}
    </div>
    ${filterChips([
      { label: 'Status', value: ui.studentStatus, clear: "ui.studentStatus='';renderCurrentView()" },
      { label: 'Course', value: courseNameFilter, clear: "ui.studentCourse='';renderCurrentView()" },
      { label: 'Intake', value: intakeName, clear: "ui.studentIntake='';ui.intakeScope='';renderCurrentView()" },
      { label: 'Payment', value: ui.studentPayment, clear: "ui.studentPayment='';renderCurrentView()" },
      { label: 'Branch', value: branchNameById(ui.studentBranch), clear: "ui.studentBranch='';renderCurrentView()" }
    ])}
    <details class="card" style="margin-bottom:16px">
      <summary class="font-semibold cursor-pointer">Bulk actions — move batch or assign class time
        <span class="text-sm font-normal" style="color:var(--text-2)">(${Object.keys(ui.enrollmentChecked).length} selected)</span></summary>
      <div class="flex flex-wrap items-end gap-3 mt-4">
        <label class="flex items-center gap-2 text-sm font-semibold" style="min-height:40px">
          <input type="checkbox" onchange="selectAllEnrollments(this.checked)" class="w-4 h-4 accent-emerald-600">
          Select all <span id="bulk-count" style="color:var(--text-3)">${Object.keys(ui.enrollmentChecked).length} selected</span></label>
        <div class="flex-1" style="min-width:200px">${field('Move selected to batch',
          comboInput('bulkTargetIntake', batchComboOptions(state.intakes), ui.bulkTargetIntake,
            { placeholder: 'Search target batch…', onchange: 'refreshBulkSections(this)' }))}</div>
        <div class="flex-1" style="min-width:220px">${field('Target section (optional)',
          `<span id="bulk-section-wrap">${bulkSectionOptions(ui.bulkTargetIntake, ui.bulkTargetSection)}</span>`)}</div>
        ${btn('Move selected', 'bulkMoveEnrollments()', 'secondary', 'fa-arrow-right-arrow-left')}
      </div>
      <div class="flex flex-wrap items-end gap-3 mt-4">
        <div class="flex-1" style="min-width:200px">${field('Assign class time to selected',
          comboInput('bulkAssignTimeSlotId', timeSlotComboOptions(), ui.bulkAssignTimeSlotId,
            { placeholder: 'Search time, e.g. 8:00 AM…', onchange: 'ui.bulkAssignTimeSlotId=this.value' }))}</div>
        ${btn('Assign time', 'bulkAssignTime()', 'secondary', 'fa-clock')}
        ${ui.visibleNoTimeEnrollmentIds.length
          ? btn(`Select ${ui.visibleNoTimeEnrollmentIds.length} with no time`, 'selectNoTimeEnrollments()', 'secondary') : ''}
      </div>
      <p class="text-xs mt-3" style="color:var(--text-3)">Payment history, stage balances and unpaid months move with each student.
        Students with no time assigned do not appear in Attendance.</p>
    </details>
    ${rows.length ? tableWrap(['', 'Student', 'Contact', 'Course & intake', 'Branch', 'Fees', 'Balance', 'Status', 'Payment', ''],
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
        const expected = num(s.totalFeesExpected || e?.totalExpectedAmount);
        const pct = info?.totalStages ? Math.round(num(info.paidStages) / num(info.totalStages) * 100)
          : expected > 0 ? Math.min(100, Math.round(paid / expected * 100)) : 0;
        const balance = num(s.remainingBalance ?? e?.remainingBalance);
        return `<tr onclick="viewStudent(${s.id})" style="cursor:pointer">
        <td onclick="event.stopPropagation()"><input type="checkbox" class="enrollment-check w-4 h-4 accent-emerald-600"
          ${e ? '' : 'disabled title="No course yet"'} ${e && ui.enrollmentChecked[e.id] ? 'checked' : ''}
          ${e ? `onchange="toggleEnrollmentCheck(${e.id}, this.checked)"` : ''}
          aria-label="Select ${esc(s.fullName)}"></td>
        <td class="nowrap"><span class="flex items-center gap-3"><span class="avatar" aria-hidden="true">${esc(initials(s.fullName))}</span>
          <span><span class="block font-semibold">${esc(titleCase(s.fullName))}</span>
          <span class="block text-xs mono" style="color:var(--text-3)">${esc(s.studentId)}${s.gender ? ' · ' + esc(s.gender) : ''}</span></span></span></td>
        <td class="nowrap">${esc(s.phone || '—')}</td>
        <td>${esc(titleCase(courseName) || '—')}${moduleName ? ` · ${esc(moduleName)}` : ''}
          <span class="block text-xs" style="color:var(--text-3)">${esc(titleCase(s.latestIntake || e?.intakeName || ''))}${timeSection ? ' · ' + esc(timeSection) : ''}</span>
          ${e && !hasTime ? noTimeBadge() : ''}</td>
        <td class="nowrap">${esc(titleCase(s.branchName || branchNameById(s.branchId) || '—'))}</td>
        <td class="num"><span class="nowrap">${money(paid)}${isDiplomaCourse(courseName) ? '' : ' / ' + money(expected)}</span>
          <span class="progress block mt-1"><span style="display:block;height:100%;width:${pct}%;background:var(--brand)"></span></span>
          ${info && (info.label || info.due !== null) ? `<span class="block text-xs mt-1" style="color:var(--text-2)">${esc(stageText(info))}</span>` : ''}</td>
        <td class="num">${balance > 0
          ? `<span class="font-semibold" style="color:var(--danger)">${money(balance)}</span>`
          : badge('Paid', 'success')}</td>
        <td>${statusBadge(s.status)}</td>
        <td>${statusBadge(s.paymentStatus || '—')}</td>
        <td class="num" onclick="event.stopPropagation()">${rowMenu([
          { label: 'View profile', icon: 'fa-eye', onclick: `viewStudent(${s.id})` },
          { label: 'Edit', icon: 'fa-pen', onclick: `openStudentForm(${s.id})` },
          { label: 'Transfer branch', icon: 'fa-arrow-right-arrow-left', onclick: `openTransferBranch(${s.id})` },
          isAdmin() ? { label: 'Delete', icon: 'fa-trash', danger: true, onclick: `deleteStudent(${s.id})` } : null
        ])}</td></tr>`;
      }).join(''))
    : emptyState('fa-graduation-cap', 'No students found', 'Register the first student or clear the filters.',
        `<div class="mt-4">${primaryBtn('Register student', 'openStudentForm()', 'fa-user-plus')}</div>`)}`;
}
function renderCurrentViewKeepFocus(input) {
  const pos = input.selectionStart;
  const placeholder = input.placeholder;
  renderCurrentView();
  const inputs = [...document.querySelectorAll('#main-view input')];
  const next = inputs.find(i => i.placeholder === placeholder) || inputs[0];
  if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch { /* non-text input */ } }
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
function firstPaymentFields(courseId) {
  return `
      ${field('First payment ($)', numberInput('firstPayment', firstPaymentDefault(courseId), 'min="0" step="0.01"'))}
      ${field('Payment method', selectInput('paymentMethod', FIRST_PAYMENT_METHODS, 'Cash'))}
      ${field('Discount ($)', numberInput('discount', 0, 'min="0" step="0.01"'))}`;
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
}
function moduleField(courseId, selectedModuleId = '') {
  const course = state.courses.find(c => c.id === num(courseId));
  if (!course?.modules?.length) return '';
  const selected = selectedModuleId || course.modules[0].id;
  return field('Component / Module *', comboInput('moduleId', moduleComboOptions(course), selected,
    { placeholder: 'Search component…', required: true }));
}
function studentTimeField(selected = '') {
  const options = timeSlotComboOptions();
  if (!options.length) {
    return field('Student time',
      '<p class="text-sm text-slate-500 py-2">No time slots yet — add them in Rooms &amp; Faculty.</p><input type="hidden" name="timeSlotId" value="">');
  }
  return field('Student time *', comboInput('timeSlotId', options, selected,
    { placeholder: 'Search time, e.g. 8:00 AM…', required: true }),
    'The class section is found or created from the course, component, batch, branch and this time.');
}
function refreshCourseModules(form, wrapId) {
  const courseId = form.querySelector('[name="courseId"]').value;
  const wrap = document.getElementById(wrapId);
  if (wrap) wrap.innerHTML = moduleField(courseId);
}
function refreshStudentCourse(form) {
  refreshCourseModules(form, 'student-module-wrap');
  refreshFirstPayment(form);
}
function openStudentForm(studentId = null, preset = {}) {
  const s = studentId ? state.students.find(x => x.id === studentId) : null;
  const user = currentUser();
  const branchLocked = !!(user.branchId && !isSuperAdmin());
  const branchValue = s?.branchId ?? (branchLocked ? user.branchId : '');
  const courseId = state.courses.find(c => c.isActive)?.id || '';
  const sortedIntakes = [...state.intakes].sort((a, b) =>
    (b.registrationOpen ? 1 : 0) - (a.registrationOpen ? 1 : 0));
  const intakeId = preset.intakeId || sortedIntakes.find(i => i.registrationOpen)?.id || sortedIntakes[0]?.id || '';
  openModal(modalShell(s ? 'Edit Student' : 'Register Student', `
    <form id="student-form" class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      ${field('Full name *', textInput('fullName', s?.fullName || '', 'required maxlength="120"'))}
      ${field('Student ID (optional)', textInput('studentId', s?.studentId || '', 'maxlength="30" placeholder="Auto-generated if blank"'))}
      ${field('Gender', selectInput('gender', ['Male', 'Female'], s?.gender || 'Male'))}
      ${field('Phone', textInput('phone', s?.phone || '', 'maxlength="30" inputmode="tel"'))}
      ${field('Branch *', selectInput('branchId',
        [{ value: '', label: 'Select branch…' }, ...branchOptions(null)], branchValue,
        (s || branchLocked) ? 'required disabled' : 'required'),
        s ? 'Use Transfer Branch on the student profile to move branches.' : (branchLocked ? 'Your branch.' : ''))}
      ${s ? '' : `
      ${field('Course *', comboInput('courseId',
        courseComboOptions(state.courses.filter(c => c.isActive), true), courseId,
        { placeholder: 'Search course…', required: true, onchange: 'refreshStudentCourse(this.form)' }))}
      <div id="student-module-wrap" class="contents">${moduleField(courseId)}</div>
      ${field('Batch *', comboInput('intakeId', batchComboOptions(sortedIntakes), intakeId,
        { placeholder: 'Search batch…', required: true }))}
      ${studentTimeField()}
      ${firstPaymentFields(courseId)}`}
      <div class="sm:col-span-2 flex gap-3 justify-end">${formButtons(s ? 'Save Changes' : 'Register & Enroll')}</div>
    </form>`));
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
        tuitionFee: num(course?.defaultFee ?? 0),
        certificateFee: 0, // certificate is a fee-structure stage (Diploma Certificate Fee)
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
  const s = state.students.find(x => x.id === studentId);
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

async function viewStudent(studentId) {
  openModal(modalShell('Student Profile', '<p class="text-sm text-slate-500">Loading profile…</p>'), true);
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
  const summaryCards = hasDiploma
    ? [['Current stage', primaryInfo?.label || primary?.moduleName || s.moduleName || '—'],
       ['Current stage due', primaryInfo && primaryInfo.due !== null ? money(primaryInfo.due) : '—'],
       ['Stages paid', primaryInfo?.totalStages
          ? `${num(primaryInfo.paidStages)} / ${num(primaryInfo.totalStages)}` : '—'],
       ['Paid so far', money(fin.totalPaid)]]
    : [['Expected', money(fin.totalExpected)], ['Paid', money(fin.totalPaid)],
       ['Balance', money(fin.remainingBalance)], ['Payment status', fin.status || s.paymentStatus || '—']];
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
        const stageCell = diploma
          ? (info ? esc(stageText(info)) : '—')
          : `${money(e.totalPaid)} / ${money(e.totalExpectedAmount)}<span class="block text-xs text-slate-400">balance ${money(e.remainingBalance)}</span>`;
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
          ${num(e.remainingBalance) > 0 ? btn('Pay', `openPaymentForm({enrollmentId:${e.id}})`, 'green') : ''}
          ${btn('Edit', `openEnrollmentForm({enrollmentId:${e.id}})`)}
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
                  { placeholder: 'Search time, e.g. 8:00 AM…',
                    onchange: `ui.profileAssignTime[${e.id}]=this.value` })
              : '<p class="text-sm text-slate-500">No time slots yet — add them in Rooms &amp; Faculty.</p>'}
          </div>
          ${slots.length ? `<button type="button" onclick="assignTimeToEnrollment(${e.id}, ${s.id}, ${e.moduleId ? num(e.moduleId) : 0})"
            class="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow">
            <i class="fa-solid fa-clock"></i> Assign time</button>` : ''}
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
            : (ledger.currentMonthOutstanding !== undefined && ledger.currentMonthOutstanding !== null
              ? `<span class="font-normal text-slate-500">· current month outstanding <strong class="text-rose-600">${money(ledger.currentMonthOutstanding)}</strong></span>` : '')}</p>
        ${(ledger.missingMonths || []).length ? `<div class="mb-2 flex flex-wrap items-center gap-2"><span class="text-xs font-bold text-rose-700">Missing:</span>${missingChips(ledger.missingMonths)}</div>` : ''}
        ${months.length ? tableWrap(['Stage', 'Expected', 'Paid', 'Balance', 'Status'],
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
        <td class="px-4 py-3 text-right">${btn('Receipt', `showReceiptModal('${esc(p.receiptNumber)}')`)}</td></tr>`).join(''))
      : '<p class="text-sm text-slate-500 mb-4">No payments yet.</p>'}
    <h4 class="font-semibold text-slate-900 mt-6 mb-3">Exam Results</h4>
    ${exams.length ? tableWrap(['Exam', 'Course', 'Module', 'Marks', 'Percentage', 'Grade', 'Result'],
      exams.map(r => `<tr><td class="px-4 py-3 font-bold">${esc(r.examTitle)}</td>
        <td class="px-4 py-3">${esc(r.courseName || '—')}</td>
        <td class="px-4 py-3">${esc(r.moduleName || '—')}</td>
        <td class="px-4 py-3">${num(r.marksObtained)} / ${num(r.maxMarks)}</td>
        <td class="px-4 py-3">${num(r.percentage).toFixed(2)}%</td>
        <td class="px-4 py-3 font-semibold">${esc(r.grade)}</td>
        <td class="px-4 py-3">${statusBadge(r.isPass ? 'Passed' : 'Failed')}</td></tr>`).join(''))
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
  const s = state.students.find(x => x.id === studentId) || {};
  const targets = branchOptions(null).filter(o => num(o.value) !== num(s.branchId));
  openModal(modalShell('Transfer Branch', `
    <form id="transfer-form" class="space-y-4">
      <p class="text-sm text-slate-600">Move <strong>${esc(s.fullName || 'this student')}</strong>${s.branchName ? ` from <strong>${esc(s.branchName)}</strong>` : ''} to another branch.
      Course, time, payment history, balances and unpaid stages are preserved.</p>
      ${field('Target branch *', selectInput('toBranchId',
        [{ value: '', label: 'Select branch…' }, ...targets], '', 'required'))}
      ${field('Notes', `<textarea name="notes" rows="2" class="${inputCls}" maxlength="2000"></textarea>`)}
      <div class="flex gap-3 justify-end">${formButtons('Transfer Student')}</div>
    </form>`));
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
    { placeholder: 'Search target section…', onchange: 'ui.bulkTargetSection=this.value' });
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
  document.querySelectorAll('.enrollment-check').forEach(cb => { if (!cb.disabled) cb.checked = checked; });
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
          <td class="px-4 py-3 font-semibold ${num(m.currentStageDue ?? m.currentMonthOutstanding) > 0 ? 'text-rose-600' : 'text-emerald-700'}">${m.currentStageLabel ? `<span class="block text-xs font-semibold text-slate-500">${esc(m.currentStageLabel)}</span>` : ''}${money(m.currentStageDue ?? m.currentMonthOutstanding)}</td>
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
  document.querySelectorAll('.enrollment-check').forEach(cb => {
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
}
function openEnrollmentForm(preset = {}) {
  const existing = preset.enrollmentId ? state.enrollments.find(e => e.id === preset.enrollmentId) : null;
  const studentId = existing?.studentId || preset.studentId || '';
  const courseId = existing?.courseId || preset.courseId || state.courses.find(c => c.isActive)?.id || '';
  const intakeId = existing?.intakeId || preset.intakeId || state.intakes.find(i => i.registrationOpen)?.id || '';
  const course = state.courses.find(c => c.id === num(courseId));
  const students = state.students.filter(s => s.status === 'Active' || s.id === num(studentId));
  openModal(modalShell(existing ? 'Edit Study Details' : 'Enroll in Course', `
    <form id="enrollment-form" class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div class="sm:col-span-2">${field('Student *', comboInput('studentId',
        studentComboOptions(students), studentId,
        { placeholder: 'Search student ID, name or phone…', required: true }))}</div>
      ${field('Course *', comboInput('courseId',
        courseComboOptions(state.courses.filter(c => c.isActive || c.id === num(courseId)), true), courseId,
        { placeholder: 'Search course…', required: true, onchange: 'refreshEnrollmentCourse(this.form)' }))}
      <div id="enrollment-module-wrap" class="contents">${moduleField(courseId, existing?.moduleId || '')}</div>
      ${field('Batch *', comboInput('intakeId', batchComboOptions(state.intakes), intakeId,
        { placeholder: 'Search batch…', required: true }))}
      ${studentTimeField(existing?.timeSlotId || '')}
      ${field('Schedule type', selectInput('scheduleType', ['Normal', 'Weekend'],
        existing?.scheduleType || (course?.defaultScheduleType === 'Weekend' ? 'Weekend' : 'Normal')))}
      ${field('Start date', dateInput('startDate', existing?.startDate || todayInput()))}
      ${existing
        ? field('Discount ($)', numberInput('discount', existing?.discount ?? 0, 'min="0" step="0.01"'))
        : firstPaymentFields(courseId)}
      <div class="sm:col-span-2 flex gap-3 justify-end">${formButtons(existing ? 'Save Changes' : 'Enroll Student')}</div>
    </form>`));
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
      tuitionFee: existing ? num(existing.tuitionFee) : num(chosenCourse?.defaultFee ?? 0),
      certificateFee: 0, // certificate is a fee-structure stage (Diploma Certificate Fee)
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
// so Admin can still edit/delete each one.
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
      isAdmin() ? primaryBtn('Add section', 'openSectionForm()', 'fa-plus') : '') + `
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
          ${btn('Students', `viewSectionStudents('${ids}')`)}
          ${group.enrolledCount === 0 ? btn('Assign student times', "navigate('students')", 'amber', 'fa-clock') : ''}
          ${!merged && isAdmin() ? btn('Add Schedule', `openScheduleForm(${sec.id})`, 'dark', 'fa-calendar-plus') : ''}
          ${!merged && isAdmin() ? btn('Edit', `openSectionForm(${sec.id})`) : ''}
          ${!merged && isAdmin() ? btn('Delete', `deleteSection(${sec.id})`, 'red') : ''}
        </div>
        ${merged ? `<div class="mt-4 pt-3 border-t border-slate-100 space-y-1.5">
          <p class="text-xs font-bold text-slate-400 uppercase tracking-wide">Sections in this class time</p>
          ${group.sections.map(x => `<div class="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span class="font-semibold text-slate-600">${esc(x.sectionName)}
              <span class="text-xs text-slate-400">· ${num(x.enrolledCount ?? x.studentCount)} students</span></span>
            ${isAdmin() ? `<span class="flex gap-1.5">
              ${btn('Add Schedule', `openScheduleForm(${x.id})`)}
              ${btn('Edit', `openSectionForm(${x.id})`)}
              ${rowMenu([{ label: 'Delete', icon: 'fa-trash', danger: true, onclick: `deleteSection(${x.id})` }])}</span>` : ''}
          </div>`).join('')}
        </div>` : ''}
      </section>`;
      }).join('')}</div>`
    : emptyState('fa-presentation', term ? 'No class sections match your search' : 'No class sections yet',
        term ? 'Clear the search to see every class time.' : 'Assign a student a class time from Students and their section is created here automatically.',
        isAdmin() && !term ? `<div class="mt-4">${primaryBtn('Add section', 'openSectionForm()', 'fa-plus')}</div>` : '')}`;
}

function openSectionForm(sectionId = null) {
  const s = sectionId ? state.sections.find(x => x.id === sectionId) : null;
  const courseId = s?.courseId || state.courses.find(c => c.isActive)?.id || '';
  const modules = state.courses.find(c => c.id === num(courseId))?.modules || [];
  openModal(modalShell(s ? 'Edit Class Section' : 'Add Class Section', `
    <form id="section-form" class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      ${field('Section name *', textInput('sectionName', s?.sectionName || '', 'required maxlength="80" placeholder="Section A"'))}
      ${field('Course *', comboInput('courseId',
        courseComboOptions(state.courses.filter(c => c.isActive || c.id === num(courseId))), courseId,
        { placeholder: 'Search course…', required: true, onchange: 'refreshSectionModules(this.form)' }))}
      ${field('Component / Module', `<span id="section-module-wrap">${sectionModuleCombo(modules, s?.moduleId || '')}</span>`)}
      ${field('Batch *', comboInput('intakeId', batchComboOptions(state.intakes), s?.intakeId || '',
        { placeholder: 'Search batch…', required: true }))}
      ${field('Max capacity *', numberInput('maxCapacity', s?.maxCapacity ?? 30, 'required min="1" max="10000"'))}
      ${field('Room', comboInput('roomId',
        [{ value: '', label: 'No default room' },
         ...roomComboOptions(state.rooms.filter(r => r.status === 'Available' || r.id === s?.roomId))],
        s?.roomId || '', { placeholder: 'Search room…' }))}
      ${field('Instructor', comboInput('instructorId',
        [{ value: '', label: 'No default instructor' },
         ...instructorComboOptions(state.instructors.filter(i => i.status === 'Active' || i.id === s?.instructorId))],
        s?.instructorId || '', { placeholder: 'Search instructor…' }))}
      ${field('Status *', selectInput('status', ['Active', 'Inactive', 'Completed', 'Cancelled'], s?.status || 'Active', 'required'))}
      ${field('Branch', selectInput('branchId', branchOptions('Shared / all branches'), s?.branchId ?? ''))}
      <div class="sm:col-span-2 flex gap-3 justify-end">${formButtons(s ? 'Save Changes' : 'Create Section')}</div>
    </form>`));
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
function sectionModuleCombo(modules, selected = '') {
  return comboInput('moduleId',
    [{ value: '', label: 'Whole course' },
     ...(modules || []).map(m => ({ value: m.id, label: m.name,
       sub: m.sequenceOrder ? `Component ${num(m.sequenceOrder)}` : '' }))],
    selected, { placeholder: 'Search component…' });
}
function refreshSectionModules(form) {
  const course = state.courses.find(c => c.id === num(form.querySelector('[name="courseId"]').value));
  document.getElementById('section-module-wrap').innerHTML = sectionModuleCombo(course?.modules || []);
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
    <form id="schedule-form" class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <p class="sm:col-span-2 text-sm text-slate-600">${esc(sectionDisplayLabel(section, true) || section?.sectionName || '')}</p>
      ${field('Day *', selectInput('dayOfWeek', DAYS, schedule?.dayOfWeek || 'Saturday', 'required'))}
      ${field('Time slot *', comboInput('timeSlotId', timeSlotComboOptions(),
        schedule?.timeSlotId || '', { placeholder: 'Search time…', required: true }))}
      ${field('Room', comboInput('roomId',
        [{ value: '', label: `Section default (${section?.roomName || 'none'})` },
         ...roomComboOptions(state.rooms.filter(r => r.status === 'Available'))],
        schedule && schedule.roomId !== section?.roomId ? schedule.roomId : '',
        { placeholder: 'Search room…' }))}
      ${field('Instructor', comboInput('instructorId',
        [{ value: '', label: `Section default (${section?.instructorName || 'none'})` },
         ...instructorComboOptions(state.instructors.filter(i => i.status === 'Active'))],
        schedule && schedule.instructorId !== section?.instructorId ? schedule.instructorId : '',
        { placeholder: 'Search instructor…' }))}
      <div class="sm:col-span-2 flex gap-3 justify-end">${formButtons(schedule ? 'Save Schedule' : 'Add Schedule')}</div>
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
      isAdmin() ? btn('Manage Sections', "navigate('classes')", 'dark', 'fa-presentation') : '') + `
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
    <div class="toolbar" style="margin-bottom:8px">
      <div class="seg" role="group" aria-label="Attendance view">
        ${[['roster', 'Roster'], ['sheet', 'Sheet']].map(([view, label]) =>
          `<button type="button" aria-pressed="${ui.attendanceView === view}" class="seg-p"
            onclick="attendanceSetView('${view}')">${label}</button>`).join('')}
      </div>
      ${ui.attendanceView === 'sheet' ? `<div class="seg" role="group" aria-label="Sheet range">
        ${['week', 'month'].map(mode => `<button type="button" aria-pressed="${ui.attendanceMode === mode}" class="seg-p"
          onclick="attendanceSetMode('${mode}')">${mode === 'week' ? 'Week' : 'Month'}</button>`).join('')}
      </div>` : ''}
      <button type="button" class="btn btn-secondary" aria-label="Previous" onclick="attendanceShift(-1)"><i class="fa-solid fa-chevron-left"></i></button>
      <button type="button" class="btn btn-secondary" onclick="attendanceGoToday()">Today</button>
      <button type="button" class="btn btn-secondary" aria-label="Next" onclick="attendanceShift(1)"><i class="fa-solid fa-chevron-right"></i></button>
      <strong>${esc(ui.attendanceView === 'roster' ? friendlyDate(date) : range.label)}</strong>
      <input type="date" value="${esc(date)}" aria-label="Jump to date"
        onchange="attendanceJumpToDate(this.value)" class="${inputCls}" style="width:auto">
    </div>
    <div class="chip-row" role="group" aria-label="Class section">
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
    <section class="bg-white rounded-2xl border border-slate-200 p-4 md:p-5">
      <div class="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div class="min-w-0">
          <h4 class="font-semibold text-slate-900">${esc(sectionDisplayLabel(section, true) || section.sectionName || 'Class')}</h4>
          <p id="attendance-summary" class="text-sm text-slate-500 mt-1"></p>
        </div>
        <div class="flex flex-wrap gap-2">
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
  box.innerHTML = `<section class="card" style="padding:0;overflow:hidden">
    <div style="padding:16px 16px 8px" class="flex flex-wrap items-center gap-3">
      <div class="min-w-0"><h2 class="font-semibold" style="font-size:16px;line-height:24px">${esc(sectionDisplayLabel(section, true) || 'Class')}</h2>
      <p class="text-sm" style="color:var(--text-2)">${plural(students.length, 'student')} · ${esc(friendlyDate(date))} · everyone starts Present, tap only exceptions</p></div>
      <span class="spacer" style="flex:1"></span>
      ${btn('Mark all present', 'markAllPresentRoster()', 'secondary', 'fa-check-double')}
    </div>
    <div>${students.map(student => {
      const status = rosterStatus(student.studentId, date);
      return `<div class="flex flex-wrap items-center gap-3" style="padding:10px 16px;border-top:1px solid #f1f5f9">
        <span class="avatar" aria-hidden="true">${esc(initials(student.studentName))}</span>
        <span class="min-w-0" style="flex:1;min-width:160px"><span class="block font-semibold truncate">${esc(titleCase(student.studentName || '—'))}</span>
        <span class="block text-xs mono" style="color:var(--text-3)">${esc(student.studentCode || '')}</span></span>
        <span class="seg" role="group" aria-label="Attendance for ${esc(student.studentName)}">
          ${[['Present', 'seg-p'], ['Late', 'seg-l'], ['Absent', 'seg-a'], ['Excused', 'seg-e']].map(([label, cls]) =>
            `<button type="button" class="${cls}" aria-pressed="${status === label}"
              onclick="rosterSetStatus(${num(student.studentId)}, '${label}')">${label}</button>`).join('')}
        </span></div>`;
    }).join('')}</div>
    <div class="sticky-save"><span id="attendance-summary" class="text-sm font-semibold"></span>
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
        <span><i class="fa-solid fa-dollar-sign"></i> ${isDiplomaCourse(c.name) ? '$15.00 / stage' : money(c.defaultFee)}</span>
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
        ${isAdmin() ? btn('Edit', `openCourseForm(${c.id})`, 'secondary') : ''}
        ${isAdmin() ? rowMenu([{ label: 'Delete course', icon: 'fa-trash', danger: true, onclick: `deleteCourse(${c.id})` }]) : ''}
      </div>
    </section>`;
  return `<div class="toolbar">
      ${searchBox(ui.courseSearch, "ui.courseSearch=this.value;renderCurrentViewKeepFocus(this)", 'Search courses…')}
      <span class="text-sm" style="color:var(--text-2)">${plural(state.courses.length, 'course')} in ${plural(state.categories.length, 'category', 'categories')}</span>
      <span class="spacer"></span>
      ${isAdmin() ? btn('Add category', 'openCategoryForm()', 'secondary', 'fa-layer-group') : ''}
      ${isAdmin() ? primaryBtn('Add course', 'openCourseForm()', 'fa-plus') : ''}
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
          ${isAdmin() ? rowMenu([
            { label: 'Edit category', icon: 'fa-pen', onclick: `openCategoryForm(${cat.id})` },
            { label: 'Delete category', icon: 'fa-trash', danger: true, onclick: `deleteCategory(${cat.id})` }]) : ''}
        </div>
        ${inCat.length ? `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">${inCat.map(courseCard).join('')}</div>`
          : '<p class="text-sm" style="color:var(--text-2)">No courses in this category yet.</p>'}
      </section>`;
    }).join('')}
    ${courses.length ? '' : emptyState('fa-book-open', 'No courses found', 'Add a course or clear the search.',
      isAdmin() ? `<div class="mt-4">${primaryBtn('Add course', 'openCourseForm()', 'fa-plus')}</div>` : '')}`;
}

function openCategoryForm(categoryId = null) {
  const cat = categoryId ? state.categories.find(c => c.id === categoryId) : null;
  openModal(modalShell(cat ? 'Edit Category' : 'Add Category', `
    <form id="category-form" class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      ${field('Name *', textInput('name', cat?.name || '', 'required maxlength="100"'))}
      ${field('Code *', textInput('code', cat?.code || '', 'required maxlength="30"'))}
      ${field('Default days', textInput('defaultDays', cat?.defaultDays || 'Saturday to Wednesday', 'maxlength="100"'))}
      ${field('Exams', selectInput('hasExams', [{ value: 'true', label: 'Has exams' }, { value: 'false', label: 'No exams' }],
        String(cat?.hasExams ?? true)))}
      <div class="sm:col-span-2">${field('Description',
        `<textarea name="description" rows="3" class="${inputCls}" maxlength="500">${esc(cat?.description || '')}</textarea>`)}</div>
      <div class="sm:col-span-2 flex gap-3 justify-end">${formButtons(cat ? 'Save Changes' : 'Add Category')}</div>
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

function openCourseForm(courseId = null) {
  const c = courseId ? state.courses.find(x => x.id === courseId) : null;
  openModal(modalShell(c ? 'Edit Course' : 'Add Course', `
    <form id="course-form" class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      ${field('Course name *', textInput('name', c?.name || '', 'required maxlength="120"'))}
      ${field('Code', textInput('code', c?.code || '', 'maxlength="30" placeholder="Auto-generated if blank"'))}
      ${field('Category *', comboInput('categoryId',
        state.categories.map(cat => ({ value: cat.id, label: cat.name, sub: cat.code || '' })),
        c?.categoryId || '', { placeholder: 'Search category…', required: true }))}
      ${field('Duration (months) *', numberInput('durationMonths', c?.durationMonths ?? 2, 'required min="1" max="60"'))}
      ${field('Default fee ($) *', numberInput('defaultFee', c?.defaultFee ?? 15, 'required min="0" step="0.01"'))}
      ${field('Schedule type', selectInput('defaultScheduleType', ['Normal', 'Weekend', 'Both'], c?.defaultScheduleType || 'Normal'))}
      ${field('Exams', selectInput('hasExams', [{ value: 'true', label: 'Has exams' }, { value: 'false', label: 'No exams' }],
        String(c?.hasExams ?? true)), 'Categories without exams always disable exams.')}
      ${field('Certificate', selectInput('certificateRequired',
        [{ value: 'true', label: 'Certificate required' }, { value: 'false', label: 'No certificate' }],
        String(c?.certificateRequired ?? true)))}
      ${field('Status', selectInput('isActive', [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }],
        String(c?.isActive ?? true)))}
      ${field('Branch', selectInput('branchId', branchOptions('Shared / all branches'), c?.branchId ?? ''))}
      <div class="sm:col-span-2">${field('Description',
        `<textarea name="description" rows="3" class="${inputCls}" maxlength="2000">${esc(c?.description || '')}</textarea>`)}</div>
      <div class="sm:col-span-2 flex gap-3 justify-end">${formButtons(c ? 'Save Changes' : 'Add Course')}</div>
    </form>`));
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
      ${isAdmin() ? primaryBtn('New intake', 'openIntakeForm()', 'fa-calendar-plus') : ''}
    </div>
    <div class="tabs" role="tablist" aria-label="Intake year">
      ${years.map(y => `<button type="button" role="tab" aria-selected="${String(y) === year}" class="tab"
        onclick="ui.intakeYear='${y}';renderCurrentView()">${y}</button>`).join('')}
    </div>
    ${rows.length ? `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      ${rows.map(i => {
        const expected = num(i.totalFeesExpected), collected = num(i.totalFeesCollected);
        const pct = expected > 0 ? Math.min(100, Math.round(collected / expected * 100)) : 0;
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
        ${num(i.totalStudentsEnrolled) > 0 ? `<p class="text-sm mt-3" style="color:var(--text-2)">
          ${plural(num(i.totalStudentsEnrolled), 'student')} · ${num(i.activeStudents)} active · ${plural(num(i.totalSectionsCount), 'section')}</p>` : ''}
        ${expected > 0 ? `<p class="text-sm mt-3">Collected <strong style="color:var(--success)">${money(collected)}</strong>
          of ${money(expected)} · balance <strong>${money(i.remainingBalance)}</strong></p>
          <div class="progress mt-2"><div style="width:${pct}%"></div></div>` : ''}
        <div class="flex items-center gap-2" style="margin-top:auto;padding-top:16px">
          ${btn('Enroll student', `openStudentForm(null, {intakeId:${i.id}})`, 'secondary')}
          ${isAdmin() ? btn('Edit', `openIntakeForm(${i.id})`, 'secondary') : ''}
          ${isAdmin() ? rowMenu([{ label: 'Delete intake', icon: 'fa-trash', danger: true, onclick: `deleteIntake(${i.id})` }]) : ''}
        </div>
      </section>`; }).join('')}</div>`
    : emptyState('fa-calendar-range', `No intakes in ${year}`, 'Create an intake batch for this year.',
        isAdmin() ? `<div class="mt-4">${primaryBtn('New intake', 'openIntakeForm()', 'fa-calendar-plus')}</div>` : '')}`;
}

function openIntakeForm(intakeId = null) {
  const i = intakeId ? state.intakes.find(x => x.id === intakeId) : null;
  const now = new Date();
  const defaultStart = i?.startDate || new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const defaultEnd = i?.endDate || new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString();
  openModal(modalShell(i ? 'Edit Intake' : 'New Intake', `
    <form id="intake-form" class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      ${field('Name *', textInput('name', i?.name || '', 'required maxlength="100" placeholder="January 2027 Batch"'))}
      ${field('Code', textInput('code', i?.code || '', 'maxlength="40" placeholder="Auto-generated if blank"'))}
      ${field('Start date *', dateInput('startDate', defaultStart, 'required'))}
      ${field('End date *', dateInput('endDate', defaultEnd, 'required'))}
      ${field('Registration', selectInput('registrationOpen',
        [{ value: 'true', label: 'Open' }, { value: 'false', label: 'Closed' }], String(i?.registrationOpen ?? true)))}
      ${field('Branch', selectInput('branchId', branchOptions('Shared / all branches'), i?.branchId ?? ''))}
      <div class="sm:col-span-2">${field('Notes',
        `<textarea name="notes" rows="2" class="${inputCls}" maxlength="2000">${esc(i?.notes || '')}</textarea>`)}</div>
      <div class="sm:col-span-2 flex gap-3 justify-end">${formButtons(i ? 'Save Changes' : 'Create Intake')}</div>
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
  if (ui.monthlyCourse) params.set('courseId', ui.monthlyCourse);
  if (ui.monthlyIntake) params.set('intakeId', ui.monthlyIntake);
  if (ui.monthlyMonth) params.set('month', ui.monthlyMonth);
  if (ui.monthlyMissingOnly) params.set('missingOnly', 'true');
  try {
    const data = await api('/api/payments/monthly' + (params.toString() ? '?' + params.toString() : ''));
    if (seq !== monthlySeq || currentView() !== 'payments') return;
    state.monthlyLedgers = Array.isArray(data) ? data : (data?.ledgers || data?.items || []);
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
    (!ui.monthlyCourse || num(l.courseId) === num(ui.monthlyCourse)) &&
    (!ui.monthlyIntake || num(l.intakeId) === num(ui.monthlyIntake)) &&
    (!ui.monthlyMissingOnly || (l.missingMonths || []).length > 0) &&
    (!ui.monthlyMonth || (l.months || []).some(m => String(m.month || '').startsWith(ui.monthlyMonth)) ||
      (l.missingMonths || []).some(m => String(m.month || '').startsWith(ui.monthlyMonth))));
}
function renderMonthlyResults() {
  const box = document.getElementById('monthly-results');
  if (!box) return;
  const rows = filteredMonthlyLedgers();
  box.innerHTML = rows.length ? tableWrap(
    ['Student', 'Course / Batch', 'Branch', 'Current Stage', 'Current Stage Due', 'Stages Paid', 'Paid', 'Payment Status', 'Missing Stages', ''],
    rows.map(l => {
      const diploma = isDiplomaCourse(l.courseName);
      const info = stageInfo(l, l.courseId, l.totalPaid);
      const stageLabel = info?.label || l.currentStageLabel || '—';
      const stageDue = info && info.due !== null ? info.due : l.currentMonthOutstanding;
      return `<tr class="hover:bg-slate-50">
      <td class="px-4 py-3"><span class="font-bold text-slate-900">${esc(l.studentName || '—')}</span>
        <span class="block text-xs text-slate-400 font-mono">${esc(l.studentCode || '')}${l.studentPhone ? ' · ' + esc(l.studentPhone) : ''}</span></td>
      <td class="px-4 py-3">${esc(l.courseName || '—')}<span class="block text-xs text-slate-400">${esc([l.moduleName, l.intakeName, l.primarySectionLabel || l.classTimeLabel].filter(Boolean).join(' · '))}</span></td>
      <td class="px-4 py-3">${esc(l.branchName || '—')}</td>
      <td class="px-4 py-3 font-semibold">${esc(stageLabel)}${/certificate/i.test(stageLabel) ? ' ' + badge('Certificate', 'amber') : ''}</td>
      <td class="px-4 py-3 font-semibold ${num(stageDue) > 0 ? 'text-rose-600' : 'text-emerald-700'}">${money(stageDue)}</td>
      <td class="px-4 py-3">${info?.totalStages ? `${num(info.paidStages)} / ${num(info.totalStages)}` : '—'}</td>
      <td class="px-4 py-3 whitespace-nowrap">${diploma
        ? `<span class="text-emerald-700 font-bold">${money(l.totalPaid)}</span>`
        : `${money(l.totalExpected)} / <span class="text-emerald-700 font-bold">${money(l.totalPaid)}</span> / <span class="font-semibold ${num(l.remainingBalance) > 0 ? 'text-rose-600' : 'text-emerald-700'}">${money(l.remainingBalance)}</span>`}</td>
      <td class="px-4 py-3">${statusBadge(l.paymentStatus || '—')}</td>
      <td class="px-4 py-3">${missingChips(l.missingMonths)}</td>
      <td class="px-4 py-3 text-right">${num(l.remainingBalance) > 0 && l.enrollmentId ? btn('Pay', `openPaymentForm({enrollmentId:${num(l.enrollmentId)}})`, 'green') : ''}</td>
    </tr>`;
    }).join(''))
    : emptyState('fa-wallet', 'No payment records match', 'Clear a filter or choose another month.');
  enhanceTables(box);
}
function renderPayments() {
  if (!ui.monthlyMonth) ui.monthlyMonth = todayInput().slice(0, 7);
  const term = ui.paymentSearch.toLowerCase();
  const rows = state.payments.filter(p =>
    (!ui.paymentMethod || p.paymentMethod === ui.paymentMethod) &&
    (!ui.paymentCourse || num(p.courseId) === num(ui.paymentCourse) ||
      p.courseName === state.courses.find(c => c.id === num(ui.paymentCourse))?.name) &&
    (!ui.paymentIntake || num(p.intakeId) === num(ui.paymentIntake) ||
      p.intakeName === state.intakes.find(i => i.id === num(ui.paymentIntake))?.name) &&
    (!ui.paymentFrom || String(p.paymentDate || '').slice(0, 10) >= ui.paymentFrom) &&
    (!ui.paymentTo || String(p.paymentDate || '').slice(0, 10) <= ui.paymentTo) &&
    (!term || [p.receiptNumber, p.studentName, p.studentCode, p.studentPhone, p.courseName, p.branchName, p.feeMonth]
      .join(' ').toLowerCase().includes(term)));
  const thisMonth = todayInput().slice(0, 7);
  const collectedMonth = state.payments
    .filter(p => !p.isVoided && String(p.paymentDate || '').startsWith(thisMonth))
    .reduce((sum, p) => sum + num(p.amount), 0);
  const outstanding = (state.enrollments || [])
    .filter(e => ['Active', 'Suspended'].includes(e.status))
    .reduce((sum, e) => sum + Math.max(0, num(e.remainingBalance)), 0);
  const voided = state.payments.filter(p => p.isVoided).length;
  const summary = [['Collected this month', money(collectedMonth)], ['Outstanding', money(outstanding)],
    ['Payments', num(state.payments.length)], ['Voided', voided]];
  const tabs = `<div class="tabs" role="tablist" aria-label="Payments views">
    ${[['ledger', 'Ledger'], ['monthly', 'Monthly tracking']].map(([tab, label]) =>
      `<button type="button" role="tab" aria-selected="${ui.paymentTab === tab}" class="tab"
        onclick="ui.paymentTab='${tab}';renderCurrentView()">${label}</button>`).join('')}
    <span style="flex:1"></span>${primaryBtn('Record payment', 'openPaymentForm()', 'fa-dollar-sign')}</div>`;
  const summaryStrip = `<div class="card flex flex-wrap gap-6" style="margin-bottom:16px;padding:12px 16px">
    ${summary.map(([label, value]) => `<span><span class="block text-xs font-semibold uppercase" style="color:var(--text-3)">${label}</span>
      <span class="block font-semibold" style="font-size:16px">${esc(value)}</span></span>`).join('')}</div>`;
  if (ui.paymentTab === 'monthly') {
    return tabs + summaryStrip + `
    <div class="toolbar">
      ${searchBox(ui.monthlySearch, "ui.monthlySearch=this.value;loadMonthlyLedgers()", 'Search ID, name or phone…')}
      <div style="min-width:200px">${comboInput('monthlyCourse',
        [{ value: '', label: 'All courses' }, ...courseComboOptions(state.courses)], ui.monthlyCourse,
        { placeholder: 'Course…', onchange: 'ui.monthlyCourse=this.value;loadMonthlyLedgers()' })}</div>
      <div style="min-width:200px">${comboInput('monthlyIntake',
        [{ value: '', label: 'All batches' }, ...batchComboOptions(state.intakes)], ui.monthlyIntake,
        { placeholder: 'Batch…', onchange: 'ui.monthlyIntake=this.value;ui.intakeScope=this.value;loadMonthlyLedgers()' })}</div>
      <input type="month" value="${esc(ui.monthlyMonth)}" aria-label="Month"
        onchange="ui.monthlyMonth=this.value;loadMonthlyLedgers()" class="${inputCls}" style="width:auto">
      <label class="flex items-center gap-2 text-sm font-semibold" style="min-height:44px">
        <input type="checkbox" role="switch" ${ui.monthlyMissingOnly ? 'checked' : ''}
          onchange="ui.monthlyMissingOnly=this.checked;loadMonthlyLedgers()" class="w-5 h-5 accent-emerald-600">
        Missing only</label>
    </div>
    <div id="monthly-results">${skeletonRows(4)}</div>`;
  }
  return tabs + summaryStrip + `
    <div class="toolbar">
      ${searchBox(ui.paymentSearch, "ui.paymentSearch=this.value;renderCurrentViewKeepFocus(this)", 'Search receipt or student…')}
      <div style="min-width:180px">${comboInput('paymentCourse',
        [{ value: '', label: 'All courses' }, ...courseComboOptions(state.courses)], ui.paymentCourse,
        { placeholder: 'Course…', onchange: 'ui.paymentCourse=this.value;renderCurrentView()' })}</div>
      <div style="min-width:180px">${comboInput('paymentIntake',
        [{ value: '', label: 'All batches' }, ...batchComboOptions(state.intakes)], ui.paymentIntake,
        { placeholder: 'Batch…', onchange: 'ui.paymentIntake=this.value;ui.intakeScope=this.value;renderCurrentView()' })}</div>
      <label class="text-sm" style="color:var(--text-2)">From <input type="date" value="${esc(ui.paymentFrom)}"
        onchange="ui.paymentFrom=this.value;renderCurrentView()" class="${inputCls}" style="width:auto"></label>
      <label class="text-sm" style="color:var(--text-2)">To <input type="date" value="${esc(ui.paymentTo)}"
        onchange="ui.paymentTo=this.value;renderCurrentView()" class="${inputCls}" style="width:auto"></label>
      <select aria-label="Payment method" onchange="ui.paymentMethod=this.value;renderCurrentView()"
        class="border border-slate-300 rounded-lg px-2 bg-white text-sm">
        <option value="">Method</option>
        ${PAYMENT_METHODS.map(m => `<option ${ui.paymentMethod === m ? 'selected' : ''}>${m}</option>`).join('')}
      </select>
      <span class="text-sm" style="color:var(--text-2)">${plural(rows.length, 'payment')}</span>
    </div>
    ${filterChips([
      { label: 'Method', value: ui.paymentMethod, clear: "ui.paymentMethod='';renderCurrentView()" },
      { label: 'From', value: ui.paymentFrom ? fmtDate(ui.paymentFrom) : '', clear: "ui.paymentFrom='';renderCurrentView()" },
      { label: 'To', value: ui.paymentTo ? fmtDate(ui.paymentTo) : '', clear: "ui.paymentTo='';renderCurrentView()" }
    ])}
    ${rows.length ? tableWrap(['Receipt', 'Student', 'Course / Intake', 'Fee month', 'Branch', 'Date', 'Method', 'Amount', 'Balance after', ''],
      rows.map(p => `<tr class="${p.isVoided ? 'opacity-60' : ''}">
        <td class="mono nowrap font-semibold">${esc(p.receiptNumber)}${p.isVoided ? ' ' + statusBadge('Voided') : ''}</td>
        <td class="nowrap"><span class="font-semibold">${esc(titleCase(p.studentName))}</span>
          <span class="block text-xs mono" style="color:var(--text-3)">${esc(p.studentCode)}${p.studentPhone ? ' · ' + esc(p.studentPhone) : ''}</span></td>
        <td>${esc(titleCase(p.courseName))}<span class="block text-xs" style="color:var(--text-3)">${esc(titleCase(p.intakeName))}</span></td>
        <td class="nowrap">${esc(formatFeeMonth(p.feeMonth))}</td>
        <td class="nowrap">${esc(titleCase(p.branchName || '—'))}</td>
        <td class="nowrap">${fmtDate(p.paymentDate)}<span class="block text-xs" style="color:var(--text-3)">by ${esc(p.recordedBy || '')}</span></td>
        <td class="nowrap">${esc(p.paymentMethod)}</td>
        <td class="num font-semibold ${p.isVoided ? 'line-through' : ''}" ${p.isVoided ? '' : 'style="color:var(--success)"'}>${money(p.amount)}</td>
        <td class="num">${money(p.remainingBalance)}</td>
        <td class="num nowrap">${btn('Receipt', `showReceiptModal('${esc(p.receiptNumber)}')`, 'secondary')}
          ${rowMenu([isAdmin() && !p.isVoided
            ? { label: 'Void payment', icon: 'fa-ban', danger: true, onclick: `voidPayment(${p.id})` } : null])}</td></tr>`).join(''))
    : emptyState('fa-wallet', 'No payments found', 'Record a payment or clear the filters.',
        `<div class="mt-4">${primaryBtn('Record payment', 'openPaymentForm()', 'fa-dollar-sign')}</div>`)}`;
}

function payableEnrollments() {
  return state.enrollments.filter(e =>
    num(e.remainingBalance) > 0 && ['Active', 'Suspended', 'Completed'].includes(e.status));
}
function openPaymentForm(preset = {}) {
  let options = payableEnrollments();
  if (preset.studentId) options = options.filter(e => e.studentId === preset.studentId);
  if (preset.enrollmentId && !options.some(e => e.id === preset.enrollmentId)) {
    const presetEnrollment = state.enrollments.find(e => e.id === preset.enrollmentId);
    if (presetEnrollment) options = [presetEnrollment, ...options];
  }
  const selected = options.find(e => e.id === preset.enrollmentId) || options[0];
  if (!options.length) {
    openModal(modalShell('Record Payment',
      '<p class="text-sm text-slate-600">There is no student with an outstanding balance to pay. Enroll a student first, or check that fees are not already settled.</p>',
      btn('Close', 'closeModal()')));
    return;
  }
  const idempotencyKey = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());
  openModal(modalShell('Record Payment', `
    <form id="payment-form" class="space-y-4">
      ${field('Student *', comboInput('enrollmentId', enrollmentComboOptions(options), selected.id,
        { placeholder: 'Search student ID, name or phone…', required: true,
          onchange: 'refreshPaymentBalance(this.form)' }))}
      <div id="payment-balance" class="bg-slate-50 rounded-2xl px-4 py-3 text-sm"></div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        ${field('Amount ($) *', numberInput('amount', '', 'required min="0.01" step="0.01"'))}
        ${field('Method *', selectInput('paymentMethod', PAYMENT_METHODS, 'Cash', 'required'))}
      </div>
      ${field('Notes', `<textarea name="notes" rows="2" class="${inputCls}" maxlength="2000"></textarea>`)}
      <div class="flex gap-3 justify-end">${formButtons('Record Payment')}</div>
    </form>`));
  const form = document.getElementById('payment-form');
  refreshPaymentBalance(form);
  form.addEventListener('submit', event => submitForm(event, async fd => {
    const enrollment = state.enrollments.find(e => e.id === num(fd.get('enrollmentId')));
    const amount = num(fd.get('amount'));
    if (amount > num(enrollment.remainingBalance)) {
      throw new Error(isDiplomaCourse(enrollment.courseName)
        ? 'Amount is more than the total still to pay for this student.'
        : `Amount is more than the remaining balance of ${money(enrollment.remainingBalance)}.`);
    }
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
  const enrollment = state.enrollments.find(e => e.id === num(form.querySelector('[name="enrollmentId"]').value));
  const box = document.getElementById('payment-balance');
  if (!enrollment || !box) return;
  const ledger = (state.monthlyLedgers || []).find(l => num(l.enrollmentId) === num(enrollment.id));
  const info = stageInfo(ledger || enrollment, enrollment.courseId, enrollment.totalPaid) ||
    stageInfo(enrollment, enrollment.courseId, enrollment.totalPaid);
  const stageLine = info && (info.label || info.due !== null)
    ? `<span class="block mt-2">Current stage <strong>${esc(info.label || '—')}</strong>${info.due !== null ? ` · due <strong class="text-rose-600">${money(info.due)}</strong>` : ''}${info.totalStages ? ` · ${num(info.paidStages)}/${num(info.totalStages)} stages paid` : ''}</span>`
    : (ledger ? `<span class="block mt-2">Current month outstanding <strong class="text-rose-600">${money(ledger.currentMonthOutstanding)}</strong></span>` : '');
  box.innerHTML = (isDiplomaCourse(enrollment.courseName)
    ? `Paid so far <strong class="text-emerald-700">${money(enrollment.totalPaid)}</strong>`
    : `Expected <strong>${money(enrollment.totalExpectedAmount)}</strong> ·
    Paid <strong class="text-emerald-700">${money(enrollment.totalPaid)}</strong> ·
    Remaining <strong class="text-rose-600">${money(enrollment.remainingBalance)}</strong>`) +
    stageLine +
    `${ledger && (ledger.missingMonths || []).length ? `<span class="flex flex-wrap items-center gap-2 mt-1.5"><span class="text-xs font-bold text-rose-700">Missing:</span>${missingChips(ledger.missingMonths)}</span>` : ''}`;
  const amount = form.querySelector('[name="amount"]');
  amount.max = enrollment.remainingBalance;
}
async function voidPayment(paymentId) {
  const reason = await reasonPrompt('Void Payment', 'Reason for voiding this payment *');
  if (!reason) return;
  try {
    await apiJson(`/api/payments/${paymentId}/void`, 'POST', { reason });
    showToast('Payment voided. Balances updated.', 'success');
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
  set('rcpt-prev-bal', money(r.previousBalance));
  set('rcpt-amount', money(r.amount ?? r.amountPaid));
  set('rcpt-rem-bal', money(r.remainingBalance));
  set('rcpt-recorded-by', r.recordedBy);
  const modal = document.getElementById('receipt-modal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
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
           ['Payment Method', r.paymentMethod], ['Previous Balance', money(r.previousBalance)],
           ['AMOUNT PAID', money(r.amount ?? r.amountPaid)],
           ['Remaining Balance', money(r.remainingBalance)], ['Recorded By', r.recordedBy]]
          .map(([label, value]) => `<tr><td style="padding:6px 0;border-bottom:1px dashed #ccc">${esc(label)}</td>
            <td style="padding:6px 0;border-bottom:1px dashed #ccc;text-align:right"><strong>${esc(value ?? '—')}</strong></td></tr>`).join('')}
      </table>
      <p style="font-size:12px;color:#666">Thank you for studying at Tanaad College. This receipt is computer generated and valid without stamp.</p>
    </div>`;
  window.print();
}

// --------------------------------------------------------------------- exams
function renderExams() {
  const term = ui.examSearch.toLowerCase();
  const rows = state.exams.filter(e => !term ||
    [e.title, e.courseName, e.moduleName, e.intakeName].join(' ').toLowerCase().includes(term));
  return pageHeader('Exams & Grading', `${state.exams.length} exams`,
      isAdmin() ? primaryBtn('Schedule exam', 'openExamForm()', 'fa-file-circle-plus') : '') + `
    <div class="flex flex-wrap gap-3 mb-4">
      ${searchBox(ui.examSearch, "ui.examSearch=this.value;renderCurrentViewKeepFocus(this)", 'Search exams…')}
    </div>
    ${rows.length ? `<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      ${rows.map(e => `<section class="card">
        <div class="flex items-start justify-between gap-3">
          <div><h4 class="font-semibold text-slate-900">${esc(e.title)}</h4>
          <p class="text-sm text-slate-500">${esc(e.courseName)}${e.moduleName ? ' · ' + esc(e.moduleName) : ''}</p>
          <p class="text-xs text-slate-400">${esc(e.intakeName)} · ${fmtDate(e.examDate)}</p></div>
          ${badge(`Pass ${num(e.passMarks)} / ${num(e.maxMarks)}`, 'blue')}
        </div>
        <div class="grid grid-cols-4 gap-2 mt-4 text-center">
          ${[[num(e.totalCandidatesGraded ?? e.candidateCount), 'Graded'], [num(e.passedCount), 'Passed'],
             [num(e.failedCount), 'Failed'], [num(e.averageMarks).toFixed(1), 'Average']]
            .map(([v, l]) => `<div class="bg-slate-50 rounded-xl py-2"><p class="font-semibold">${v}</p><p class="text-xs text-slate-500 font-bold">${l}</p></div>`).join('')}
        </div>
        ${e.remarks ? `<p class="text-sm text-slate-500 mt-3">${esc(e.remarks)}</p>` : ''}
        <div class="flex flex-wrap gap-2 mt-4">
          ${btn('Results & Marks', `openExamResults(${e.id})`, 'dark', 'fa-list-check')}
          ${isAdmin() ? btn('Edit', `openExamForm(${e.id})`) : ''}
          ${isAdmin() ? rowMenu([{ label: 'Delete', icon: 'fa-trash', danger: true, onclick: `deleteExam(${e.id})` }]) : ''}
        </div>
      </section>`).join('')}</div>`
    : emptyState('fa-file-check', 'No exams found', 'Schedule an exam for a course that has exams.',
        isAdmin() ? `<div class="mt-4">${primaryBtn('Schedule exam', 'openExamForm()', 'fa-file-circle-plus')}</div>` : '')}`;
}

function examCourseOptions() {
  return courseComboOptions(state.courses.filter(c => c.isActive && c.hasExams));
}
function examModuleCombo(modules, selected = '') {
  return comboInput('moduleId',
    [{ value: '', label: 'Whole course' },
     ...(modules || []).map(m => ({ value: m.id, label: m.name,
       sub: m.sequenceOrder ? `Component ${num(m.sequenceOrder)}` : '' }))],
    selected, { placeholder: 'Search component…' });
}
function openExamForm(examId = null) {
  const e = examId ? state.exams.find(x => x.id === examId) : null;
  const courseId = e?.courseId || examCourseOptions()[0]?.value || '';
  const modules = (state.courses.find(c => c.id === num(courseId))?.modules || []).filter(m => m.examRequired);
  openModal(modalShell(e ? 'Edit Exam' : 'Schedule Exam', `
    <form id="exam-form" class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div class="sm:col-span-2">${field('Exam title *', textInput('title', e?.title || '', 'required maxlength="120"'))}</div>
      ${field('Course *', comboInput('courseId', examCourseOptions(), courseId,
        { placeholder: 'Search course…', required: true, onchange: 'refreshExamModules(this.form)' }))}
      ${field('Component / Module', `<span id="exam-module-wrap">${examModuleCombo(modules, e?.moduleId || '')}</span>`)}
      ${field('Batch *', comboInput('intakeId', batchComboOptions(state.intakes), e?.intakeId || '',
        { placeholder: 'Search batch…', required: true }))}
      ${field('Exam date *', dateInput('examDate', e?.examDate || todayInput(), 'required'))}
      ${field('Max marks *', numberInput('maxMarks', e?.maxMarks ?? 100, 'required min="0.01" step="0.01"'))}
      ${field('Pass marks *', numberInput('passMarks', e?.passMarks ?? 50, 'required min="0" step="0.01"'))}
      <div class="sm:col-span-2">${field('Remarks',
        `<textarea name="remarks" rows="2" class="${inputCls}" maxlength="2000">${esc(e?.remarks || '')}</textarea>`)}</div>
      <div class="sm:col-span-2 flex gap-3 justify-end">${formButtons(e ? 'Save Changes' : 'Schedule Exam')}</div>
    </form>`));
  document.getElementById('exam-form').addEventListener('submit', event => submitForm(event, async fd => {
    const body = {
      title: fd.get('title').trim(), courseId: num(fd.get('courseId')),
      moduleId: fd.get('moduleId') ? num(fd.get('moduleId')) : null,
      intakeId: num(fd.get('intakeId')), examDate: fd.get('examDate'),
      maxMarks: num(fd.get('maxMarks')), passMarks: num(fd.get('passMarks')),
      remarks: fd.get('remarks').trim()
    };
    if (body.passMarks > body.maxMarks) throw new Error('Pass marks cannot be more than max marks.');
    if (e) await apiJson(`/api/exams/${e.id}`, 'PUT', body);
    else await apiJson('/api/exams', 'POST', body);
    closeModal(); showToast('Exam saved.', 'success');
    await reload(['exams', 'dashboard']); renderCurrentView();
  }));
}
function refreshExamModules(form) {
  const course = state.courses.find(c => c.id === num(form.querySelector('[name="courseId"]').value));
  document.getElementById('exam-module-wrap').innerHTML =
    examModuleCombo((course?.modules || []).filter(m => m.examRequired));
}
async function deleteExam(examId) {
  if (!await confirmAction('Delete Exam', 'Delete this exam? This only works if no marks are recorded.', 'Delete')) return;
  try {
    await apiJson(`/api/exams/${examId}`, 'DELETE');
    showToast('Exam deleted.', 'success');
    await reload(['exams', 'dashboard']); renderCurrentView();
  } catch (err) { showToast(err.message, 'error'); }
}

async function openExamResults(examId) {
  const exam = state.exams.find(e => e.id === examId);
  let results = [];
  try {
    results = await api(`/api/exams/${examId}/results`);
  } catch (err) { showToast(err.message, 'error'); return; }
  const candidates = state.enrollments.filter(en =>
    en.courseId === exam.courseId && en.intakeId === exam.intakeId &&
    ['Active', 'Completed'].includes(en.status));
  openModal(modalShell(`${exam.title} — Results`, `
    <p class="text-sm text-slate-500 mb-4">${esc(exam.courseName)}${exam.moduleName ? ' · ' + esc(exam.moduleName) : ''} ·
      ${esc(exam.intakeName)} · ${fmtDate(exam.examDate)} · pass ${num(exam.passMarks)} / ${num(exam.maxMarks)}</p>
    <form id="marks-form" class="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6 bg-slate-50 rounded-2xl p-4">
      ${field('Student *', comboInput('enrollmentId', enrollmentComboOptions(candidates), '',
        { placeholder: 'Search student ID, name or phone…', required: true }))}
      ${field(`Marks (0–${num(exam.maxMarks)}) *`, numberInput('marksObtained', '', `required min="0" max="${num(exam.maxMarks)}" step="0.01"`))}
      ${field('Remarks', textInput('remarks', '', 'maxlength="2000"'))}
      <div class="sm:col-span-3 flex justify-end">
        <button type="submit" class="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow">Record Marks</button>
      </div>
    </form>
    ${results.length ? tableWrap(['Student', 'Marks', 'Percentage', 'Grade', 'Result', 'Remarks', ''],
      results.map(r => `<tr><td class="px-4 py-3"><span class="font-bold">${esc(r.studentName)}</span>
          <span class="block text-xs text-slate-400 font-mono">${esc(r.studentCode)}</span></td>
        <td class="px-4 py-3">${num(r.marksObtained)} / ${num(r.maxMarks)}</td>
        <td class="px-4 py-3">${num(r.percentage).toFixed(2)}%</td>
        <td class="px-4 py-3 font-semibold">${esc(r.grade)}</td>
        <td class="px-4 py-3">${statusBadge(r.isPass ? 'Passed' : 'Failed')}</td>
        <td class="px-4 py-3">${esc(r.remarks || '—')}</td>
        <td class="px-4 py-3 text-right">${isAdmin() ? rowMenu([{ label: 'Delete', icon: 'fa-trash', danger: true, onclick: `deleteResult(${examId}, ${r.resultId ?? r.id})` }]) : ''}</td></tr>`).join(''))
    : '<p class="text-sm text-slate-500">No marks recorded yet. Choose a student above to record the first result.</p>'}
  `), true);
  document.getElementById('marks-form').addEventListener('submit', event => submitForm(event, async fd => {
    const enrollment = candidates.find(en => en.id === num(fd.get('enrollmentId')));
    if (!enrollment) throw new Error('Select a student.');
    await apiJson(`/api/exams/${examId}/record-marks`, 'POST', {
      studentId: enrollment.studentId, enrollmentId: enrollment.id,
      marksObtained: num(fd.get('marksObtained')), remarks: fd.get('remarks').trim()
    });
    showToast('Marks recorded and graded.', 'success');
    await reload(['exams']);
    openExamResults(examId);
  }));
}
async function deleteResult(examId, resultId) {
  if (!await confirmAction('Delete Result', 'Delete this exam result?', 'Delete')) return;
  try {
    await apiJson(`/api/exams/${examId}/results/${resultId}`, 'DELETE');
    showToast('Result deleted.', 'success');
    await reload(['exams']);
    openExamResults(examId);
  } catch (err) { showToast(err.message, 'error'); }
}

// -------------------------------------------------------------- certificates
function renderCertificates() {
  const term = ui.certificateSearch.toLowerCase();
  const rows = state.certificates.filter(c => !term ||
    [c.certificateNumber, c.studentName, c.studentCode, c.courseName].join(' ').toLowerCase().includes(term));
  return pageHeader('Certificates', `${state.certificates.length} certificates issued`,
      (isAdmin() ? primaryBtn('Issue certificate', 'openCertificateForm()', 'fa-award') : '') +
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
          ${btn('View / Print', `viewCertificate(${c.id})`, 'dark', 'fa-print')}
          ${isAdmin() && !c.isRevoked ? btn('Revoke', `revokeCertificate(${c.id})`, 'red') : ''}
        </div>
      </section>`).join('')}</div>`
    : emptyState('fa-award', 'No certificates found',
        'Certificates can be issued when a student has Completed their course, fees are settled and exams are passed.',
        isAdmin() ? `<div class="mt-4">${primaryBtn('Issue certificate', 'openCertificateForm()', 'fa-award')}</div>` : '')}`;
}

function openCertificateForm() {
  const eligible = state.enrollments.filter(e => e.status === 'Completed' && num(e.remainingBalance) <= 0);
  if (!eligible.length) {
    openModal(modalShell('Issue Certificate',
      '<p class="text-sm text-slate-600">No student is ready for a certificate yet. Their course must be <strong>Completed</strong> with <strong>zero balance</strong> (and passed exams for exam courses).</p>',
      btn('Close', 'closeModal()')));
    return;
  }
  openModal(modalShell('Issue Certificate', `
    <form id="certificate-form" class="space-y-4">
      ${field('Student (completed course) *', comboInput('enrollmentId',
        enrollmentComboOptions(eligible), '',
        { placeholder: 'Search student ID, name or phone…', required: true }))}
      <p class="text-xs text-slate-500">Classification and fee-paid status are calculated by the system from exam results and the ledger.</p>
      ${field('Notes', `<textarea name="notes" rows="2" class="${inputCls}" maxlength="2000"></textarea>`)}
      <div class="flex gap-3 justify-end">${formButtons('Issue Certificate')}</div>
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
    <div style="border:6px double #d4af37;padding:48px;text-align:center;max-width:900px;margin:0 auto">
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
    <form id="verify-form" class="space-y-4">
      ${field('Certificate number *', textInput('number', '', 'required placeholder="TC-CERT-2027-00001"'))}
      <div id="verify-result"></div>
      <div class="flex gap-3 justify-end">${formButtons('Verify')}</div>
    </form>`));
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
      isAdmin() ? primaryBtn('Add branch', 'openBranchForm()', 'fa-plus') : '') +
    (state.branches.length ? `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      ${state.branches.map(b => `<section class="card">
        <div class="flex items-start justify-between gap-2"><h5 class="font-semibold text-slate-900">${esc(b.name)}</h5>${statusBadge(b.isActive ? 'Active' : 'Inactive')}</div>
        ${b.code ? `<p class="text-xs font-bold text-emerald-700 mt-1">${esc(b.code)}</p>` : ''}
        ${b.address ? `<p class="text-sm text-slate-500 mt-2">${esc(b.address)}</p>` : ''}
        ${b.phone ? `<p class="text-xs text-slate-400 mt-1">${esc(b.phone)}</p>` : ''}
        ${isAdmin() ? `<div class="flex gap-2 mt-4">${btn('Edit', `openBranchForm(${b.id})`)}${rowMenu([{ label: 'Delete', icon: 'fa-trash', danger: true, onclick: `deleteBranch(${b.id})` }])}</div>` : ''}
      </section>`).join('')}</div>`
    : emptyState('fa-building', 'No branches yet', isAdmin() ? 'Add your first branch to get started.' : 'No branches have been added yet.') +
      (isAdmin() ? `<div class="mt-4">${primaryBtn('Add branch', 'openBranchForm()', 'fa-plus')}</div>` : ''));
}
function openBranchForm(branchId = null) {
  const b = branchId ? state.branches.find(x => x.id === branchId) : null;
  openModal(modalShell(b ? 'Edit Branch' : 'Add Branch', `
    <form id="branch-form" class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      ${field('Branch name *', textInput('name', b?.name || '', 'required maxlength="100"'))}
      ${field('Code', textInput('code', b?.code || '', 'maxlength="20"'))}
      <div class="sm:col-span-2">${field('Address', textInput('address', b?.address || '', 'maxlength="500"'))}</div>
      ${field('Phone', textInput('phone', b?.phone || '', 'maxlength="30" inputmode="tel"'))}
      ${field('Status', selectInput('isActive',
        [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }], String(b?.isActive ?? true)))}
      <div class="sm:col-span-2 flex gap-3 justify-end">${formButtons(b ? 'Save Changes' : 'Add Branch')}</div>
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
      isAdmin() ? primaryBtn('Add room', 'openRoomForm()', 'fa-plus') +
        btn('Add instructor', 'openInstructorForm()', 'secondary', 'fa-user-plus') +
        btn('Add time slot', 'openTimeSlotForm()', 'secondary', 'fa-clock') : '') + `
    <h4 class="font-semibold text-slate-900 mb-3">Rooms</h4>
    ${state.rooms.length ? `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mb-8">
      ${state.rooms.map(r => `<section class="card">
        <div class="flex items-start justify-between"><h5 class="font-semibold text-slate-900">${esc(r.name)}</h5>${statusBadge(r.status)}</div>
        <p class="text-sm text-slate-500 mt-2">${num(r.capacity)} seats · ${num(r.scheduledClassesCount)} scheduled classes/week</p>
        ${r.notes ? `<p class="text-xs text-slate-400 mt-1">${esc(r.notes)}</p>` : ''}
        ${isAdmin() ? `<div class="flex gap-2 mt-4">${btn('Edit', `openRoomForm(${r.id})`)}${rowMenu([{ label: 'Delete', icon: 'fa-trash', danger: true, onclick: `deleteRoom(${r.id})` }])}</div>` : ''}
      </section>`).join('')}</div>`
    : '<p class="text-sm text-slate-500 mb-8">No rooms yet.</p>'}
    <h4 class="font-semibold text-slate-900 mb-3">Instructors</h4>
    ${state.instructors.length ? `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mb-8">
      ${state.instructors.map(i => `<section class="card">
        <div class="flex items-start justify-between"><h5 class="font-semibold text-slate-900">${esc(i.name)}</h5>${statusBadge(i.status)}</div>
        <p class="text-sm text-slate-500 mt-2">${esc(i.specialization || '')}</p>
        <p class="text-xs text-slate-400 mt-1">${esc(i.phone || '')} ${esc(i.email || '')}</p>
        <p class="text-xs text-slate-400">${num(i.scheduledClassesCount)} scheduled classes/week</p>
        ${isAdmin() ? `<div class="flex gap-2 mt-4">${btn('Edit', `openInstructorForm(${i.id})`)}${rowMenu([{ label: 'Delete', icon: 'fa-trash', danger: true, onclick: `deleteInstructor(${i.id})` }])}</div>` : ''}
      </section>`).join('')}</div>`
    : '<p class="text-sm text-slate-500 mb-8">No instructors yet.</p>'}
    <h4 class="font-semibold text-slate-900 mb-3">Time Slots</h4>
    ${state.slots.length ? tableWrap(['Slot', 'Start', 'End', 'Session', 'Status', 'Actions'],
      state.slots.map(t => `<tr><td class="px-4 py-3 font-bold">${esc(t.name)}</td>
        <td class="px-4 py-3">${esc(t.startTime)}</td><td class="px-4 py-3">${esc(t.endTime)}</td>
        <td class="px-4 py-3">${badge(t.sessionType, 'slate')}</td>
        <td class="px-4 py-3">${statusBadge(t.isActive ? 'Active' : 'Inactive')}</td>
        <td class="px-4 py-3"><div class="flex gap-1.5 justify-end">
          ${isAdmin() ? btn('Edit', `openTimeSlotForm(${t.id})`) : ''}
          ${isAdmin() ? rowMenu([{ label: 'Delete', icon: 'fa-trash', danger: true, onclick: `deleteTimeSlot(${t.id})` }]) : ''}
        </div></td></tr>`).join(''))
    : '<p class="text-sm text-slate-500">No time slots yet.</p>'}`;
}
function openRoomForm(roomId = null) {
  const r = roomId ? state.rooms.find(x => x.id === roomId) : null;
  openModal(modalShell(r ? 'Edit Room' : 'Add Room', `
    <form id="room-form" class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      ${field('Room name *', textInput('name', r?.name || '', 'required maxlength="60"'))}
      ${field('Capacity *', numberInput('capacity', r?.capacity ?? 30, 'required min="1" max="10000"'))}
      <div class="sm:col-span-2">${field('Notes',
        `<textarea name="notes" rows="2" class="${inputCls}" maxlength="2000">${esc(r?.notes || '')}</textarea>`)}</div>
      <div class="sm:col-span-2 flex gap-3 justify-end">${formButtons(r ? 'Save Changes' : 'Add Room')}</div>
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
    <form id="instructor-form" class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      ${field('Name *', textInput('name', i?.name || '', 'required maxlength="120"'))}
      ${field('Specialization', textInput('specialization', i?.specialization || '', 'maxlength="120"'))}
      ${field('Phone', textInput('phone', i?.phone || '', 'maxlength="30" inputmode="tel"'))}
      ${field('Email', `<input name="email" type="email" value="${esc(i?.email || '')}" class="${inputCls}" maxlength="120">`)}
      <div class="sm:col-span-2">${field('Notes',
        `<textarea name="notes" rows="2" class="${inputCls}" maxlength="2000">${esc(i?.notes || '')}</textarea>`)}</div>
      <div class="sm:col-span-2 flex gap-3 justify-end">${formButtons(i ? 'Save Changes' : 'Add Instructor')}</div>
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
    <form id="slot-form" class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      ${field('Start time *', `<input name="startTime" type="time" value="${esc(t?.startTime || '08:00')}" required class="${inputCls}">`)}
      ${field('End time *', `<input name="endTime" type="time" value="${esc(t?.endTime || '09:00')}" required class="${inputCls}">`)}
      ${field('Session', selectInput('sessionType', ['Morning', 'Afternoon', 'Evening'], t?.sessionType || 'Morning'))}
      ${field('Status', selectInput('isActive',
        [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }], String(t?.isActive ?? true)))}
      <div class="sm:col-span-2">${field('Name (optional)', textInput('name', t?.name || '', 'maxlength="60" placeholder="Auto-generated from times"'))}</div>
      <div class="sm:col-span-2 flex gap-3 justify-end">${formButtons(t ? 'Save Changes' : 'Add Time Slot')}</div>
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
    ['balances', 'Student Balances'], ['exams', 'Exam Performance'],
    ['rooms', 'Room Utilization'], ['instructors', 'Instructor Schedules']
  ];
  const header = pageHeader('Reports & Analytics', 'Live figures from students, payments, exams and schedules',
    btn('Refresh reports', 'loadReports(true)', 'secondary', 'fa-rotate')) + `
    <div class="flex flex-wrap gap-2 mb-5">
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
    body = (r.revenueByCourse || []).length ? tableWrap(['Course', 'Category', 'Students', 'Expected', 'Collected', 'Outstanding'],
      r.revenueByCourse.map(c => `<tr><td class="px-4 py-3 font-bold">${esc(c.name)}</td>
        <td class="px-4 py-3">${esc(c.category)}</td><td class="px-4 py-3">${num(c.enrollmentsCount)}</td>
        <td class="px-4 py-3">${money(c.totalExpected)}</td>
        <td class="px-4 py-3 font-bold text-emerald-700">${money(c.totalCollected)}</td>
        <td class="px-4 py-3 font-bold">${money(c.outstanding)}</td></tr>`).join(''))
      : emptyState('fa-chart-column', 'No course revenue yet', 'Enroll students to see revenue here.');
  } else if (ui.reportTab === 'revenue-intake') {
    body = (r.revenueByIntake || []).length ? tableWrap(['Intake', 'Students', 'Expected', 'Collected', 'Outstanding'],
      r.revenueByIntake.map(i => `<tr><td class="px-4 py-3 font-bold">${esc(i.name)}<span class="block text-xs text-slate-400 font-mono font-normal">${esc(i.code)}</span></td>
        <td class="px-4 py-3">${num(i.studentsCount)}</td><td class="px-4 py-3">${money(i.totalExpected)}</td>
        <td class="px-4 py-3 font-bold text-emerald-700">${money(i.totalCollected)}</td>
        <td class="px-4 py-3 font-bold">${money(i.outstanding)}</td></tr>`).join(''))
      : emptyState('fa-chart-column', 'No intake revenue yet', 'Enroll students to see revenue here.');
  } else if (ui.reportTab === 'balances') {
    body = (r.studentBalances || []).length ? tableWrap(['Student', 'Course', 'Intake', 'Expected', 'Paid', 'Remaining', 'Status'],
      r.studentBalances.map(b => `<tr><td class="px-4 py-3"><span class="font-bold">${esc(b.studentName)}</span>
          <span class="block text-xs text-slate-400 font-mono">${esc(b.studentCode)}</span></td>
        <td class="px-4 py-3">${esc(b.courseName)}</td><td class="px-4 py-3">${esc(b.intakeName)}</td>
        <td class="px-4 py-3">${money(b.totalExpected)}</td><td class="px-4 py-3">${money(b.totalPaid)}</td>
        <td class="px-4 py-3 font-semibold text-rose-600">${money(b.remainingBalance)}</td>
        <td class="px-4 py-3">${statusBadge(b.status)} ${statusBadge(b.paymentStatus)}</td></tr>`).join(''))
      : emptyState('fa-scale-balanced', 'No outstanding balances', 'Every student is fully paid.');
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
        <td class="px-4 py-3">${badge(roleLabel(u.role), u.role === 'Admin' ? 'amber' : 'slate')}</td>
        <td class="px-4 py-3">${esc(u.branchName || branchNameById(u.branchId) || (u.role === 'Admin' ? 'All branches' : '—'))}</td>
        <td class="px-4 py-3">${statusBadge(u.isActive ? 'Active' : 'Inactive')}</td>
        <td class="px-4 py-3">${fmtDateTime(u.lastLoginAt)}</td>
        <td class="px-4 py-3"><div class="flex flex-wrap gap-1.5 justify-end">
          ${btn('Edit', `openUserForm(${u.id})`)}
          ${btn('Reset password', `resetUserPassword(${u.id})`, 'secondary')}
          ${rowMenu([{ label: 'Delete', icon: 'fa-trash', danger: true, onclick: `deleteUser(${u.id})` }])}
        </div></td></tr>`).join(''))
    : emptyState('fa-users', 'No users', 'Add the first user account.'));
}
function refreshUserBranch(form) {
  if (!form) return;
  const role = form.querySelector('[name="role"]')?.value;
  const branch = form.querySelector('[name="branchId"]');
  if (!branch) return;
  branch.required = role !== 'Admin';
  if (role === 'Admin') branch.value = '';
}
function openUserForm(userId = null) {
  const u = userId ? state.users.find(x => x.id === userId) : null;
  openModal(modalShell(u ? 'Edit User' : 'Add User', `
    <form id="user-form" class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      ${u ? '' : field('Username *', textInput('username', '', 'required minlength="3" maxlength="50" autocomplete="off"'))}
      ${field('Full name *', textInput('fullName', u?.fullName || '', 'required maxlength="100"'))}
      ${field('Email *', `<input name="email" type="email" value="${esc(u?.email || '')}" required class="${inputCls}" maxlength="100">`)}
      ${field('Role *', selectInput('role',
        [{ value: 'Admin', label: 'Admin (Super Admin)' }, 'Staff', 'Cashier', 'Teacher'],
        u?.role || 'Staff', 'required onchange="refreshUserBranch(this.form)"'))}
      ${field('Branch', selectInput('branchId',
        branchOptions('All branches (Super Admin)'), u?.branchId ?? ''),
        'Required for Staff, Cashier and Teacher. Admin sees all branches.')}
      ${u ? '' : field('Password *', `<input name="password" type="password" required minlength="12" autocomplete="new-password" class="${inputCls}">`,
        'At least 12 characters.')}
      ${field('Status', selectInput('isActive',
        [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }], String(u?.isActive ?? true)))}
      <div class="sm:col-span-2 flex gap-3 justify-end">${formButtons(u ? 'Save Changes' : 'Add User')}</div>
    </form>`));
  refreshUserBranch(document.getElementById('user-form'));
  document.getElementById('user-form').addEventListener('submit', event => submitForm(event, async fd => {
    const role = fd.get('role');
    const branchId = role === 'Admin' ? null : (fd.get('branchId') ? num(fd.get('branchId')) : null);
    if (role !== 'Admin' && !branchId) throw new Error('Branch is required for non-Admin users.');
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
    <form id="reset-form" class="space-y-4">
      <p class="text-sm text-slate-600">Set a new password for <strong>${esc(u?.fullName || '')}</strong> (${esc(u?.username || '')}).
      Their current sessions will be signed out.</p>
      ${field('New password *', `<input name="newPassword" type="password" required minlength="12" autocomplete="new-password" class="${inputCls}">`,
        'At least 12 characters.')}
      <div class="flex gap-3 justify-end">${formButtons('Reset Password')}</div>
    </form>`));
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
        <form id="change-password-form" class="space-y-4 mt-5">
          ${field('Current password *', `<input name="currentPassword" type="password" required autocomplete="current-password" class="${inputCls}">`)}
          ${field('New password *', `<input name="newPassword" type="password" required minlength="12" autocomplete="new-password" class="${inputCls}">`,
            'At least 12 characters. You will be signed out after changing it.')}
          <div class="flex justify-end">
            <button type="submit" class="btn btn-primary">Change password</button>
          </div>
        </form>
      </section>
      <section class="card">
        <div class="flex items-center justify-between mb-3">
          <h4 class="font-semibold text-slate-900">Grade Scales</h4>
          ${isAdmin() ? btn('Add scale', 'openGradeScaleForm()', 'secondary', 'fa-plus') : ''}
        </div>
        ${state.gradeScales.length ? tableWrap(['Grade', 'Range', 'Points', 'Description', ''],
          [...state.gradeScales].sort((a, b) => num(b.minPercentage) - num(a.minPercentage)).map(g => `<tr>
            <td class="px-4 py-3 font-semibold">${esc(g.grade)}</td>
            <td class="px-4 py-3">${num(g.minPercentage)}–${num(g.maxPercentage)}%</td>
            <td class="px-4 py-3">${num(g.gradePoint).toFixed(2)}</td>
            <td class="px-4 py-3">${esc(g.description || '')}</td>
            <td class="px-4 py-3"><div class="flex gap-1.5 justify-end">
              ${isAdmin() ? btn('Edit', `openGradeScaleForm(${g.id})`) : ''}
              ${isAdmin() ? rowMenu([{ label: 'Delete', icon: 'fa-trash', danger: true, onclick: `deleteGradeScale(${g.id})` }]) : ''}
            </div></td></tr>`).join(''))
        : '<p class="text-sm text-slate-500">No grade scales configured. Built-in A+–F grading is used.</p>'}
      </section>
    </div>
    <section class="card">
      <div class="flex items-center justify-between mb-4">
        <h4 class="font-semibold text-slate-900">Fee Structures</h4>
        ${isAdmin() ? btn('Add fee structure', 'openFeeStructureForm()', 'secondary', 'fa-plus') : ''}
      </div>
      ${state.feeStructures.length ? `<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        ${state.feeStructures.map(f => `<div class="border border-slate-100 rounded-2xl p-4">
          <div class="flex items-start justify-between gap-2">
            <div><p class="font-semibold text-slate-900">${esc(f.name)}</p>
            <p class="text-xs text-slate-400">${esc(f.courseName || '')}${f.intakeName ? ' · ' + esc(f.intakeName) : ''}</p></div>
            ${badge(money(f.totalAmount ?? (f.items || []).reduce((s, i) => s + num(i.amount), 0)), 'green')}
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
          ${isAdmin() ? `<div class="flex gap-2 mt-4">${btn('Edit', `openFeeStructureForm(${f.id})`)}${rowMenu([{ label: 'Delete', icon: 'fa-trash', danger: true, onclick: `deleteFeeStructure(${f.id})` }])}</div>` : ''}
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
    <form id="grade-form" class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      ${field('Grade *', textInput('grade', g?.grade || '', 'required maxlength="10" placeholder="A+"'))}
      ${field('Grade point *', numberInput('gradePoint', g?.gradePoint ?? '', 'required min="0" max="10" step="0.01"'))}
      ${field('Min % *', numberInput('minPercentage', g?.minPercentage ?? '', 'required min="0" max="100" step="0.01"'))}
      ${field('Max % *', numberInput('maxPercentage', g?.maxPercentage ?? '', 'required min="0" max="100" step="0.01"'))}
      <div class="sm:col-span-2">${field('Description', textInput('description', g?.description || '', 'maxlength="100"'))}</div>
      <div class="sm:col-span-2 flex gap-3 justify-end">${formButtons(g ? 'Save Changes' : 'Add Scale')}</div>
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
  <div class="fee-item grid grid-cols-2 sm:grid-cols-4 gap-2">
    <input name="itemName" value="${esc(item.itemName || '')}" placeholder="Item name" required class="${inputCls}">
    <input name="itemAmount" type="number" value="${esc(item.amount ?? '')}" placeholder="Amount" required min="0" step="0.01" class="${inputCls}">
    <input name="itemDueMonth" type="number" value="${esc(item.dueMonth ?? 1)}" placeholder="Due month" required min="1" max="60" class="${inputCls}">
    <button type="button" onclick="this.closest('.fee-item').parentElement.remove()" class="px-3 py-2 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold">Remove</button>
  </div>
  ${isCertificate ? '<p class="text-xs text-amber-700 font-semibold mt-1">Certificate Fee — $65. Change the amount here if it ever changes.</p>' : ''}
  </div>`;
}
function openFeeStructureForm(feeId = null) {
  const f = feeId ? state.feeStructures.find(x => x.id === feeId) : null;
  openModal(modalShell(f ? 'Edit Fee Structure' : 'Add Fee Structure', `
    <form id="fee-form" class="space-y-4">
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        ${field('Name *', textInput('name', f?.name || '', 'required maxlength="100"'))}
        ${field('Course *', comboInput('courseId', courseComboOptions(state.courses), f?.courseId || '',
          { placeholder: 'Search course…', required: true }))}
        ${field('Batch (optional)', comboInput('intakeId',
          [{ value: '', label: 'All batches' }, ...batchComboOptions(state.intakes)], f?.intakeId || '',
          { placeholder: 'Search batch…' }))}
      </div>
      <p class="text-xs text-slate-500 bg-slate-50 rounded-xl px-3 py-2">For Diploma, keep one stage per component ($15 each) plus an item named
        <strong>Certificate Fee</strong> — $65; change it here if it ever changes.</p>
      <div>
        <p class="text-xs font-bold text-slate-600 mb-2">Fee items (name · amount · due stage/month)</p>
        <div id="fee-items" class="space-y-2">
          ${(f?.items?.length ? f.items : [{}]).map(item => feeItemRow(item)).join('')}
        </div>
        <button type="button" onclick="document.getElementById('fee-items').insertAdjacentHTML('beforeend', feeItemRow())"
          class="mt-3 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold">+ Add Item</button>
      </div>
      <div class="flex gap-3 justify-end">${formButtons(f ? 'Save Changes' : 'Add Fee Structure')}</div>
    </form>`), true);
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
  refreshIcons();
  if (getToken()) {
    try {
      const me = await api('/api/auth/me');
      const session = getSession();
      saveSession({ ...session, userId: me.id, username: me.username, fullName: me.fullName, role: me.role,
        branchId: me.branchId ?? null, branchName: me.branchName ?? null, isSuperAdmin: me.isSuperAdmin });
      await initApp();
    } catch {
      if (!document.getElementById('login-overlay')) showLoginPage();
    }
  } else {
    showLoginPage();
  }
});
