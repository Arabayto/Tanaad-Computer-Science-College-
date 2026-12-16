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
function money(value) { return '$' + num(value).toFixed(2); }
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
  const tones = {
    green: 'bg-emerald-100 text-emerald-800', red: 'bg-rose-100 text-rose-800',
    amber: 'bg-amber-100 text-amber-800', slate: 'bg-slate-100 text-slate-700',
    blue: 'bg-blue-100 text-blue-800'
  };
  return `<span class="inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${tones[tone] || tones.slate}">${esc(text)}</span>`;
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
  return `<div class="text-center py-14 px-6">
    <div class="w-14 h-14 mx-auto rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center text-2xl"><i class="fa-solid ${icon}"></i></div>
    <h3 class="mt-4 font-bold text-slate-800">${esc(title)}</h3>
    <p class="text-sm text-slate-500 mt-1">${esc(hint)}</p>${actionHtml}</div>`;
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
  if (!list.length) return '<span class="text-xs text-slate-400">None</span>';
  return `<span class="flex flex-wrap gap-1">${list.map(m =>
    `<span class="inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800">${esc(m.monthLabel || formatFeeMonth(m.month))} ${money(m.balance)}</span>`).join('')}</span>`;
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
    throw new Error(message);
  }
  return data;
}
function apiJson(url, method, body) {
  return api(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
}

// --------------------------------------------------------------------- toast
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const colors = { success: 'bg-emerald-600', error: 'bg-rose-600', info: 'bg-slate-900' };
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
        <h1 class="mt-4 text-2xl font-black text-slate-900 tracking-tight">TANAAD COLLEGE</h1>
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
  studentSearch: '', studentStatus: '', enrollmentSearch: '', enrollmentStatus: '',
  paymentSearch: '', paymentMethod: '', examSearch: '', certificateSearch: '',
  intakeYear: '', timetableDay: '', courseSearch: '', reportTab: 'revenue-course',
  monthlySearch: '', monthlyCourse: '', monthlyIntake: '', monthlyMonth: '', monthlyMissingOnly: false,
  paymentCourse: '', paymentIntake: '', paymentMonth: '',
  attendanceDate: '', attendanceSectionId: '',
  enrollmentChecked: {}, bulkTargetIntake: '', bulkTargetSection: '', visibleEnrollmentIds: []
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
  document.getElementById('main-view').innerHTML = `
    <div class="flex flex-col items-center justify-center py-24 text-slate-500">
      <i class="fa-solid fa-circle-notch fa-spin text-3xl text-emerald-600"></i>
      <p class="mt-4 text-sm font-semibold">Loading college data…</p>
    </div>`;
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
  const intake = state.dashboard?.currentIntake;
  document.getElementById('header-intake').textContent = intake?.name || 'No open intake';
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
  const intake = state.dashboard?.currentIntake;
  if (intake) document.getElementById('header-intake').textContent = intake.name;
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
  enrollments: ['Enrollments', 'Course enrollments, fees and section assignment'],
  classes: ['Class Sections', 'Sections, rooms, instructors and schedules'],
  timetable: ['Timetable', 'Weekly class timetable with parallel classes'],
  attendance: ['Attendance', 'Daily attendance for Diploma in ICT sections'],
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
    link.classList.toggle('bg-emerald-50', active);
    link.classList.toggle('text-emerald-800', active);
    link.classList.toggle('font-bold', active);
  });
  toggleMobileSidebar(false);
  const renderers = {
    dashboard: renderDashboard, students: renderStudents, enrollments: renderEnrollments,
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
      <h3 class="text-base font-black text-slate-900">${esc(title)}</h3>
      <button type="button" onclick="closeModal()" aria-label="Close" class="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-100"><i class="fa-solid fa-xmark"></i></button>
    </div>
    <div class="overflow-y-auto px-6 py-5 custom-scrollbar">${bodyHtml}</div>
    ${footerHtml ? `<div class="px-6 py-4 border-t border-slate-100 flex flex-wrap gap-3 justify-end">${footerHtml}</div>` : ''}`;
}
function field(label, inputHtml, hint = '') {
  return `<label class="block">
    <span class="block text-xs font-bold text-slate-600 mb-1.5">${esc(label)}</span>
    ${inputHtml}
    ${hint ? `<span class="block text-[11px] text-slate-400 mt-1">${esc(hint)}</span>` : ''}
  </label>`;
}
const inputCls = 'w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white';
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
function formButtons(submitLabel) {
  return `<button type="button" onclick="closeModal()" class="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold">Cancel</button>
    <button type="submit" class="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow">${esc(submitLabel)}</button>`;
}
async function submitForm(event, handler) {
  event.preventDefault();
  const form = event.target;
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
      `<button type="button" id="confirm-cancel" class="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold">Cancel</button>
       <button type="button" id="confirm-ok" class="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold shadow">${esc(confirmLabel)}</button>`));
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
function btn(label, onclick, tone = 'slate', icon = '') {
  const tones = {
    slate: 'bg-slate-100 hover:bg-slate-200 text-slate-700',
    green: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    dark: 'bg-slate-900 hover:bg-slate-800 text-white',
    red: 'bg-rose-50 hover:bg-rose-100 text-rose-700',
    amber: 'bg-amber-50 hover:bg-amber-100 text-amber-800'
  };
  return `<button type="button" onclick="${onclick}" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${tones[tone]}">${icon ? `<i class="fa-solid ${icon}"></i>` : ''}${esc(label)}</button>`;
}
function pageHeader(title, hint, actionsHtml = '') {
  return `<div class="flex flex-wrap items-center justify-between gap-3 mb-5">
    <div><h3 class="text-lg font-black text-slate-900">${esc(title)}</h3>
    <p class="text-sm text-slate-500">${esc(hint)}</p></div>
    <div class="flex flex-wrap gap-2">${actionsHtml}</div></div>`;
}
function searchBox(value, oninput, placeholder) {
  return `<div class="relative flex-1 min-w-[200px]">
    <i class="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm"></i>
    <input value="${esc(value)}" oninput="${oninput}" placeholder="${esc(placeholder)}"
      class="w-full border border-slate-300 rounded-xl pl-10 pr-4 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
  </div>`;
}
function tableWrap(headers, rowsHtml) {
  return `<div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
    <div class="overflow-x-auto custom-scrollbar"><table class="w-full text-sm min-w-[720px]">
      <thead><tr class="bg-slate-50 text-left text-[11px] uppercase tracking-wider text-slate-500">
        ${headers.map(h => `<th scope="col" class="px-4 py-3 font-bold whitespace-nowrap">${esc(h)}</th>`).join('')}
      </tr></thead><tbody class="divide-y divide-slate-100">${rowsHtml}</tbody>
    </table></div></div>`;
}

// ----------------------------------------------------------------- dashboard
function renderDashboard() {
  const d = state.dashboard || {};
  const stats = d.stats || {};
  const kpis = [
    ['fa-graduation-cap', 'Total Students', num(d.totalStudents), `${num(d.activeStudents)} active`],
    ['fa-user-check', 'Active Enrollments', num(d.activeEnrollments), `${num(stats.newRegistrationsThisMonth)} new this month`],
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
          <p class="text-2xl font-black text-slate-900 truncate">${esc(value)}</p>
          <p class="text-xs text-slate-400 truncate">${esc(hint)}</p></div>
        </div>`).join('')}
    </div>
    <div class="flex flex-wrap gap-2 mb-6">
      ${btn('Register Student', 'openStudentForm()', 'green', 'fa-user-plus')}
      ${btn('New Enrollment', 'openEnrollmentForm()', 'dark', 'fa-user-check')}
      ${btn('Record Payment', 'openPaymentForm()', 'dark', 'fa-dollar-sign')}
      ${btn('Live Timetable', "navigate('timetable')", 'slate', 'fa-calendar-clock')}
    </div>
    <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <section class="bg-white rounded-2xl border border-slate-200 p-5">
        <h4 class="font-black text-slate-900 mb-4">Today’s Classes</h4>
        ${classes.length ? `<div class="space-y-3">${classes.map(c => `
          <div class="flex gap-3 items-start border border-slate-100 rounded-xl p-3">
            <div class="text-center bg-slate-900 text-white rounded-xl px-2.5 py-2 text-[11px] font-bold leading-tight">${esc(c.timeSlot || '')}</div>
            <div class="min-w-0"><p class="font-bold text-slate-900 truncate">${esc(c.courseName)} ${c.moduleName ? '· ' + esc(c.moduleName) : ''}</p>
            <p class="text-xs text-slate-500 truncate">${esc(c.sectionName)} · ${esc(c.room)} · ${esc(c.instructor)}</p></div>
          </div>`).join('')}</div>`
        : '<p class="text-sm text-slate-500">No classes scheduled for today.</p>'}
      </section>
      <section class="bg-white rounded-2xl border border-slate-200 p-5">
        <div class="flex items-center justify-between mb-4"><h4 class="font-black text-slate-900">Recent Payments</h4>
        ${btn('Ledger', "navigate('payments')")}</div>
        ${recentPayments.length ? `<div class="space-y-3">${recentPayments.map(p => `
          <div class="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div class="min-w-0"><p class="font-bold text-slate-900 truncate">${esc(p.studentName)}</p>
            <p class="text-xs text-slate-500 truncate">${esc(p.courseName)} · ${esc(p.paymentMethod)} · ${fmtDate(p.paymentDate)}</p></div>
            <div class="text-right flex-shrink-0"><p class="font-black text-emerald-700">${money(p.amount)}</p>
            <button class="text-xs font-bold text-slate-500 hover:text-slate-900" onclick="showReceiptModal('${esc(p.receiptNumber)}')">${esc(p.receiptNumber)}</button></div>
          </div>`).join('')}</div>`
        : '<p class="text-sm text-slate-500">No payments recorded yet.</p>'}
      </section>
      <section class="bg-white rounded-2xl border border-slate-200 p-5 xl:col-span-2">
        <div class="flex items-center justify-between mb-4"><h4 class="font-black text-slate-900">Recent Registrations</h4>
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
function renderStudents() {
  const term = ui.studentSearch.toLowerCase();
  const rows = state.students.filter(s =>
    (!ui.studentStatus || s.status === ui.studentStatus) &&
    (!term || [s.fullName, s.studentId, s.phone, s.branchName].join(' ').toLowerCase().includes(term)));
  return pageHeader('Students', `${rows.length} of ${state.students.length} students`,
      btn('Register Student', 'openStudentForm()', 'green', 'fa-user-plus')) + `
    <div class="flex flex-wrap gap-3 mb-4">
      ${searchBox(ui.studentSearch, "ui.studentSearch=this.value;renderCurrentViewKeepFocus(this)", 'Search name, ID or phone…')}
      <select onchange="ui.studentStatus=this.value;renderCurrentView()" class="border border-slate-300 rounded-xl px-3 py-2.5 text-sm bg-white">
        ${['', 'Active', 'Inactive', 'Suspended', 'Completed'].map(s =>
          `<option value="${s}" ${ui.studentStatus === s ? 'selected' : ''}>${s || 'All student statuses'}</option>`).join('')}
      </select>
    </div>
    ${rows.length ? tableWrap(['Student', 'Contact', 'Branch', 'Latest Course', 'Fees', 'Balance', 'Student Status', 'Payment Status', 'Actions'],
      rows.map(s => `<tr class="hover:bg-slate-50">
        <td class="px-4 py-3"><span class="font-bold text-slate-900">${esc(s.fullName)}</span>
          <span class="block text-xs text-slate-400 font-mono">${esc(s.studentId)} · ${esc(s.gender || '')}</span></td>
        <td class="px-4 py-3">${esc(s.phone || '—')}</td>
        <td class="px-4 py-3">${esc(s.branchName || branchNameById(s.branchId) || '—')}${s.originalBranchName && s.originalBranchName !== s.branchName ? `<span class="block text-xs text-slate-400">from ${esc(s.originalBranchName)}</span>` : ''}</td>
        <td class="px-4 py-3">${esc(s.latestCourse || '—')}<span class="block text-xs text-slate-400">${esc(s.latestIntake || '')}</span></td>
        <td class="px-4 py-3">${money(s.totalFeesPaid)} <span class="text-slate-400">/ ${money(s.totalFeesExpected)}</span></td>
        <td class="px-4 py-3 font-bold ${num(s.remainingBalance) > 0 ? 'text-rose-600' : 'text-emerald-700'}">${money(s.remainingBalance)}</td>
        <td class="px-4 py-3">${statusBadge(s.status)}</td>
        <td class="px-4 py-3">${statusBadge(s.paymentStatus || '—')}</td>
        <td class="px-4 py-3"><div class="flex flex-wrap gap-1.5 justify-end">
          ${btn('View', `viewStudent(${s.id})`)}
          ${btn('Edit', `openStudentForm(${s.id})`)}
          ${btn('Transfer', `openTransferBranch(${s.id})`, 'amber')}
          ${isAdmin() ? btn('Delete', `deleteStudent(${s.id})`, 'red') : ''}
        </div></td></tr>`).join(''))
    : emptyState('fa-graduation-cap', 'No students found', 'Register the first student or clear the search.',
        `<div class="mt-4">${btn('Register Student', 'openStudentForm()', 'green', 'fa-user-plus')}</div>`)}`;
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
function openStudentForm(studentId = null) {
  const s = studentId ? state.students.find(x => x.id === studentId) : null;
  const user = currentUser();
  const branchLocked = !!(user.branchId && !isSuperAdmin());
  const branchValue = s?.branchId ?? (branchLocked ? user.branchId : '');
  const courseId = state.courses.find(c => c.isActive)?.id || '';
  const sortedIntakes = [...state.intakes].sort((a, b) =>
    (b.registrationOpen ? 1 : 0) - (a.registrationOpen ? 1 : 0));
  const intakeId = sortedIntakes.find(i => i.registrationOpen)?.id || sortedIntakes[0]?.id || '';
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
      ${field('Course *', selectInput('courseId',
        [{ value: '', label: 'Select course…' },
         ...state.courses.filter(c => c.isActive)
          .map(c => ({ value: c.id, label: `${c.name} — ${money(c.defaultFee)}` }))], courseId,
        'required onchange="refreshStudentSections(this.form);refreshFirstPayment(this.form)"'))}
      ${field('Intake *', selectInput('intakeId',
        [{ value: '', label: 'Select intake…' },
         ...sortedIntakes.map(i => ({ value: i.id, label: i.name + (i.registrationOpen ? ' (open)' : ' (closed)') }))],
        intakeId, 'required onchange="refreshStudentSections(this.form)"'))}
      <div class="sm:col-span-2">${field('Class section (optional)',
        `<span id="student-section-wrap">${sectionOptions(courseId, intakeId, '')}</span>`)}</div>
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
        primarySectionId: fd.get('primarySectionId') ? num(fd.get('primarySectionId')) : null,
        scheduleType: course?.defaultScheduleType === 'Weekend' ? 'Weekend' : 'Normal',
        startDate: todayInput(), expectedEndDate: todayInput(),
        tuitionFee: num(course?.defaultFee ?? 0),
        certificateFee: 0, // certificate included in course total (Basic $42)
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
function refreshStudentSections(form) {
  const courseId = form.querySelector('[name="courseId"]').value;
  const intakeId = form.querySelector('[name="intakeId"]').value;
  document.getElementById('student-section-wrap').innerHTML = sectionOptions(courseId, intakeId);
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
  openModal(modalShell(`${s.fullName || 'Student'} · ${s.studentId || ''}`, `
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
      ${[['Expected', money(fin.totalExpected)], ['Paid', money(fin.totalPaid)],
         ['Balance', money(fin.remainingBalance)], ['Payment status', fin.status || s.paymentStatus || '—']]
        .map(([label, value]) => `<div class="bg-slate-50 rounded-2xl p-4">
          <p class="text-[11px] font-bold text-slate-500 uppercase">${label}</p>
          <p class="text-lg font-black text-slate-900">${esc(value)}</p></div>`).join('')}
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
      ${btn('Enroll in Course', `openEnrollmentForm({studentId:${s.id}})`, 'green', 'fa-user-check')}
      ${btn('Record Payment', `openPaymentForm({studentId:${s.id}})`, 'dark', 'fa-dollar-sign')}
      ${btn('Edit Student', `openStudentForm(${s.id})`)}
      ${btn('Transfer Branch', `openTransferBranch(${s.id})`, 'amber', 'fa-arrow-right-arrow-left')}
    </div>
    <h4 class="font-black text-slate-900 mb-3">Enrollments</h4>
    ${enrollments.length ? tableWrap(['Course', 'Intake', 'Section', 'Fees', 'Balance', 'Status'],
      enrollments.map(e => `<tr>
        <td class="px-4 py-3 font-bold">${esc(e.courseName)}<span class="block text-xs text-slate-400 font-normal">${esc(e.categoryName || '')}</span></td>
        <td class="px-4 py-3">${esc(e.intakeName)}</td>
        <td class="px-4 py-3">${esc(e.primarySectionName || 'Unassigned')}
          ${(e.schedules || []).map(sc => `<span class="block text-xs text-slate-400">${esc(sc.dayOfWeek)} ${esc(sc.timeSlot)} · ${esc(sc.room)}</span>`).join('')}</td>
        <td class="px-4 py-3">${money(e.totalPaid)} / ${money(e.totalExpectedAmount)}</td>
        <td class="px-4 py-3 font-bold">${money(e.remainingBalance)}</td>
        <td class="px-4 py-3">${statusBadge(e.status)} ${statusBadge(e.paymentStatus)}</td></tr>`).join(''))
      : '<p class="text-sm text-slate-500 mb-4">No enrollments yet.</p>'}
    ${enrollments.map(e => {
      const ledger = e.monthlyLedger || {};
      const months = ledger.months || [];
      if (!months.length && !(ledger.missingMonths || []).length) return '';
      return `<div class="mt-4">
        <p class="text-sm font-bold text-slate-700 mb-2">${esc(e.courseName)}${e.intakeName ? ' · ' + esc(e.intakeName) : ''} — monthly fees
          ${ledger.currentMonthOutstanding !== undefined && ledger.currentMonthOutstanding !== null
            ? `<span class="font-normal text-slate-500">· current month outstanding <strong class="text-rose-600">${money(ledger.currentMonthOutstanding)}</strong></span>` : ''}</p>
        ${(ledger.missingMonths || []).length ? `<div class="mb-2 flex flex-wrap items-center gap-2"><span class="text-xs font-bold text-rose-700">Missing:</span>${missingChips(ledger.missingMonths)}</div>` : ''}
        ${months.length ? tableWrap(['Month', 'Expected', 'Paid', 'Balance', 'Status'],
          months.map(m => {
            const missing = /missing|unpaid|overdue/i.test(String(m.status || '')) || (num(m.balance) > 0 && !m.isCurrentMonth && /partial/i.test(String(m.status || '')));
            return `<tr class="${missing ? 'bg-rose-50' : (m.isCurrentMonth ? 'bg-amber-50' : '')}">
              <td class="px-4 py-2.5 font-bold">${esc(m.monthLabel || formatFeeMonth(m.month) || m.label || '—')}${m.label && m.monthLabel && m.label !== m.monthLabel ? `<span class="block text-xs text-slate-400 font-normal">${esc(m.label)}</span>` : ''}${m.isCurrentMonth ? ' ' + badge('Current', 'amber') : ''}</td>
              <td class="px-4 py-2.5">${money(m.expected)}</td>
              <td class="px-4 py-2.5">${money(m.paid)}</td>
              <td class="px-4 py-2.5 font-bold ${num(m.balance) > 0 ? 'text-rose-600' : 'text-emerald-700'}">${money(m.balance)}</td>
              <td class="px-4 py-2.5">${statusBadge(m.status || (num(m.balance) > 0 ? 'Unpaid' : 'Paid'))}</td></tr>`;
          }).join('')) : ''}
      </div>`;
    }).join('')}
    <h4 class="font-black text-slate-900 mt-6 mb-3">Payments</h4>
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
    <h4 class="font-black text-slate-900 mt-6 mb-3">Exam Results</h4>
    ${exams.length ? tableWrap(['Exam', 'Course', 'Module', 'Marks', 'Percentage', 'Grade', 'Result'],
      exams.map(r => `<tr><td class="px-4 py-3 font-bold">${esc(r.examTitle)}</td>
        <td class="px-4 py-3">${esc(r.courseName || '—')}</td>
        <td class="px-4 py-3">${esc(r.moduleName || '—')}</td>
        <td class="px-4 py-3">${num(r.marksObtained)} / ${num(r.maxMarks)}</td>
        <td class="px-4 py-3">${num(r.percentage).toFixed(2)}%</td>
        <td class="px-4 py-3 font-black">${esc(r.grade)}</td>
        <td class="px-4 py-3">${statusBadge(r.isPass ? 'Passed' : 'Failed')}</td></tr>`).join(''))
      : '<p class="text-sm text-slate-500 mb-4">No exam results yet.</p>'}
    <h4 class="font-black text-slate-900 mt-6 mb-3">Certificates</h4>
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
      Enrollment, payment history, balances and unpaid months are preserved.</p>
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
    showToast('Student transferred. History, balances and unpaid months preserved.', 'success');
    await reload(['students', 'enrollments', 'payments', 'dashboard']);
    renderCurrentView();
  }));
}

// --------------------------------------------------------------- enrollments
function bulkSectionOptions(targetIntakeId, selected = '') {
  const options = [{ value: '', label: 'No section (keep / unassigned)' }];
  (state.sections || [])
    .filter(sec => sec.status === 'Active' && (!targetIntakeId || sec.intakeId === num(targetIntakeId)))
    .forEach(sec => options.push({
      value: sec.id,
      label: `${sec.sectionName} · ${sec.courseName} · ${sec.intakeName}`
    }));
  return selectInput('bulkTargetSection', options, selected,
    'onchange="ui.bulkTargetSection=this.value"');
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
  document.querySelectorAll('.enrollment-check').forEach(cb => { cb.checked = checked; });
  updateBulkCount();
}
function refreshBulkSections(select) {
  ui.bulkTargetIntake = select.value;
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
      Current-month outstanding for the cashier:</p>
      ${moved.length ? tableWrap(['Student', 'Course / Batch', 'Current Month Outstanding', 'Missing Months'],
        moved.map(m => `<tr>
          <td class="px-4 py-3"><span class="font-bold text-slate-900">${esc(m.studentName || '—')}</span>
            <span class="block text-xs text-slate-400 font-mono">${esc(m.studentCode || '')}${m.studentPhone ? ' · ' + esc(m.studentPhone) : ''}</span></td>
          <td class="px-4 py-3">${esc(m.courseName || '—')}<span class="block text-xs text-slate-400">${esc(m.intakeName || '')}</span></td>
          <td class="px-4 py-3 font-black ${num(m.currentMonthOutstanding) > 0 ? 'text-rose-600' : 'text-emerald-700'}">${money(m.currentMonthOutstanding)}</td>
          <td class="px-4 py-3">${missingChips(m.missingMonths)}</td></tr>`).join(''))
      : '<p class="text-sm text-slate-500">Move completed.</p>'}`,
      btn('Close', 'closeModal()', 'green')), true);
  } catch (err) { showToast(err.message, 'error'); }
}
function renderEnrollments() {
  const term = ui.enrollmentSearch.toLowerCase();
  const rows = state.enrollments.filter(e =>
    (!ui.enrollmentStatus || e.status === ui.enrollmentStatus) &&
    (!term || [e.studentName, e.studentCode, e.courseName, e.intakeName, e.branchName].join(' ').toLowerCase().includes(term)));
  ui.visibleEnrollmentIds = rows.map(e => e.id);
  return pageHeader('Enrollments', `${rows.length} of ${state.enrollments.length} enrollments`,
      btn('New Enrollment', 'openEnrollmentForm()', 'green', 'fa-user-check')) + `
    <div class="flex flex-wrap gap-3 mb-4">
      ${searchBox(ui.enrollmentSearch, "ui.enrollmentSearch=this.value;renderCurrentViewKeepFocus(this)", 'Search student, course or intake…')}
      <select onchange="ui.enrollmentStatus=this.value;renderCurrentView()" class="border border-slate-300 rounded-xl px-3 py-2.5 text-sm bg-white">
        ${['', 'Active', 'Suspended', 'Completed', 'Dropped'].map(s =>
          `<option value="${s}" ${ui.enrollmentStatus === s ? 'selected' : ''}>${s || 'All statuses'}</option>`).join('')}
      </select>
    </div>
    <div class="bg-white rounded-2xl border border-slate-200 p-4 mb-4">
      <div class="flex flex-wrap items-end gap-3">
        <label class="flex items-center gap-2 text-sm font-bold text-slate-700 pb-2.5">
          <input type="checkbox" onchange="selectAllEnrollments(this.checked)" class="w-4 h-4 accent-emerald-600">
          Select all <span id="bulk-count" class="text-slate-400 font-semibold">${Object.keys(ui.enrollmentChecked).length} selected</span>
        </label>
        <div class="flex-1 min-w-[180px]">${field('Move to batch', selectInput('bulkTargetIntake',
          [{ value: '', label: 'Select target batch…' }, ...state.intakes.map(i => ({ value: i.id, label: i.name }))],
          ui.bulkTargetIntake, 'onchange="refreshBulkSections(this)"'))}</div>
        <div class="flex-1 min-w-[180px]">${field('Target section (optional)',
          `<span id="bulk-section-wrap">${bulkSectionOptions(ui.bulkTargetIntake, ui.bulkTargetSection)}</span>`)}</div>
        <button type="button" onclick="bulkMoveEnrollments()" class="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow">
          <i class="fa-solid fa-arrow-right-arrow-left"></i> Move selected</button>
      </div>
      <p class="text-xs text-slate-400 mt-2">Payment history, outstanding balances and unpaid months move with each student.</p>
    </div>
    ${rows.length ? tableWrap(['Select', 'Student', 'Course / Intake', 'Section', 'Fees', 'Balance', 'Status', 'Actions'],
      rows.map(e => `<tr class="hover:bg-slate-50">
        <td class="px-4 py-3"><input type="checkbox" class="enrollment-check w-4 h-4 accent-emerald-600"
          ${ui.enrollmentChecked[e.id] ? 'checked' : ''} onchange="toggleEnrollmentCheck(${e.id}, this.checked)"
          aria-label="Select ${esc(e.studentName)}"></td>
        <td class="px-4 py-3"><button class="font-bold text-slate-900 hover:underline" onclick="viewStudent(${e.studentId})">${esc(e.studentName)}</button>
          <span class="block text-xs text-slate-400 font-mono">${esc(e.studentCode)}</span></td>
        <td class="px-4 py-3">${esc(e.courseName)}<span class="block text-xs text-slate-400">${esc(e.intakeName)} · ${esc(e.scheduleType)}</span></td>
        <td class="px-4 py-3">${esc(e.sectionName || 'Unassigned')}<span class="block text-xs text-slate-400">${esc(e.roomName || '')} ${esc(e.instructorName || '')}</span></td>
        <td class="px-4 py-3">${money(e.totalPaid)} / ${money(e.totalExpectedAmount)}</td>
        <td class="px-4 py-3 font-bold ${num(e.remainingBalance) > 0 ? 'text-rose-600' : 'text-emerald-700'}">${money(e.remainingBalance)}</td>
        <td class="px-4 py-3">${statusBadge(e.status)} ${statusBadge(e.paymentStatus)}</td>
        <td class="px-4 py-3"><div class="flex flex-wrap gap-1.5 justify-end">
          ${num(e.remainingBalance) > 0 ? btn('Pay', `openPaymentForm({enrollmentId:${e.id}})`, 'green') : ''}
          ${btn('Edit', `openEnrollmentForm({enrollmentId:${e.id}})`)}
          ${btn('Section', `openAssignSection(${e.id})`)}
          ${isAdmin() ? btn('Delete', `deleteEnrollment(${e.id})`, 'red') : ''}
        </div></td></tr>`).join(''))
    : emptyState('fa-user-check', 'No enrollments found', 'Create an enrollment or clear the search.',
        `<div class="mt-4">${btn('New Enrollment', 'openEnrollmentForm()', 'green', 'fa-user-check')}</div>`)}`;
}

function sectionOptions(courseId, intakeId, selected = '') {
  const options = [{ value: '', label: 'No section yet' }];
  state.sections
    .filter(s => s.status === 'Active' && (!courseId || s.courseId === num(courseId)) && (!intakeId || s.intakeId === num(intakeId)))
    .forEach(s => options.push({
      value: s.id,
      label: `${s.sectionName} · ${s.courseName} · ${s.intakeName} (${num(s.enrolledCount)}/${num(s.maxCapacity)})`
    }));
  return selectInput('primarySectionId', options, selected);
}

function openEnrollmentForm(preset = {}) {
  const existing = preset.enrollmentId ? state.enrollments.find(e => e.id === preset.enrollmentId) : null;
  const studentId = existing?.studentId || preset.studentId || '';
  const courseId = existing?.courseId || preset.courseId || state.courses.find(c => c.isActive)?.id || '';
  const intakeId = existing?.intakeId || preset.intakeId || state.intakes.find(i => i.registrationOpen)?.id || '';
  const course = state.courses.find(c => c.id === num(courseId));
  openModal(modalShell(existing ? 'Edit Enrollment' : 'New Enrollment', `
    <form id="enrollment-form" class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      ${field('Student *', selectInput('studentId',
        [{ value: '', label: 'Select student…' }, ...state.students.filter(s => s.status === 'Active' || s.id === num(studentId))
          .map(s => ({ value: s.id, label: `${s.fullName} (${s.studentId})` }))], studentId, 'required'))}
      ${field('Course *', selectInput('courseId',
        state.courses.filter(c => c.isActive || c.id === num(courseId))
          .map(c => ({ value: c.id, label: `${c.name} — ${money(c.defaultFee)}` })), courseId,
        'required onchange="refreshEnrollmentSections(this.form);refreshFirstPayment(this.form)"'))}
      ${field('Intake *', selectInput('intakeId',
        state.intakes.map(i => ({ value: i.id, label: i.name + (i.registrationOpen ? ' (open)' : ' (closed)') })),
        intakeId, 'required onchange="refreshEnrollmentSections(this.form)"'))}
      ${field('Class section', `<span id="enrollment-section-wrap">${sectionOptions(courseId, intakeId, existing?.primarySectionId || '')}</span>`)}
      ${field('Schedule type', selectInput('scheduleType', ['Normal', 'Weekend'],
        existing?.scheduleType || (course?.defaultScheduleType === 'Weekend' ? 'Weekend' : 'Normal')))}
      ${field('Start date', dateInput('startDate', existing?.startDate || todayInput()))}
      ${existing
        ? field('Discount ($)', numberInput('discount', existing?.discount ?? 0, 'min="0" step="0.01"'))
        : firstPaymentFields(courseId)}
      <div class="sm:col-span-2 flex gap-3 justify-end">${formButtons(existing ? 'Save Changes' : 'Create Enrollment')}</div>
    </form>`));
  document.getElementById('enrollment-form').addEventListener('submit', event => submitForm(event, async fd => {
    const chosenCourse = state.courses.find(c => c.id === num(fd.get('courseId')));
    const startDate = fd.get('startDate') || todayInput();
    const body = {
      studentId: num(fd.get('studentId')), courseId: num(fd.get('courseId')),
      intakeId: num(fd.get('intakeId')),
      primarySectionId: fd.get('primarySectionId') ? num(fd.get('primarySectionId')) : null,
      scheduleType: fd.get('scheduleType'), status: existing?.status || 'Active',
      startDate, expectedEndDate: existing?.expectedEndDate || startDate,
      tuitionFee: existing ? num(existing.tuitionFee) : num(chosenCourse?.defaultFee ?? 0),
      certificateFee: 0, // certificate included in course total (Basic $42)
      discount: num(fd.get('discount'))
    };
    if (existing) {
      await apiJson(`/api/enrollments/${existing.id}`, 'PUT', body);
      closeModal();
      showToast('Enrollment updated.', 'success');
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
function refreshEnrollmentSections(form) {
  const courseId = form.querySelector('[name="courseId"]').value;
  const intakeId = form.querySelector('[name="intakeId"]').value;
  document.getElementById('enrollment-section-wrap').innerHTML = sectionOptions(courseId, intakeId);
}

function openAssignSection(enrollmentId) {
  const e = state.enrollments.find(x => x.id === enrollmentId);
  if (!e) return;
  openModal(modalShell('Assign Class Section', `
    <form id="assign-form" class="space-y-4">
      <p class="text-sm text-slate-600">${esc(e.studentName)} · ${esc(e.courseName)} · ${esc(e.intakeName)}</p>
      ${field('Section', sectionOptions(e.courseId, e.intakeId, e.primarySectionId || ''))}
      <div class="flex gap-3 justify-end">${formButtons('Assign Section')}</div>
    </form>`));
  document.getElementById('assign-form').addEventListener('submit', event => submitForm(event, async fd => {
    await apiJson(`/api/enrollments/${enrollmentId}/assign-section`, 'POST', {
      classSectionId: fd.get('primarySectionId') ? num(fd.get('primarySectionId')) : null
    });
    closeModal();
    showToast('Section assigned.', 'success');
    await reload(['enrollments', 'sections']);
    renderCurrentView();
  }));
}

async function deleteEnrollment(enrollmentId) {
  if (!await confirmAction('Delete Enrollment',
    'Delete this enrollment? This only works if it has no payments, exam results or certificates.', 'Delete')) return;
  try {
    await apiJson(`/api/enrollments/${enrollmentId}`, 'DELETE');
    showToast('Enrollment deleted.', 'success');
    await reload(['enrollments', 'students', 'sections', 'dashboard']);
    renderCurrentView();
  } catch (err) { showToast(err.message, 'error'); }
}

// ------------------------------------------------------------- class sections
function renderClasses() {
  return pageHeader('Class Sections', `${state.sections.length} sections`,
      isAdmin() ? btn('Add Section', 'openSectionForm()', 'green', 'fa-plus') : '') +
    (state.sections.length ? `<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      ${state.sections.map(s => `<section class="bg-white rounded-2xl border border-slate-200 p-5">
        <div class="flex items-start justify-between gap-3">
          <div><h4 class="font-black text-slate-900">${esc(s.sectionName)}</h4>
          <p class="text-sm text-slate-500">${esc(s.courseName)}${s.moduleName ? ' · ' + esc(s.moduleName) : ''}</p>
          <p class="text-xs text-slate-400">${esc(s.intakeName)} · ${esc(s.roomName || 'No room')} · ${esc(s.instructorName || 'No instructor')}</p>
          ${s.branchName ? `<p class="mt-1.5">${branchBadge(s.branchName)}</p>` : ''}</div>
          ${statusBadge(s.status)}
        </div>
        <div class="mt-4">
          <div class="flex justify-between text-xs font-bold text-slate-500 mb-1">
            <span>${num(s.enrolledCount)} enrolled</span><span>${num(s.availableSeats)} seats left of ${num(s.maxCapacity)}</span></div>
          <div class="h-2 bg-slate-100 rounded-full overflow-hidden">
            <div class="h-full bg-emerald-500" style="width:${s.maxCapacity ? Math.min(100, num(s.enrolledCount) / num(s.maxCapacity) * 100) : 0}%"></div></div>
        </div>
        <div class="mt-4 space-y-2">
          ${(s.schedules || []).length ? s.schedules.map(sc => `
            <div class="flex flex-wrap items-center justify-between gap-2 bg-slate-50 rounded-xl px-3 py-2 text-sm">
              <span><strong>${esc(sc.dayOfWeek)}</strong> · ${esc(sc.timeSlot)} · ${esc(sc.roomName || '—')} · ${esc(sc.instructorName || '—')}</span>
              ${isAdmin() ? `<span class="flex gap-1.5">${btn('Edit', `openScheduleForm(${s.id}, ${sc.id})`)}${btn('Delete', `deleteSchedule(${sc.id})`, 'red')}</span>` : ''}
            </div>`).join('') : '<p class="text-sm text-slate-500">No schedule yet.</p>'}
        </div>
        <div class="flex flex-wrap gap-2 mt-4">
          ${btn('Students', `viewSectionStudents(${s.id})`)}
          ${isAdmin() ? btn('Add Schedule', `openScheduleForm(${s.id})`, 'dark', 'fa-calendar-plus') : ''}
          ${isAdmin() ? btn('Edit', `openSectionForm(${s.id})`) : ''}
          ${isAdmin() ? btn('Delete', `deleteSection(${s.id})`, 'red') : ''}
        </div>
      </section>`).join('')}</div>`
    : emptyState('fa-presentation', 'No class sections yet', 'Create a section, then add its weekly schedule.',
        isAdmin() ? `<div class="mt-4">${btn('Add Section', 'openSectionForm()', 'green', 'fa-plus')}</div>` : ''));
}

function openSectionForm(sectionId = null) {
  const s = sectionId ? state.sections.find(x => x.id === sectionId) : null;
  const courseId = s?.courseId || state.courses.find(c => c.isActive)?.id || '';
  const modules = state.courses.find(c => c.id === num(courseId))?.modules || [];
  openModal(modalShell(s ? 'Edit Class Section' : 'Add Class Section', `
    <form id="section-form" class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      ${field('Section name *', textInput('sectionName', s?.sectionName || '', 'required maxlength="80" placeholder="Section A"'))}
      ${field('Course *', selectInput('courseId',
        state.courses.filter(c => c.isActive || c.id === num(courseId)).map(c => ({ value: c.id, label: c.name })),
        courseId, 'required onchange="refreshSectionModules(this.form)"'))}
      ${field('Module', `<span id="section-module-wrap">${selectInput('moduleId',
        [{ value: '', label: 'Whole course' }, ...modules.map(m => ({ value: m.id, label: m.name }))], s?.moduleId || '')}</span>`)}
      ${field('Intake *', selectInput('intakeId', state.intakes.map(i => ({ value: i.id, label: i.name })), s?.intakeId || '', 'required'))}
      ${field('Max capacity *', numberInput('maxCapacity', s?.maxCapacity ?? 30, 'required min="1" max="10000"'))}
      ${field('Room', selectInput('roomId',
        [{ value: '', label: 'No default room' }, ...state.rooms.filter(r => r.status === 'Available' || r.id === s?.roomId)
          .map(r => ({ value: r.id, label: `${r.name} (${r.capacity} seats)` }))], s?.roomId || ''))}
      ${field('Instructor', selectInput('instructorId',
        [{ value: '', label: 'No default instructor' }, ...state.instructors.filter(i => i.status === 'Active' || i.id === s?.instructorId)
          .map(i => ({ value: i.id, label: i.name }))], s?.instructorId || ''))}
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
function refreshSectionModules(form) {
  const course = state.courses.find(c => c.id === num(form.querySelector('[name="courseId"]').value));
  document.getElementById('section-module-wrap').innerHTML = selectInput('moduleId',
    [{ value: '', label: 'Whole course' }, ...(course?.modules || []).map(m => ({ value: m.id, label: m.name }))]);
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
async function viewSectionStudents(sectionId) {
  try {
    const section = await api(`/api/classsections/${sectionId}`);
    const students = section.students || [];
    openModal(modalShell(`${section.sectionName} Students`, students.length
      ? tableWrap(['Student', 'Phone', 'Status', 'Enrolled'],
          students.map(s => `<tr><td class="px-4 py-3"><span class="font-bold">${esc(s.fullName)}</span>
            <span class="block text-xs text-slate-400 font-mono">${esc(s.studentCode)}</span></td>
            <td class="px-4 py-3">${esc(s.phone || '—')}</td>
            <td class="px-4 py-3">${statusBadge(s.status)}</td>
            <td class="px-4 py-3">${fmtDate(s.enrolledAt)}</td></tr>`).join(''))
      : '<p class="text-sm text-slate-500">No students enrolled in this section yet.</p>'), true);
  } catch (err) { showToast(err.message, 'error'); }
}

function openScheduleForm(sectionId, scheduleId = null) {
  const section = state.sections.find(s => s.id === sectionId);
  const schedule = scheduleId ? (section?.schedules || []).find(sc => sc.id === scheduleId) : null;
  openModal(modalShell(schedule ? 'Edit Schedule' : 'Add Schedule', `
    <form id="schedule-form" class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <p class="sm:col-span-2 text-sm text-slate-600">${esc(section?.sectionName || '')} · ${esc(section?.courseName || '')} · ${esc(section?.intakeName || '')}</p>
      ${field('Day *', selectInput('dayOfWeek', DAYS, schedule?.dayOfWeek || 'Saturday', 'required'))}
      ${field('Time slot *', selectInput('timeSlotId',
        state.slots.filter(t => t.isActive).map(t => ({ value: t.id, label: `${t.name} (${t.sessionType})` })),
        schedule?.timeSlotId || '', 'required'))}
      ${field('Room', selectInput('roomId',
        [{ value: '', label: `Section default (${section?.roomName || 'none'})` },
         ...state.rooms.filter(r => r.status === 'Available').map(r => ({ value: r.id, label: `${r.name} (${r.capacity})` }))],
        schedule && schedule.roomId !== section?.roomId ? schedule.roomId : ''))}
      ${field('Instructor', selectInput('instructorId',
        [{ value: '', label: `Section default (${section?.instructorName || 'none'})` },
         ...state.instructors.filter(i => i.status === 'Active').map(i => ({ value: i.id, label: i.name }))],
        schedule && schedule.instructorId !== section?.instructorId ? schedule.instructorId : ''))}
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
    <div class="flex flex-wrap gap-2 mb-5">
      ${DAYS.map(d => {
        const count = days.find(x => x.day === d)?.totalClasses || 0;
        return `<button onclick="ui.timetableDay='${d}';renderCurrentView()"
          class="px-4 py-2 rounded-xl text-sm font-bold ${d === selected ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}">
          ${d} <span class="opacity-60">(${count})</span></button>`;
      }).join('')}
    </div>
    ${(day.timeSlots || []).length ? `<div class="space-y-4">${day.timeSlots.map(slot => `
      <section class="bg-white rounded-2xl border border-slate-200 p-5">
        <div class="flex flex-wrap items-center gap-3 mb-4">
          <h4 class="font-black text-slate-900">${esc(slot.timeSlotName)}</h4>
          ${badge(slot.sessionType, 'slate')}
          ${slot.hasParallelClasses ? badge(`${slot.parallelCount} parallel classes`, 'amber') : ''}
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          ${(slot.classes || []).map(c => `<div class="border border-slate-100 bg-slate-50/60 rounded-2xl p-4">
            <p class="font-black text-slate-900">${esc(c.courseName)}</p>
            <p class="text-sm text-slate-500">${esc(c.moduleName || c.categoryName || '')}</p>
            <p class="text-xs text-slate-500 mt-2">${esc(c.sectionName)} · ${esc(c.intakeName)}</p>
            <p class="text-xs text-slate-500">${esc(c.roomName)} · ${esc(c.instructorName)}</p>
          </div>`).join('')}
        </div>
      </section>`).join('')}</div>`
    : emptyState('fa-calendar-clock', `No classes on ${selected}`, 'Add a schedule from Class Sections to fill this day.')}`;
}


// ---------------------------------------------------------------- attendance
let attendanceSeq = 0;
function renderAttendance() {
  if (!ui.attendanceDate) ui.attendanceDate = todayInput();
  return pageHeader('Attendance', 'Diploma in ICT sections only — mark the whole class, then save') + `
    <div class="flex flex-wrap items-end gap-3 mb-5">
      <div>${field('Date', `<input type="date" value="${esc(ui.attendanceDate)}"
        onchange="ui.attendanceDate=this.value;ui.attendanceSectionId='';loadAttendance()" class="${inputCls}">`)}</div>
      <div class="flex-1 min-w-[220px]">${field('Class section',
        `<span id="attendance-section-select"><select class="${inputCls}" disabled><option>Loading sections…</option></select></span>`)}</div>
    </div>
    <div id="attendance-sections" class="mb-5"><p class="text-sm text-slate-500">Loading Diploma in ICT sections…</p></div>
    <div id="attendance-grid"></div>`;
}
async function loadAttendance() {
  const seq = ++attendanceSeq;
  const date = ui.attendanceDate || todayInput();
  let sections;
  try {
    const data = await api(`/api/attendance/sections?date=${encodeURIComponent(date)}`);
    sections = Array.isArray(data) ? data : (data?.sections || data?.items || []);
  } catch (err) {
    if (seq !== attendanceSeq || currentView() !== 'attendance') return;
    const box = document.getElementById('attendance-sections');
    if (box) box.innerHTML = `<p class="text-sm text-rose-700 font-semibold">Attendance sections could not be loaded: ${esc(err.message)}</p>`;
    return;
  }
  if (seq !== attendanceSeq || currentView() !== 'attendance') return;
  state.attendanceSections = sections;
  if (!sections.some(sec => String(sec.sectionId) === String(ui.attendanceSectionId))) {
    ui.attendanceSectionId = sections[0]?.sectionId ?? '';
  }
  const selectWrap = document.getElementById('attendance-section-select');
  if (selectWrap) {
    selectWrap.innerHTML = `<select class="${inputCls}" onchange="ui.attendanceSectionId=this.value;loadAttendanceGrid();renderAttendanceSections()">
      ${sections.length ? sections.map(sec =>
        `<option value="${esc(sec.sectionId)}" ${String(sec.sectionId) === String(ui.attendanceSectionId) ? 'selected' : ''}>${esc(sec.sectionName)} · ${esc(sec.courseName || '')}${sec.intakeName ? ' · ' + esc(sec.intakeName) : ''}</option>`).join('')
        : '<option value="">No Diploma in ICT sections</option>'}
    </select>`;
  }
  renderAttendanceSections();
  await loadAttendanceGrid(seq);
}
function renderAttendanceSections() {
  const box = document.getElementById('attendance-sections');
  if (!box) return;
  const sections = state.attendanceSections || [];
  box.innerHTML = sections.length ? `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
    ${sections.map(sec => `<button type="button" onclick="ui.attendanceSectionId='${esc(sec.sectionId)}';loadAttendanceGrid();renderAttendanceSections();syncAttendanceSelect()"
      class="text-left bg-white rounded-2xl border p-4 transition ${String(sec.sectionId) === String(ui.attendanceSectionId) ? 'border-emerald-500 ring-2 ring-emerald-100' : 'border-slate-200 hover:border-emerald-300'}">
      <p class="font-black text-slate-900">${esc(sec.sectionName)}</p>
      <p class="text-sm text-slate-500">${esc(sec.courseName || '')}${sec.moduleName ? ' · ' + esc(sec.moduleName) : ''}</p>
      <p class="text-xs text-slate-400">${esc(sec.intakeName || '')}${sec.branchName ? ' · ' + esc(sec.branchName) : ''}</p>
      ${(sec.schedules || []).map(sc => `<p class="text-xs text-slate-500 mt-1.5"><strong>${esc(sc.dayOfWeek || '')}</strong> ${esc(sc.timeSlot || '')}${sc.roomName ? ' · ' + esc(sc.roomName) : ''}${sc.instructorName ? ' · ' + esc(sc.instructorName) : ''}</p>`).join('')}
      <p class="flex flex-wrap gap-1.5 mt-3">
        ${badge(`${num(sec.studentCount)} students`, 'slate')}
        ${badge(`${num(sec.presentCount)} present`, 'green')}
        ${badge(`${num(sec.absentCount)} absent`, 'red')}
        ${badge(`${num(sec.lateCount)} late`, 'amber')}
        ${badge(`${num(sec.markedCount)} marked`, 'blue')}
      </p>
    </button>`).join('')}</div>`
    : emptyState('fa-clipboard-check', 'No Diploma in ICT sections', 'Attendance is only for Diploma in ICT. Create an ICT class section to mark attendance.');
}
function syncAttendanceSelect() {
  const select = document.querySelector('#attendance-section-select select');
  if (select) select.value = String(ui.attendanceSectionId);
}
async function loadAttendanceGrid(parentSeq) {
  const seq = parentSeq ?? ++attendanceSeq;
  const box = document.getElementById('attendance-grid');
  if (!box) return;
  if (!ui.attendanceSectionId) { box.innerHTML = ''; return; }
  box.innerHTML = '<p class="text-sm text-slate-500">Loading students…</p>';
  let grid;
  try {
    grid = await api(`/api/attendance/grid?sectionId=${encodeURIComponent(ui.attendanceSectionId)}&date=${encodeURIComponent(ui.attendanceDate || todayInput())}`);
  } catch (err) {
    if (seq !== attendanceSeq || currentView() !== 'attendance') return;
    box.innerHTML = `<p class="text-sm text-rose-700 font-semibold">Attendance grid could not be loaded: ${esc(err.message)}</p>`;
    return;
  }
  if (seq !== attendanceSeq || currentView() !== 'attendance') return;
  state.attendanceGrid = grid;
  const students = grid?.students || [];
  const section = grid?.section || {};
  box.innerHTML = `
    <section class="bg-white rounded-2xl border border-slate-200 p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 class="font-black text-slate-900">${esc(section.sectionName || 'Class')} · ${fmtDate(grid?.date || ui.attendanceDate)}</h4>
          <p id="attendance-summary" class="text-sm text-slate-500 mt-1"></p>
        </div>
        <div class="flex flex-wrap gap-2">
          ${btn('Mark all Present', 'markAllPresent()', 'slate', 'fa-check-double')}
          ${btn('Save Attendance', 'saveAttendance()', 'green', 'fa-floppy-disk')}
        </div>
      </div>
      ${students.length ? tableWrap(['Student Code', 'Student', 'Status'],
        students.map(st => `<tr class="hover:bg-slate-50">
          <td class="px-4 py-2.5 font-mono text-xs font-bold">${esc(st.studentCode || '—')}</td>
          <td class="px-4 py-2.5 font-bold text-slate-900">${esc(st.studentName || '—')}</td>
          <td class="px-4 py-2.5"><select class="attendance-status border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white"
            data-student-id="${esc(st.studentId)}" data-enrollment-id="${esc(st.enrollmentId ?? '')}"
            onchange="updateAttendanceSummary()">
            ${['Present', 'Absent', 'Late', 'Excused'].map(status =>
              `<option ${status === (st.status || 'Present') ? 'selected' : ''}>${status}</option>`).join('')}
          </select></td></tr>`).join(''))
      : '<p class="text-sm text-slate-500">No students enrolled in this section.</p>'}
    </section>`;
  updateAttendanceSummary();
}
function updateAttendanceSummary() {
  const selects = [...document.querySelectorAll('.attendance-status')];
  const counts = { Present: 0, Absent: 0, Late: 0, Excused: 0 };
  selects.forEach(sel => { if (counts[sel.value] !== undefined) counts[sel.value]++; });
  const el = document.getElementById('attendance-summary');
  if (el) el.textContent = `${selects.length} students · ${counts.Present} present · ${counts.Absent} absent · ${counts.Late} late · ${counts.Excused} excused`;
}
function markAllPresent() {
  document.querySelectorAll('.attendance-status').forEach(sel => { sel.value = 'Present'; });
  updateAttendanceSummary();
}
async function saveAttendance() {
  const marks = [...document.querySelectorAll('.attendance-status')].map(sel => ({
    studentId: num(sel.dataset.studentId),
    enrollmentId: sel.dataset.enrollmentId ? num(sel.dataset.enrollmentId) : null,
    status: sel.value
  }));
  if (!ui.attendanceSectionId || !marks.length) { showToast('Nothing to save.', 'error'); return; }
  try {
    await apiJson('/api/attendance/mark', 'POST', {
      classSectionId: num(ui.attendanceSectionId),
      date: ui.attendanceDate || todayInput(),
      marks
    });
    showToast('Attendance saved.', 'success');
    await loadAttendance();
  } catch (err) { showToast(err.message, 'error'); }
}

// ------------------------------------------------------------------- courses
function renderCourses() {
  const term = ui.courseSearch.toLowerCase();
  const courses = state.courses.filter(c => !term ||
    [c.name, c.code, c.categoryName].join(' ').toLowerCase().includes(term));
  return pageHeader('Courses & Curricula', `${state.courses.length} courses in ${state.categories.length} categories`,
      isAdmin() ? btn('Add Category', 'openCategoryForm()', 'dark', 'fa-layer-group') +
        btn('Add Course', 'openCourseForm()', 'green', 'fa-plus') : '') + `
    <div class="flex flex-wrap gap-3 mb-5">
      ${searchBox(ui.courseSearch, "ui.courseSearch=this.value;renderCurrentViewKeepFocus(this)", 'Search courses…')}
    </div>
    <div class="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
      ${state.categories.map(cat => `<section class="bg-white rounded-2xl border border-slate-200 p-5">
        <div class="flex items-start justify-between gap-2">
          <div><h4 class="font-black text-slate-900">${esc(cat.name)}</h4>
          <p class="text-xs text-slate-400 font-mono">${esc(cat.code)} · ${num(cat.coursesCount)} courses</p></div>
          ${badge(cat.hasExams ? 'Has exams' : 'No exams', cat.hasExams ? 'blue' : 'amber')}
        </div>
        <p class="text-sm text-slate-500 mt-3">${esc(cat.description || '')}</p>
        <p class="text-xs text-slate-400 mt-2">${esc(cat.defaultDays || '')}</p>
        ${isAdmin() ? `<div class="flex gap-2 mt-4">${btn('Edit', `openCategoryForm(${cat.id})`)}${btn('Delete', `deleteCategory(${cat.id})`, 'red')}</div>` : ''}
      </section>`).join('')}
    </div>
    ${courses.length ? `<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      ${courses.map(c => `<section class="bg-white rounded-2xl border border-slate-200 p-5 ${c.isActive ? '' : 'opacity-60'}">
        <div class="flex items-start justify-between gap-3">
          <div><h4 class="font-black text-slate-900">${esc(c.name)}</h4>
          <p class="text-xs text-slate-400 font-mono">${esc(c.code)} · ${esc(c.categoryName)}</p></div>
          ${statusBadge(c.isActive ? 'Active' : 'Inactive')}
        </div>
        <p class="text-sm text-slate-500 mt-3">${esc(c.description || '')}</p>
        <div class="flex flex-wrap gap-2 mt-3">
          ${badge(money(c.defaultFee), 'green')}
          ${badge(c.defaultScheduleType, 'slate')}${badge(c.hasExams ? 'Exams' : 'No exams', c.hasExams ? 'blue' : 'amber')}
          ${badge(`${num(c.totalEnrollments)} enrollments`, 'slate')}${branchBadge(c.branchName)}
        </div>
        <div class="mt-4 space-y-2">
          ${(c.modules || []).map(m => `<div class="flex flex-wrap items-center justify-between gap-2 bg-slate-50 rounded-xl px-3 py-2 text-sm">
            <span><strong>${num(m.sequenceOrder)}.</strong> ${esc(m.name)}
              ${m.examRequired ? badge('exam', 'blue') : ''}</span>
          </div>`).join('') || '<p class="text-sm text-slate-500">No modules yet.</p>'}
        </div>
        ${isAdmin() ? `<div class="flex flex-wrap gap-2 mt-4">
          ${btn('Edit Course', `openCourseForm(${c.id})`)}
          ${btn('Delete', `deleteCourse(${c.id})`, 'red')}
        </div>` : ''}
      </section>`).join('')}</div>`
    : emptyState('fa-book-open', 'No courses found', 'Add a course or clear the search.')}`;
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
      ${field('Category *', selectInput('categoryId',
        state.categories.map(cat => ({ value: cat.id, label: cat.name })), c?.categoryId || '', 'required'))}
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
  const rows = state.intakes.filter(i => String(num(i.year) || new Date(i.startDate).getFullYear()) === year);
  return pageHeader('Intakes / Cohorts', `${state.intakes.length} intake batches`,
      isAdmin() ? btn('New Intake', 'openIntakeForm()', 'green', 'fa-calendar-plus') : '') + `
    <div class="flex flex-wrap gap-2 mb-5">
      ${years.map(y => `<button onclick="ui.intakeYear='${y}';renderCurrentView()"
        class="px-4 py-2 rounded-xl text-sm font-bold ${String(y) === year ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}">${y}</button>`).join('')}
    </div>
    ${rows.length ? `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      ${rows.map(i => `<section class="bg-white rounded-2xl border border-slate-200 p-5">
        <div class="flex items-start justify-between gap-2">
          <div><h4 class="font-black text-slate-900">${esc(i.name)}</h4>
          <p class="text-xs text-slate-400 font-mono">${esc(i.code)}</p>
          ${i.branchName ? `<p class="mt-1.5">${branchBadge(i.branchName)}</p>` : ''}</div>
          ${statusBadge(i.registrationOpen ? 'Open' : 'Closed')}
        </div>
        <p class="text-sm text-slate-500 mt-3">${fmtDate(i.startDate)} – ${fmtDate(i.endDate)}</p>
        <div class="grid grid-cols-3 gap-2 mt-4 text-center">
          ${[[num(i.totalStudentsEnrolled), 'Students'], [num(i.activeStudents), 'Active'], [num(i.totalSectionsCount), 'Sections']]
            .map(([v, l]) => `<div class="bg-slate-50 rounded-xl py-2"><p class="font-black">${v}</p><p class="text-[11px] text-slate-500 font-bold">${l}</p></div>`).join('')}
        </div>
        <p class="text-sm mt-4">Collected <strong class="text-emerald-700">${money(i.totalFeesCollected)}</strong>
          of ${money(i.totalFeesExpected)} · balance <strong>${money(i.remainingBalance)}</strong></p>
        <div class="flex flex-wrap gap-2 mt-4">
          ${btn('Enroll Student', `openEnrollmentForm({intakeId:${i.id}})`, 'green')}
          ${isAdmin() ? btn('Edit', `openIntakeForm(${i.id})`) : ''}
          ${isAdmin() ? btn('Delete', `deleteIntake(${i.id})`, 'red') : ''}
        </div>
      </section>`).join('')}</div>`
    : emptyState('fa-calendar-range', `No intakes in ${year}`, 'Create an intake batch for this year.',
        isAdmin() ? `<div class="mt-4">${btn('New Intake', 'openIntakeForm()', 'green', 'fa-calendar-plus')}</div>` : '')}`;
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
    ['Student', 'Course / Batch', 'Branch', 'Expected / Paid / Balance', 'Payment Status', 'Missing Months', 'Current Month Outstanding', ''],
    rows.map(l => `<tr class="hover:bg-slate-50">
      <td class="px-4 py-3"><span class="font-bold text-slate-900">${esc(l.studentName || '—')}</span>
        <span class="block text-xs text-slate-400 font-mono">${esc(l.studentCode || '')}${l.studentPhone ? ' · ' + esc(l.studentPhone) : ''}</span></td>
      <td class="px-4 py-3">${esc(l.courseName || '—')}<span class="block text-xs text-slate-400">${esc(l.intakeName || '')}</span></td>
      <td class="px-4 py-3">${esc(l.branchName || '—')}</td>
      <td class="px-4 py-3 whitespace-nowrap">${money(l.totalExpected)} / <span class="text-emerald-700 font-bold">${money(l.totalPaid)}</span> /
        <span class="font-black ${num(l.remainingBalance) > 0 ? 'text-rose-600' : 'text-emerald-700'}">${money(l.remainingBalance)}</span></td>
      <td class="px-4 py-3">${statusBadge(l.paymentStatus || '—')}</td>
      <td class="px-4 py-3">${missingChips(l.missingMonths)}</td>
      <td class="px-4 py-3 font-black ${num(l.currentMonthOutstanding) > 0 ? 'text-rose-600' : 'text-emerald-700'}">${money(l.currentMonthOutstanding)}</td>
      <td class="px-4 py-3 text-right">${num(l.remainingBalance) > 0 && l.enrollmentId ? btn('Pay', `openPaymentForm({enrollmentId:${num(l.enrollmentId)}})`, 'green') : ''}</td>
    </tr>`).join(''))
    : '<p class="text-sm text-slate-500">No monthly records match these filters.</p>';
}
function renderPayments() {
  const term = ui.paymentSearch.toLowerCase();
  const rows = state.payments.filter(p =>
    (!ui.paymentMethod || p.paymentMethod === ui.paymentMethod) &&
    (!ui.paymentCourse || num(p.courseId) === num(ui.paymentCourse) ||
      p.courseName === state.courses.find(c => c.id === num(ui.paymentCourse))?.name) &&
    (!ui.paymentIntake || num(p.intakeId) === num(ui.paymentIntake) ||
      p.intakeName === state.intakes.find(i => i.id === num(ui.paymentIntake))?.name) &&
    (!ui.paymentMonth || String(p.feeMonth || '').startsWith(ui.paymentMonth) ||
      String(p.paymentDate || '').startsWith(ui.paymentMonth)) &&
    (!term || [p.receiptNumber, p.studentName, p.studentCode, p.studentPhone, p.courseName, p.branchName, p.feeMonth]
      .join(' ').toLowerCase().includes(term)));
  const collected = state.payments.filter(p => !p.isVoided).reduce((sum, p) => sum + num(p.amount), 0);
  const filterCls = 'border border-slate-300 rounded-xl px-3 py-2.5 text-sm bg-white';
  return pageHeader('Payments Ledger', `${rows.length} payments · ${money(collected)} collected (excluding voided)`,
      btn('Record Payment', 'openPaymentForm()', 'green', 'fa-dollar-sign')) + `
    <section class="bg-white rounded-2xl border border-slate-200 p-5 mb-6">
      <h4 class="font-black text-slate-900 mb-1">Monthly Tracking</h4>
      <p class="text-sm text-slate-500 mb-4">Missing months and current-month outstanding per student.</p>
      <div class="flex flex-wrap gap-3 mb-4">
        <div class="relative flex-1 min-w-[200px]">
          <i class="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm"></i>
          <input value="${esc(ui.monthlySearch)}" oninput="ui.monthlySearch=this.value;loadMonthlyLedgers()"
            placeholder="Search student ID, name or phone…"
            class="w-full border border-slate-300 rounded-xl pl-10 pr-4 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
        </div>
        <select onchange="ui.monthlyCourse=this.value;loadMonthlyLedgers()" class="${filterCls}">
          <option value="">All courses</option>
          ${state.courses.map(c => `<option value="${c.id}" ${String(ui.monthlyCourse) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>
        <select onchange="ui.monthlyIntake=this.value;loadMonthlyLedgers()" class="${filterCls}">
          <option value="">All batches</option>
          ${state.intakes.map(i => `<option value="${i.id}" ${String(ui.monthlyIntake) === String(i.id) ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}
        </select>
        <input type="month" value="${esc(ui.monthlyMonth)}" onchange="ui.monthlyMonth=this.value;loadMonthlyLedgers()" class="${filterCls}">
        <label class="flex items-center gap-2 text-sm font-bold text-slate-700">
          <input type="checkbox" ${ui.monthlyMissingOnly ? 'checked' : ''}
            onchange="ui.monthlyMissingOnly=this.checked;loadMonthlyLedgers()" class="w-4 h-4 accent-emerald-600">
          Missing only</label>
      </div>
      <div id="monthly-results"><p class="text-sm text-slate-500">Loading monthly tracking…</p></div>
    </section>
    <h4 class="font-black text-slate-900 mb-3">Payments Ledger</h4>
    <div class="flex flex-wrap gap-3 mb-4">
      ${searchBox(ui.paymentSearch, "ui.paymentSearch=this.value;renderCurrentViewKeepFocus(this)", 'Search receipt, student, phone or course…')}
      <select onchange="ui.paymentCourse=this.value;renderCurrentView()" class="${filterCls}">
        <option value="">All courses</option>
        ${state.courses.map(c => `<option value="${c.id}" ${String(ui.paymentCourse) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
      </select>
      <select onchange="ui.paymentIntake=this.value;renderCurrentView()" class="${filterCls}">
        <option value="">All batches</option>
        ${state.intakes.map(i => `<option value="${i.id}" ${String(ui.paymentIntake) === String(i.id) ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}
      </select>
      <input type="month" value="${esc(ui.paymentMonth)}" onchange="ui.paymentMonth=this.value;renderCurrentView()" class="${filterCls}">
      <select onchange="ui.paymentMethod=this.value;renderCurrentView()" class="${filterCls}">
        <option value="">All methods</option>
        ${PAYMENT_METHODS.map(m => `<option ${ui.paymentMethod === m ? 'selected' : ''}>${m}</option>`).join('')}
      </select>
    </div>
    ${rows.length ? tableWrap(['Receipt', 'Student', 'Course / Intake', 'Fee Month', 'Branch', 'Date', 'Method', 'Amount', 'Balance After', 'Actions'],
      rows.map(p => `<tr class="hover:bg-slate-50 ${p.isVoided ? 'opacity-50' : ''}">
        <td class="px-4 py-3 font-mono text-xs font-bold">${esc(p.receiptNumber)}${p.isVoided ? ' ' + statusBadge('Voided') : ''}</td>
        <td class="px-4 py-3"><span class="font-bold text-slate-900">${esc(p.studentName)}</span>
          <span class="block text-xs text-slate-400 font-mono">${esc(p.studentCode)}${p.studentPhone ? ' · ' + esc(p.studentPhone) : ''}</span></td>
        <td class="px-4 py-3">${esc(p.courseName)}<span class="block text-xs text-slate-400">${esc(p.intakeName)}</span></td>
        <td class="px-4 py-3">${esc(formatFeeMonth(p.feeMonth))}</td>
        <td class="px-4 py-3">${esc(p.branchName || '—')}</td>
        <td class="px-4 py-3">${fmtDate(p.paymentDate)}<span class="block text-xs text-slate-400">by ${esc(p.recordedBy || '')}</span></td>
        <td class="px-4 py-3">${esc(p.paymentMethod)}</td>
        <td class="px-4 py-3 font-black ${p.isVoided ? 'line-through' : 'text-emerald-700'}">${money(p.amount)}</td>
        <td class="px-4 py-3">${money(p.remainingBalance)}</td>
        <td class="px-4 py-3"><div class="flex gap-1.5 justify-end">
          ${btn('Receipt', `showReceiptModal('${esc(p.receiptNumber)}')`)}
          ${isAdmin() && !p.isVoided ? btn('Void', `voidPayment(${p.id})`, 'red') : ''}
        </div></td></tr>`).join(''))
    : emptyState('fa-wallet', 'No payments found', 'Record a payment or clear the search.')}`;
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
      '<p class="text-sm text-slate-600">There is no enrollment with an outstanding balance to pay. Enroll a student first, or check that fees are not already settled.</p>',
      btn('Close', 'closeModal()')));
    return;
  }
  const idempotencyKey = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());
  openModal(modalShell('Record Payment', `
    <form id="payment-form" class="space-y-4">
      ${field('Enrollment *', selectInput('enrollmentId',
        options.map(e => ({ value: e.id, label: `${e.studentName} (${e.studentCode}) · ${e.courseName} · balance ${money(e.remainingBalance)}` })),
        selected.id, 'required onchange="refreshPaymentBalance(this.form)"'))}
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
      throw new Error(`Amount is more than the remaining balance of ${money(enrollment.remainingBalance)}.`);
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
  box.innerHTML = `Expected <strong>${money(enrollment.totalExpectedAmount)}</strong> ·
    Paid <strong class="text-emerald-700">${money(enrollment.totalPaid)}</strong> ·
    Remaining <strong class="text-rose-600">${money(enrollment.remainingBalance)}</strong>
    ${ledger ? `<span class="block mt-2">Current month outstanding <strong class="text-rose-600">${money(ledger.currentMonthOutstanding)}</strong></span>
      ${(ledger.missingMonths || []).length ? `<span class="flex flex-wrap items-center gap-2 mt-1.5"><span class="text-xs font-bold text-rose-700">Missing:</span>${missingChips(ledger.missingMonths)}</span>` : ''}` : ''}`;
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
      <p style="font-size:11px;color:#666">Thank you for studying at Tanaad College. This receipt is computer generated and valid without stamp.</p>
    </div>`;
  window.print();
}

// --------------------------------------------------------------------- exams
function renderExams() {
  const term = ui.examSearch.toLowerCase();
  const rows = state.exams.filter(e => !term ||
    [e.title, e.courseName, e.moduleName, e.intakeName].join(' ').toLowerCase().includes(term));
  return pageHeader('Exams & Grading', `${state.exams.length} exams`,
      isAdmin() ? btn('Schedule Exam', 'openExamForm()', 'green', 'fa-file-circle-plus') : '') + `
    <div class="flex flex-wrap gap-3 mb-4">
      ${searchBox(ui.examSearch, "ui.examSearch=this.value;renderCurrentViewKeepFocus(this)", 'Search exams…')}
    </div>
    ${rows.length ? `<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      ${rows.map(e => `<section class="bg-white rounded-2xl border border-slate-200 p-5">
        <div class="flex items-start justify-between gap-3">
          <div><h4 class="font-black text-slate-900">${esc(e.title)}</h4>
          <p class="text-sm text-slate-500">${esc(e.courseName)}${e.moduleName ? ' · ' + esc(e.moduleName) : ''}</p>
          <p class="text-xs text-slate-400">${esc(e.intakeName)} · ${fmtDate(e.examDate)}</p></div>
          ${badge(`Pass ${num(e.passMarks)} / ${num(e.maxMarks)}`, 'blue')}
        </div>
        <div class="grid grid-cols-4 gap-2 mt-4 text-center">
          ${[[num(e.totalCandidatesGraded ?? e.candidateCount), 'Graded'], [num(e.passedCount), 'Passed'],
             [num(e.failedCount), 'Failed'], [num(e.averageMarks).toFixed(1), 'Average']]
            .map(([v, l]) => `<div class="bg-slate-50 rounded-xl py-2"><p class="font-black">${v}</p><p class="text-[11px] text-slate-500 font-bold">${l}</p></div>`).join('')}
        </div>
        ${e.remarks ? `<p class="text-sm text-slate-500 mt-3">${esc(e.remarks)}</p>` : ''}
        <div class="flex flex-wrap gap-2 mt-4">
          ${btn('Results & Marks', `openExamResults(${e.id})`, 'dark', 'fa-list-check')}
          ${isAdmin() ? btn('Edit', `openExamForm(${e.id})`) : ''}
          ${isAdmin() ? btn('Delete', `deleteExam(${e.id})`, 'red') : ''}
        </div>
      </section>`).join('')}</div>`
    : emptyState('fa-file-check', 'No exams found', 'Schedule an exam for a course that has exams.',
        isAdmin() ? `<div class="mt-4">${btn('Schedule Exam', 'openExamForm()', 'green', 'fa-file-circle-plus')}</div>` : '')}`;
}

function examCourseOptions(selected) {
  return state.courses.filter(c => c.isActive && c.hasExams)
    .map(c => ({ value: c.id, label: c.name }));
}
function openExamForm(examId = null) {
  const e = examId ? state.exams.find(x => x.id === examId) : null;
  const courseId = e?.courseId || examCourseOptions()[0]?.value || '';
  const modules = (state.courses.find(c => c.id === num(courseId))?.modules || []).filter(m => m.examRequired);
  openModal(modalShell(e ? 'Edit Exam' : 'Schedule Exam', `
    <form id="exam-form" class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div class="sm:col-span-2">${field('Exam title *', textInput('title', e?.title || '', 'required maxlength="120"'))}</div>
      ${field('Course *', selectInput('courseId', examCourseOptions(), courseId,
        'required onchange="refreshExamModules(this.form)"'))}
      ${field('Module', `<span id="exam-module-wrap">${selectInput('moduleId',
        [{ value: '', label: 'Whole course' }, ...modules.map(m => ({ value: m.id, label: m.name }))], e?.moduleId || '')}</span>`)}
      ${field('Intake *', selectInput('intakeId', state.intakes.map(i => ({ value: i.id, label: i.name })), e?.intakeId || '', 'required'))}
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
  document.getElementById('exam-module-wrap').innerHTML = selectInput('moduleId',
    [{ value: '', label: 'Whole course' },
     ...(course?.modules || []).filter(m => m.examRequired).map(m => ({ value: m.id, label: m.name }))]);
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
      ${field('Student enrollment *', selectInput('enrollmentId',
        candidates.map(en => ({ value: en.id, label: `${en.studentName} (${en.studentCode})` })), '', 'required'))}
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
        <td class="px-4 py-3 font-black">${esc(r.grade)}</td>
        <td class="px-4 py-3">${statusBadge(r.isPass ? 'Passed' : 'Failed')}</td>
        <td class="px-4 py-3">${esc(r.remarks || '—')}</td>
        <td class="px-4 py-3 text-right">${isAdmin() ? btn('Delete', `deleteResult(${examId}, ${r.resultId ?? r.id})`, 'red') : ''}</td></tr>`).join(''))
    : '<p class="text-sm text-slate-500">No marks recorded yet. Choose a student above to record the first result.</p>'}
  `), true);
  document.getElementById('marks-form').addEventListener('submit', event => submitForm(event, async fd => {
    const enrollment = candidates.find(en => en.id === num(fd.get('enrollmentId')));
    if (!enrollment) throw new Error('Select a student enrollment.');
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
      (isAdmin() ? btn('Issue Certificate', 'openCertificateForm()', 'green', 'fa-award') : '') +
      btn('Verify Certificate', 'openVerifyCertificate()', 'dark', 'fa-magnifying-glass')) + `
    <div class="flex flex-wrap gap-3 mb-4">
      ${searchBox(ui.certificateSearch, "ui.certificateSearch=this.value;renderCurrentViewKeepFocus(this)", 'Search certificate, student or course…')}
    </div>
    ${rows.length ? `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      ${rows.map(c => `<section class="bg-white rounded-2xl border border-slate-200 p-5 ${c.isRevoked ? 'opacity-60' : ''}">
        <div class="flex items-start justify-between gap-2">
          <div class="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center text-xl"><i class="fa-solid fa-award"></i></div>
          ${statusBadge(c.isRevoked ? 'Revoked' : 'Active')}
        </div>
        <h4 class="font-black text-slate-900 mt-3">${esc(c.studentName)}</h4>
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
        'Certificates can be issued when an enrollment is Completed, fees are settled and exams are passed.',
        isAdmin() ? `<div class="mt-4">${btn('Issue Certificate', 'openCertificateForm()', 'green', 'fa-award')}</div>` : '')}`;
}

function openCertificateForm() {
  const eligible = state.enrollments.filter(e => e.status === 'Completed' && num(e.remainingBalance) <= 0);
  if (!eligible.length) {
    openModal(modalShell('Issue Certificate',
      '<p class="text-sm text-slate-600">No enrollment is ready for a certificate yet. The enrollment must be <strong>Completed</strong> with <strong>zero balance</strong> (and passed exams for exam courses). Complete the enrollment from the Enrollments page first.</p>',
      btn('Close', 'closeModal()')));
    return;
  }
  openModal(modalShell('Issue Certificate', `
    <form id="certificate-form" class="space-y-4">
      ${field('Completed enrollment *', selectInput('enrollmentId',
        eligible.map(e => ({ value: e.id, label: `${e.studentName} (${e.studentCode}) · ${e.courseName} · ${e.intakeName}` })),
        '', 'required'))}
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
      <h3 class="text-2xl font-black tracking-wide mt-4">TANAAD COLLEGE</h3>
      <p class="text-xs font-bold text-emerald-700 tracking-widest uppercase">Center of Leading IT &amp; Technology</p>
      <p class="mt-6 text-sm text-slate-500">This is to certify that</p>
      <p class="text-3xl font-black text-slate-900 mt-2">${esc(c.studentName)}</p>
      <p class="text-sm text-slate-500 mt-3">has successfully completed</p>
      <p class="text-xl font-bold text-slate-900 mt-1">${esc(c.courseName)}</p>
      <p class="mt-4">${badge(c.classification, 'amber')}</p>
      <div class="grid grid-cols-3 gap-3 text-xs mt-8 text-slate-600">
        <div><p class="font-bold">Certificate No.</p><p class="font-mono">${esc(c.certificateNumber)}</p></div>
        <div><p class="font-bold">Student ID</p><p class="font-mono">${esc(c.studentCode)}</p></div>
        <div><p class="font-bold">Issue Date</p><p>${fmtDate(c.issueDate)}</p></div>
      </div>
      ${c.isRevoked ? `<p class="mt-6 font-black text-rose-600">REVOKED — ${esc(c.revokeReason || '')}</p>` : ''}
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
      isAdmin() ? btn('Add Branch', 'openBranchForm()', 'green', 'fa-plus') : '') +
    (state.branches.length ? `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      ${state.branches.map(b => `<section class="bg-white rounded-2xl border border-slate-200 p-5">
        <div class="flex items-start justify-between gap-2"><h5 class="font-black text-slate-900">${esc(b.name)}</h5>${statusBadge(b.isActive ? 'Active' : 'Inactive')}</div>
        ${b.code ? `<p class="text-xs font-bold text-emerald-700 mt-1">${esc(b.code)}</p>` : ''}
        ${b.address ? `<p class="text-sm text-slate-500 mt-2">${esc(b.address)}</p>` : ''}
        ${b.phone ? `<p class="text-xs text-slate-400 mt-1">${esc(b.phone)}</p>` : ''}
        ${isAdmin() ? `<div class="flex gap-2 mt-4">${btn('Edit', `openBranchForm(${b.id})`)}${btn('Delete', `deleteBranch(${b.id})`, 'red')}</div>` : ''}
      </section>`).join('')}</div>`
    : emptyState('fa-building', 'No branches yet', isAdmin() ? 'Add your first branch to get started.' : 'No branches have been added yet.') +
      (isAdmin() ? `<div class="mt-4">${btn('Add Branch', 'openBranchForm()', 'green', 'fa-plus')}</div>` : ''));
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
      isAdmin() ? btn('Add Room', 'openRoomForm()', 'green', 'fa-plus') +
        btn('Add Instructor', 'openInstructorForm()', 'dark', 'fa-user-plus') +
        btn('Add Time Slot', 'openTimeSlotForm()', 'dark', 'fa-clock') : '') + `
    <h4 class="font-black text-slate-900 mb-3">Rooms</h4>
    ${state.rooms.length ? `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mb-8">
      ${state.rooms.map(r => `<section class="bg-white rounded-2xl border border-slate-200 p-5">
        <div class="flex items-start justify-between"><h5 class="font-black text-slate-900">${esc(r.name)}</h5>${statusBadge(r.status)}</div>
        <p class="text-sm text-slate-500 mt-2">${num(r.capacity)} seats · ${num(r.scheduledClassesCount)} scheduled classes/week</p>
        ${r.notes ? `<p class="text-xs text-slate-400 mt-1">${esc(r.notes)}</p>` : ''}
        ${isAdmin() ? `<div class="flex gap-2 mt-4">${btn('Edit', `openRoomForm(${r.id})`)}${btn('Delete', `deleteRoom(${r.id})`, 'red')}</div>` : ''}
      </section>`).join('')}</div>`
    : '<p class="text-sm text-slate-500 mb-8">No rooms yet.</p>'}
    <h4 class="font-black text-slate-900 mb-3">Instructors</h4>
    ${state.instructors.length ? `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mb-8">
      ${state.instructors.map(i => `<section class="bg-white rounded-2xl border border-slate-200 p-5">
        <div class="flex items-start justify-between"><h5 class="font-black text-slate-900">${esc(i.name)}</h5>${statusBadge(i.status)}</div>
        <p class="text-sm text-slate-500 mt-2">${esc(i.specialization || '')}</p>
        <p class="text-xs text-slate-400 mt-1">${esc(i.phone || '')} ${esc(i.email || '')}</p>
        <p class="text-xs text-slate-400">${num(i.scheduledClassesCount)} scheduled classes/week</p>
        ${isAdmin() ? `<div class="flex gap-2 mt-4">${btn('Edit', `openInstructorForm(${i.id})`)}${btn('Delete', `deleteInstructor(${i.id})`, 'red')}</div>` : ''}
      </section>`).join('')}</div>`
    : '<p class="text-sm text-slate-500 mb-8">No instructors yet.</p>'}
    <h4 class="font-black text-slate-900 mb-3">Time Slots</h4>
    ${state.slots.length ? tableWrap(['Slot', 'Start', 'End', 'Session', 'Status', 'Actions'],
      state.slots.map(t => `<tr><td class="px-4 py-3 font-bold">${esc(t.name)}</td>
        <td class="px-4 py-3">${esc(t.startTime)}</td><td class="px-4 py-3">${esc(t.endTime)}</td>
        <td class="px-4 py-3">${badge(t.sessionType, 'slate')}</td>
        <td class="px-4 py-3">${statusBadge(t.isActive ? 'Active' : 'Inactive')}</td>
        <td class="px-4 py-3"><div class="flex gap-1.5 justify-end">
          ${isAdmin() ? btn('Edit', `openTimeSlotForm(${t.id})`) : ''}
          ${isAdmin() ? btn('Delete', `deleteTimeSlot(${t.id})`, 'red') : ''}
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
  const header = pageHeader('Reports & Analytics', 'Live figures from enrollments, payments, exams and schedules',
    btn('Refresh Reports', 'loadReports(true)', 'dark', 'fa-rotate')) + `
    <div class="flex flex-wrap gap-2 mb-5">
      ${tabs.map(([key, label]) => `<button onclick="ui.reportTab='${key}';renderCurrentView()"
        class="px-4 py-2 rounded-xl text-sm font-bold ${ui.reportTab === key ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}">${label}</button>`).join('')}
    </div>`;
  if (!state.reports) {
    loadReports(false);
    return header + '<p class="text-sm text-slate-500">Loading reports…</p>';
  }
  const r = state.reports;
  let body = '';
  if (ui.reportTab === 'revenue-course') {
    body = (r.revenueByCourse || []).length ? tableWrap(['Course', 'Category', 'Enrollments', 'Expected', 'Collected', 'Outstanding'],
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
        <td class="px-4 py-3 font-black text-rose-600">${money(b.remainingBalance)}</td>
        <td class="px-4 py-3">${statusBadge(b.status)} ${statusBadge(b.paymentStatus)}</td></tr>`).join(''))
      : emptyState('fa-scale-balanced', 'No outstanding balances', 'Every enrollment is fully paid.');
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
      btn('Add User', 'openUserForm()', 'green', 'fa-user-plus')) +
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
          ${btn('Reset Password', `resetUserPassword(${u.id})`, 'amber')}
          ${btn('Delete', `deleteUser(${u.id})`, 'red')}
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
      <section class="bg-white rounded-2xl border border-slate-200 p-5">
        <h4 class="font-black text-slate-900 mb-3">My Account</h4>
        <p class="text-sm"><strong>${esc(user.fullName || '')}</strong> · ${esc(user.username || '')} · ${badge(roleLabel(user.role), 'amber')}${user.branchName ? ' · ' + esc(user.branchName) : ''}</p>
        <form id="change-password-form" class="space-y-4 mt-5">
          ${field('Current password *', `<input name="currentPassword" type="password" required autocomplete="current-password" class="${inputCls}">`)}
          ${field('New password *', `<input name="newPassword" type="password" required minlength="12" autocomplete="new-password" class="${inputCls}">`,
            'At least 12 characters. You will be signed out after changing it.')}
          <div class="flex justify-end">
            <button type="submit" class="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold">Change Password</button>
          </div>
        </form>
      </section>
      <section class="bg-white rounded-2xl border border-slate-200 p-5">
        <div class="flex items-center justify-between mb-3">
          <h4 class="font-black text-slate-900">Grade Scales</h4>
          ${isAdmin() ? btn('Add Scale', 'openGradeScaleForm()', 'green', 'fa-plus') : ''}
        </div>
        ${state.gradeScales.length ? tableWrap(['Grade', 'Range', 'Points', 'Description', ''],
          [...state.gradeScales].sort((a, b) => num(b.minPercentage) - num(a.minPercentage)).map(g => `<tr>
            <td class="px-4 py-3 font-black">${esc(g.grade)}</td>
            <td class="px-4 py-3">${num(g.minPercentage)}–${num(g.maxPercentage)}%</td>
            <td class="px-4 py-3">${num(g.gradePoint).toFixed(2)}</td>
            <td class="px-4 py-3">${esc(g.description || '')}</td>
            <td class="px-4 py-3"><div class="flex gap-1.5 justify-end">
              ${isAdmin() ? btn('Edit', `openGradeScaleForm(${g.id})`) : ''}
              ${isAdmin() ? btn('Delete', `deleteGradeScale(${g.id})`, 'red') : ''}
            </div></td></tr>`).join(''))
        : '<p class="text-sm text-slate-500">No grade scales configured. Built-in A+–F grading is used.</p>'}
      </section>
    </div>
    <section class="bg-white rounded-2xl border border-slate-200 p-5">
      <div class="flex items-center justify-between mb-4">
        <h4 class="font-black text-slate-900">Fee Structures</h4>
        ${isAdmin() ? btn('Add Fee Structure', 'openFeeStructureForm()', 'green', 'fa-plus') : ''}
      </div>
      ${state.feeStructures.length ? `<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        ${state.feeStructures.map(f => `<div class="border border-slate-100 rounded-2xl p-4">
          <div class="flex items-start justify-between gap-2">
            <div><p class="font-black text-slate-900">${esc(f.name)}</p>
            <p class="text-xs text-slate-400">${esc(f.courseName || '')}${f.intakeName ? ' · ' + esc(f.intakeName) : ''}</p></div>
            ${badge(money(f.totalAmount ?? (f.items || []).reduce((s, i) => s + num(i.amount), 0)), 'green')}
          </div>
          <div class="mt-3 space-y-1.5 text-sm">
            ${(f.items || []).map(item => `<p class="flex justify-between"><span>${esc(item.itemName)} <span class="text-slate-400">(month ${num(item.dueMonth)})</span></span><strong>${money(item.amount)}</strong></p>`).join('')}
          </div>
          ${isAdmin() ? `<div class="flex gap-2 mt-4">${btn('Edit', `openFeeStructureForm(${f.id})`)}${btn('Delete', `deleteFeeStructure(${f.id})`, 'red')}</div>` : ''}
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
  return `<div class="fee-item grid grid-cols-2 sm:grid-cols-4 gap-2">
    <input name="itemName" value="${esc(item.itemName || '')}" placeholder="Item name" required class="${inputCls}">
    <input name="itemAmount" type="number" value="${esc(item.amount ?? '')}" placeholder="Amount" required min="0" step="0.01" class="${inputCls}">
    <input name="itemDueMonth" type="number" value="${esc(item.dueMonth ?? 1)}" placeholder="Due month" required min="1" max="60" class="${inputCls}">
    <button type="button" onclick="this.closest('.fee-item').remove()" class="px-3 py-2 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold">Remove</button>
  </div>`;
}
function openFeeStructureForm(feeId = null) {
  const f = feeId ? state.feeStructures.find(x => x.id === feeId) : null;
  openModal(modalShell(f ? 'Edit Fee Structure' : 'Add Fee Structure', `
    <form id="fee-form" class="space-y-4">
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        ${field('Name *', textInput('name', f?.name || '', 'required maxlength="100"'))}
        ${field('Course *', selectInput('courseId',
          state.courses.map(c => ({ value: c.id, label: c.name })), f?.courseId || '', 'required'))}
        ${field('Intake (optional)', selectInput('intakeId',
          [{ value: '', label: 'All intakes' }, ...state.intakes.map(i => ({ value: i.id, label: i.name }))], f?.intakeId || ''))}
      </div>
      <div>
        <p class="text-xs font-bold text-slate-600 mb-2">Fee items (name · amount · due month)</p>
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
