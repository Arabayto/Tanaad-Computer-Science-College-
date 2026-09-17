/**
 * Tanaad College Management System - Core Frontend Application
 * Center of Leading IT & Technology
 * Production-ready: Login gate + JWT auth on every API call
 */

// =============================================================================
// AUTH Ã¢â‚¬â€ Login Gate (blocks entire app until authenticated)
// =============================================================================
const AUTH_KEY = 'tanaad_auth_v1';

function getSession() {
  try { return JSON.parse(localStorage.getItem(AUTH_KEY)) || null; }
  catch { return null; }
}
function saveSession(data) { localStorage.setItem(AUTH_KEY, JSON.stringify(data)); }
function clearSession() { localStorage.removeItem(AUTH_KEY); }

function getToken() { return getSession()?.token || null; }
function getCurrentUser() { return getSession() || {}; }

// Central authenticated fetch Ã¢â‚¬â€ injects Bearer token, auto-logs out on 401
async function authFetch(url, options = {}) {
  const token = getToken();
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(url, { ...options, headers });
  if (res.status === 401) {
    clearSession();
    showLoginPage('Session expired. Please log in again.');
    throw new Error('Unauthorized');
  }
  return res;
}

// Show the full-screen login overlay
function showLoginPage(errorMsg = '') {
  // Hide the main app shell
  const shell = document.getElementById('app-shell');
  if (shell) shell.style.display = 'none';

  let overlay = document.getElementById('login-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'login-overlay';
    overlay.className = 'fixed inset-0 z-[9999] flex items-center justify-center p-4';
    overlay.style.background = 'linear-gradient(135deg, #f0fdf4 0%, #ecfdf5 25%, #f0f9ff 50%, #f8fafc 100%)';
    document.body.appendChild(overlay);
  }
  overlay.style.display = 'flex';
  overlay.innerHTML = `
    <div class="w-full max-w-[420px]">
      <div class="bg-white rounded-3xl shadow-[0_8px_40px_rgba(0,0,0,0.08)] border border-slate-100 overflow-hidden">
        <!-- Logo & Brand Header -->
        <div class="pt-10 pb-6 text-center">
          <img src="/images/tanaad-logo.jpg" alt="Tanaad College" class="w-20 h-20 rounded-full border-[3px] border-emerald-500 shadow-lg object-cover mx-auto mb-5">
          <h1 class="text-2xl font-black text-slate-800 tracking-tight">Sign in to Tanaad</h1>
          <p class="text-slate-400 text-sm font-medium mt-1.5">College Management System</p>
        </div>

        <!-- Login Form -->
        <div class="px-8 pb-8">
          ${errorMsg ? `<div id="login-error" class="mb-5 px-4 py-3 bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-xl flex items-center gap-2"><i class="fa-solid fa-triangle-exclamation"></i><span>${errorMsg}</span></div>` : '<div id="login-error" class="hidden mb-5 px-4 py-3 bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-xl flex items-center gap-2"><i class="fa-solid fa-triangle-exclamation"></i><span id="login-error-msg"></span></div>'}
          <form id="login-form" onsubmit="handleLogin(event)" class="space-y-5">
            <div>
              <label class="block text-sm font-semibold text-slate-700 mb-2">Username</label>
              <div class="relative">
                <span class="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"><i class="fa-regular fa-envelope text-sm"></i></span>
                <input id="login-username" type="text" placeholder="Enter your username" autocomplete="username"
                  class="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-xl px-4 py-3.5 pl-11 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 focus:bg-white placeholder-slate-400 transition">
              </div>
            </div>
            <div>
              <label class="block text-sm font-semibold text-slate-700 mb-2">Password</label>
              <div class="relative">
                <span class="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"><i class="fa-solid fa-lock text-sm"></i></span>
                <input id="login-password" type="password" placeholder="Enter your password" autocomplete="current-password"
                  class="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-xl px-4 py-3.5 pl-11 pr-11 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 focus:bg-white placeholder-slate-400 transition">
                <button type="button" onclick="togglePasswordVisibility()" class="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                  <i id="pw-eye" class="fa-regular fa-eye text-sm"></i>
                </button>
              </div>
            </div>
            <button type="submit" id="login-btn"
              class="w-full bg-emerald-800 hover:bg-emerald-900 active:bg-emerald-950 text-white font-bold py-3.5 rounded-xl text-sm transition-all shadow-lg hover:shadow-xl flex items-center justify-center gap-2 mt-2">
              Sign In <i class="fa-solid fa-arrow-right"></i>
            </button>
          </form>
          <div class="flex items-center justify-center gap-2 mt-6 text-slate-400 text-xs">
            <i class="fa-solid fa-shield-halved"></i>
            <span>Secure Enterprise Connection</span>
          </div>
        </div>
      </div>
    </div>
  `;
  // Focus username field
  setTimeout(() => { 
    document.getElementById('login-username')?.focus();
    if (window.lucide) lucide.createIcons();
  }, 100);
}

function togglePasswordVisibility() {
  const pw = document.getElementById('login-password');
  const eye = document.getElementById('pw-eye');
  if (pw.type === 'password') { pw.type = 'text'; eye.className = 'fa-solid fa-eye-slash text-sm'; }
  else { pw.type = 'password'; eye.className = 'fa-solid fa-eye text-sm'; }
}

async function handleLogin(event) {
  event.preventDefault();
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;
  const btn = document.getElementById('login-btn');
  const errBox = document.getElementById('login-error');
  const errMsg = document.getElementById('login-error-msg');

  if (!username || !password) {
    if (errBox) { errBox.classList.remove('hidden'); if (errMsg) errMsg.textContent = 'Username and password are required.'; }
    return;
  }

  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Signing in...';

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });

    if (res.ok) {
      const data = await res.json();
      saveSession({ token: data.token, userId: data.userId, username: data.username, fullName: data.fullName, role: data.role });
      hideLLoginPage();
      await initApp();
    } else {
      const err = await res.json().catch(() => ({ message: 'Invalid username or password.' }));
      if (errBox) { errBox.classList.remove('hidden'); if (errMsg) errMsg.textContent = err.message || 'Invalid username or password.'; }
      btn.disabled = false;
      btn.innerHTML = 'Sign In <i class="fa-solid fa-arrow-right"></i>';
    }
  } catch (e) {
    if (errBox) { errBox.classList.remove('hidden'); if (errMsg) errMsg.textContent = 'Cannot reach server. Check your connection.'; }
    btn.disabled = false;
    btn.innerHTML = 'Sign In <i class="fa-solid fa-arrow-right"></i>';
  }
}

function hideLLoginPage() {
  const overlay = document.getElementById('login-overlay');
  if (overlay) overlay.style.display = 'none';
  const shell = document.getElementById('app-shell');
  if (shell) shell.style.display = '';
}

function logout() {
  clearSession();
  showLoginPage();
  showToast('You have been signed out.', 'info');
}

// =============================================================================// =============================================================================
// GLOBAL STATE - 100% online, all data from PostgreSQL API
// =============================================================================
const state = {
  activeView: 'dashboard',
  students: [],
  courses: [],
  intakes: [],
  classSections: [],
  timeSlots: [],
  rooms: [],
  instructors: [],
  schedules: [],
  enrollments: [],
  payments: [],
  exams: [],
  certificates: [],
  dashboardStats: {}
};

// =============================================================================
// BOOTSTRAP Ã¢â‚¬â€  runs on page load
// =============================================================================
document.addEventListener('DOMContentLoaded', async () => {
  const session = getSession();
  if (!session || !session.token) {
    showLoginPage();
    return;
  }
  await initApp();
});

async function initApp() {
  // Show user info in sidebar & header
  const user = getCurrentUser();
  const userNameEl = document.getElementById('user-display-name');
  const userRoleEl = document.getElementById('user-display-role');
  const sbNameEl = document.getElementById('sidebar-user-name');
  const sbRoleEl = document.getElementById('sidebar-user-role');
  
  const displayName = user.fullName || user.username || 'Administrator';
  const displayRole = user.role || 'Staff';
  
  if (userNameEl) userNameEl.textContent = displayName;
  if (userRoleEl) userRoleEl.textContent = displayRole;
  if (sbNameEl) sbNameEl.textContent = displayName;
  if (sbRoleEl) sbRoleEl.textContent = displayRole;

  // Restore sidebar collapsed state
  if (localStorage.getItem('tanaad_sidebar_collapsed') === 'true') {
    setSidebarCollapsed(true);
  }

  // Load ALL data from PostgreSQL API
  await loadAllDataFromApi();
  handleHashNavigation();
  window.addEventListener('hashchange', handleHashNavigation);

  if (window.lucide) lucide.createIcons();
}

// =============================================================================// =============================================================================// =============================================================================
// API DATA LOADING - 100% online, all data from PostgreSQL
// =============================================================================
async function loadAllDataFromApi() {
  const statusLabel = document.getElementById('db-status-label');
  if (statusLabel) statusLabel.textContent = "Loading...";

  // Load all core entity data directly
  const endpoints = [
    { key: 'students', url: '/api/students' },
    { key: 'courses', url: '/api/courses' },
    { key: 'intakes', url: '/api/intakes' },
    { key: 'rooms', url: '/api/rooms' },
    { key: 'instructors', url: '/api/instructors' },
    { key: 'payments', url: '/api/payments' },
    { key: 'exams', url: '/api/exams' },
    { key: 'certificates', url: '/api/certificates' },
    { key: 'enrollments', url: '/api/enrollments' },
  ];

  let lastError = '';
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      if (statusLabel && attempt > 1) statusLabel.textContent = "Retry " + attempt + "/3...";

      const results = await Promise.allSettled(
        endpoints.map(ep => authFetch(ep.url, { signal: AbortSignal.timeout(30000) })
          .then(async res => {
            if (!res.ok) {
              const errText = await res.text().catch(() => '');
              console.warn(ep.url, 'returned', res.status, errText);
              return { key: ep.key, data: null };
            }
            return { key: ep.key, data: await res.json() };
          })
          .catch(e => {
            console.warn(ep.url, 'failed:', e.message);
            return { key: ep.key, data: null };
          })
        )
      );

      let loaded = 0;
      for (const result of results) {
        if (result.status === 'fulfilled' && result.value.data !== null) {
          state[result.value.key] = result.value.data;
          loaded++;
        }
      }

      if (loaded > 0) {
        // At least some data loaded - success
        if (statusLabel) statusLabel.textContent = "PostgreSQL (" + loaded + "/" + endpoints.length + ")";
        console.log(loaded + '/' + endpoints.length + ' entities loaded from API');

        // Try dashboard stats separately (non-blocking)
        try {
          const dashRes = await authFetch('/api/dashboard', { signal: AbortSignal.timeout(15000) });
          if (dashRes.ok) state.dashboardStats = await dashRes.json();
          if (statusLabel) statusLabel.textContent = "PostgreSQL Connected";
        } catch (e) { console.warn('Dashboard stats skipped:', e.message); }

        return; // Success
      }

      throw new Error('No data loaded from any endpoint');
    } catch (err) {
      if (err.message === 'Unauthorized') return;
      lastError = err.message;
      console.warn('Load attempt ' + attempt + ':', err.message);
      if (attempt < 3) await new Promise(r => setTimeout(r, 3000));
    }
  }

  // All attempts failed
  if (statusLabel) statusLabel.textContent = "Connection Error";
  showToast('Server error: ' + lastError + '. Open browser console (F12) for details.', 'error');
}

// Reload a specific entity from API
async function reloadEntity(entity) {
  try {
    const res = await authFetch(`/api/${entity}`);
    if (res.ok) return await res.json();
  } catch (e) { console.warn(`Failed to reload ${entity}`, e); }
  return null;
}

// Sidebar Collapse / Expand (Picture 1 style)
function toggleSidebarCollapse() {
  const sidebar = document.getElementById('sidebar');
  if (!sidebar) return;
  const isCollapsed = sidebar.classList.contains('sidebar-collapsed');
  setSidebarCollapsed(!isCollapsed);
}

function setSidebarCollapsed(collapsed) {
  const sidebar = document.getElementById('sidebar');
  if (!sidebar) return;
  if (collapsed) {
    sidebar.classList.add('sidebar-collapsed');
    localStorage.setItem('tanaad_sidebar_collapsed', 'true');
  } else {
    sidebar.classList.remove('sidebar-collapsed');
    localStorage.setItem('tanaad_sidebar_collapsed', 'false');
  }
  if (window.lucide) lucide.createIcons();
}

function toggleMobileSidebar() {
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  if (!sidebar) return;
  const isHidden = sidebar.classList.contains('hidden');
  if (isHidden) {
    sidebar.classList.remove('hidden');
    sidebar.classList.add('fixed', 'inset-y-0', 'left-0', 'm-3', 'shadow-2xl');
    if (backdrop) backdrop.classList.remove('hidden');
  } else {
    sidebar.classList.add('hidden');
    sidebar.classList.remove('fixed', 'inset-y-0', 'left-0', 'm-3', 'shadow-2xl');
    if (backdrop) backdrop.classList.add('hidden');
  }
}

function handleHashNavigation() {
  const hash = window.location.hash.replace('#', '') || 'dashboard';
  navigate(hash);
}

function updateNavStyles(viewName) {
  document.querySelectorAll('.nav-link').forEach(el => {
    const isCurrent = el.id === `nav-${viewName}`;
    const icon = el.querySelector('svg, i');
    if (isCurrent) {
      el.classList.add('bg-slate-100', 'text-slate-950', 'font-bold', 'shadow-xs');
      el.classList.remove('text-slate-500', 'font-medium');
      if (icon) {
        icon.classList.add('text-slate-900');
        icon.classList.remove('text-slate-400');
      }
    } else {
      el.classList.remove('bg-slate-100', 'text-slate-950', 'font-bold', 'shadow-xs');
      el.classList.add('text-slate-500', 'font-medium');
      if (icon) {
        icon.classList.remove('text-slate-900');
        icon.classList.add('text-slate-400');
      }
    }
  });
  if (window.lucide) lucide.createIcons();
}

function navigate(viewName) {
  state.activeView = viewName;

  // Update Nav Links in Picture 1 modern style
  updateNavStyles(viewName);

  // Update Header Titles
  const titles = {
    dashboard: { title: "Executive Dashboard", sub: "Tanaad College - Center of Leading IT & Technology" },
    students: { title: "Students Directory & Profiles", sub: "Permanent student person records & academic history" },
    enrollments: { title: "Student Enrollments", sub: "Course and cohort admissions with fee structures" },
    classes: { title: "Class Sections Management", sub: "Configure sections, capacities, instructors & rooms" },
    courses: { title: "Courses & Curricula", sub: "Advanced Courses, Diploma in ICT, Basic Computer Application" },
    intakes: { title: "Monthly Intakes & Cohort Batches", sub: "Every month has an intake batch separated by year" },
    payments: { title: "Immutable Fee Ledger & Receipts", sub: "Transaction history, partial payments & official receipts" },
    exams: { title: "Exams & Grading Rules", sub: "Module test sheets & grading rules (No exams for Advanced Courses)" },
    certificates: { title: "Certificates Repository", sub: "Official graduation credentials & classifications" },
    rooms: { title: "Rooms & Instructors", sub: "Facility inventory & faculty specializations" },
    reports: { title: "Reports & Analytics", sub: "Revenue by intake, course, room utilization & instructor schedules" }
  };

  const meta = titles[viewName] || { title: "Tanaad College", sub: "Administration System" };
  document.getElementById('page-title').textContent = meta.title;
  document.getElementById('page-subtitle').textContent = meta.sub;

  renderCurrentView();
  if (window.lucide) lucide.createIcons();
}

function renderCurrentView() {
  const container = document.getElementById('main-view');
  switch (state.activeView) {
    case 'dashboard':
      container.innerHTML = renderDashboard();
      break;
    case 'students':
      container.innerHTML = renderStudents();
      break;
    case 'enrollments':
      container.innerHTML = renderEnrollments();
      break;
    case 'timetable':
      container.innerHTML = renderTimetable();
      break;
    case 'classes':
      container.innerHTML = renderClasses();
      break;
    case 'courses':
      container.innerHTML = renderCourses();
      break;
    case 'intakes':
      container.innerHTML = renderIntakes();
      break;
    case 'payments':
      container.innerHTML = renderPayments();
      break;
    case 'exams':
      container.innerHTML = renderExams();
      break;
    case 'certificates':
      container.innerHTML = renderCertificates();
      break;
    case 'rooms':
      container.innerHTML = renderRooms();
      break;
    case 'reports':
      container.innerHTML = renderReports();
      break;
    default:
      container.innerHTML = renderDashboard();
  }
  if (window.lucide) lucide.createIcons();
}

// =============================================================================
// 1. DASHBOARD VIEW
// =============================================================================
function renderDashboard() {
  // Prefer real API dashboard stats when DB is connected
  const ds = state.dashboardStats || {};
  const totalStudents = ds.totalStudents ?? state.students.length;
  const activeIntake = state.intakes.find(i => i.registrationOpen) || state.intakes[0];
  const totalCollected = ds.monthlyRevenue ?? state.payments.reduce((sum, p) => sum + Number(p.amount), 0);
  const totalExpected = ds.totalStudents ? (totalCollected + (ds.outstandingBalance || 0)) : state.students.reduce((sum, s) => {
    return sum + (s.enrollments || []).reduce((esum, e) => esum + Number(e.totalExpectedAmount || 0), 0);
  }, 0);
  const totalOutstanding = ds.outstandingBalance ?? Math.max(0, totalExpected - totalCollected);

  return `
    <div class="space-y-6">
      <!-- College Banner -->
      <div class="bg-gradient-to-r from-slate-900 via-blue-900 to-emerald-900 rounded-2xl p-6 text-white shadow-lg flex flex-col md:flex-row items-center justify-between gap-6 border border-emerald-500/30">
        <div class="flex items-center gap-4">
          <img src="/images/tanaad-logo.jpg" alt="Crest" class="w-20 h-20 rounded-full border-4 border-emerald-400 shadow-xl object-cover">
          <div>
            <span class="px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 rounded-full inline-block mb-1">
              Official Administration SaaS
            </span>
            <h1 class="text-2xl font-black tracking-tight text-white">TANAAD COLLEGE</h1>
            <p class="text-emerald-300 font-medium text-sm">Center of Leading IT & Technology</p>
          </div>
        </div>
        <div class="flex flex-wrap gap-3">
          <button onclick="openModal('register-student-modal')" class="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold text-xs rounded-xl shadow transition flex items-center gap-2">
            <i class="fa-solid fa-user-plus"></i> Register Student
          </button>
          <button onclick="openModal('record-payment-modal')" class="px-4 py-2.5 bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs rounded-xl shadow transition flex items-center gap-2">
            <i class="fa-solid fa-receipt text-emerald-600"></i> Record Payment
          </button>
          <button onclick="navigate('timetable')" class="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs rounded-xl shadow transition flex items-center gap-2">
            <i class="fa-solid fa-calendar-days text-amber-400"></i> Live Timetable
          </button>
        </div>
      </div>

      <!-- KPI METRIC CARDS -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Registered Students</span>
            <h3 class="text-2xl font-black text-slate-900 mt-1">${totalStudents}</h3>
            <span class="text-[11px] font-medium text-emerald-600 flex items-center gap-1 mt-1">
              <i class="fa-solid fa-circle-check"></i> Permanent Records
            </span>
          </div>
          <div class="w-12 h-12 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center text-xl shadow-inner">
            <i class="fa-solid fa-user-graduate"></i>
          </div>
        </div>

        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Active Cohort Intake</span>
            <h3 class="text-lg font-black text-slate-900 mt-1 truncate max-w-[150px]">${activeIntake?.name || "January 2027"}</h3>
            <span class="text-[11px] font-medium text-emerald-600 flex items-center gap-1 mt-1">
              <i class="fa-solid fa-clock"></i> Registration Open
            </span>
          </div>
          <div class="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center text-xl shadow-inner">
            <i class="fa-solid fa-calendar-check"></i>
          </div>
        </div>

        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Fees Collected</span>
            <h3 class="text-2xl font-black text-emerald-700 mt-1">$${totalCollected.toFixed(2)}</h3>
            <span class="text-[11px] font-medium text-slate-500 flex items-center gap-1 mt-1">
              <i class="fa-solid fa-shield-halved"></i> Immutable Ledger
            </span>
          </div>
          <div class="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center text-xl shadow-inner">
            <i class="fa-solid fa-dollar-sign"></i>
          </div>
        </div>

        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Outstanding Balance</span>
            <h3 class="text-2xl font-black text-rose-600 mt-1">$${totalOutstanding.toFixed(2)}</h3>
            <span class="text-[11px] font-medium text-rose-600 flex items-center gap-1 mt-1">
              <i class="fa-solid fa-circle-exclamation"></i> Pending Tuition
            </span>
          </div>
          <div class="w-12 h-12 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center text-xl shadow-inner">
            <i class="fa-solid fa-scale-unbalanced"></i>
          </div>
        </div>
      </div>

      <!-- RECENT STUDENTS & FINANCIAL LEDGER -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <!-- Recent Students Registered -->
        <div class="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <div class="flex items-center justify-between pb-4 mb-4 border-b border-slate-100">
            <div>
              <h3 class="font-bold text-slate-900 text-sm">Recent Registered Students</h3>
              <p class="text-xs text-slate-500">Live students recorded in PostgreSQL</p>
            </div>
            <button onclick="navigate('students')" class="text-xs font-bold text-emerald-600 hover:text-emerald-700 flex items-center gap-1">
              All Students (${state.students.length}) <i class="fa-solid fa-arrow-right"></i>
            </button>
          </div>
          <div class="space-y-2.5">
            ${state.students.length === 0 ? '<p class="text-xs text-slate-400 p-4 text-center">No students registered yet.</p>' : ''}
            ${state.students.slice(0, 5).map(s => {
              const course = s.latestCourse || s.enrollments?.[0]?.courseName || 'Not Enrolled';
              return `
                <div class="flex items-center justify-between p-3 rounded-xl bg-slate-50 hover:bg-slate-100/80 transition border border-slate-100 text-xs">
                  <div class="flex items-center gap-3">
                    <div class="w-9 h-9 rounded-full bg-emerald-500 text-slate-950 font-black flex items-center justify-center text-xs shadow-xs">
                      ${(s.fullName || 'ST').substring(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <span class="font-bold text-slate-900 block">${s.fullName}</span>
                      <span class="text-slate-500 text-[11px] font-mono">${s.studentId || ''} &bull; ${s.phone || 'No phone'}</span>
                    </div>
                  </div>
                  <div class="flex items-center gap-3">
                    <span class="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-slate-700 text-[11px] font-medium hidden sm:inline-block">${course}</span>
                    <button onclick="viewStudent(${s.id})" class="px-2.5 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold rounded-lg text-xs border border-blue-200 transition">
                      View
                    </button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <!-- Recent Financial Ledger -->
        <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <div class="flex items-center justify-between pb-3 mb-3 border-b border-slate-100">
            <div>
              <h3 class="font-bold text-slate-900 text-sm">Recent Fee Payments</h3>
              <p class="text-[11px] text-slate-500">Live PostgreSQL receipts</p>
            </div>
            <button onclick="navigate('payments')" class="text-xs font-bold text-emerald-600 hover:text-emerald-700">Ledger</button>
          </div>
          <div class="space-y-3">
            ${state.payments.length === 0 ? '<p class="text-xs text-slate-400 p-4 text-center">No payment transactions recorded yet.</p>' : ''}
            ${state.payments.slice(0, 4).map(p => `
              <div class="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 hover:bg-slate-100 transition border border-slate-100 text-xs">
                <div>
                  <span class="font-mono font-bold text-slate-900 block">${p.receiptNumber || 'REC'}</span>
                  <span class="text-slate-600 font-medium">${p.studentName || 'Student'}</span>
                  <span class="text-[10px] text-slate-400 block">${p.paymentMethod || 'Cash'} &bull; ${p.paymentDate ? new Date(p.paymentDate).toLocaleDateString() : ''}</span>
                </div>
                <div class="text-right">
                  <span class="font-bold text-emerald-700 text-sm block">+$${Number(p.amount || 0).toFixed(2)}</span>
                  <button onclick="showReceiptModal('${p.receiptNumber}')" class="text-[10px] text-blue-600 hover:underline font-medium">Receipt</button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderTimetable() {
    </div>
  `;
}

// =============================================================================
// 3. STUDENTS VIEW & PROFILE
// =============================================================================
function renderStudents() {
  const students = state.students || [];
  return `
    <div class="space-y-6">
      <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div class="w-full md:w-80">
          <input type="text" id="student-search-input" onkeyup="filterStudentsTable()" placeholder="Search by ID, Name, Phone..." class="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none">
        </div>
        <div class="flex items-center gap-3">
          <button onclick="openModal('register-student-modal')" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg shadow transition flex items-center gap-2">
            <i class="fa-solid fa-user-plus"></i> Register New Student
          </button>
        </div>
      </div>

      <div class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <table class="w-full text-left border-collapse" id="students-table">
          <thead>
            <tr class="bg-slate-900 text-white text-xs font-semibold">
              <th class="p-3.5">Student ID</th>
              <th class="p-3.5">Full Name</th>
              <th class="p-3.5">Gender</th>
              <th class="p-3.5">Phone</th>
              <th class="p-3.5">Current Program</th>
              <th class="p-3.5">Intake</th>
              <th class="p-3.5">Total Tuition</th>
              <th class="p-3.5">Balance</th>
              <th class="p-3.5 text-center">Actions</th>
            </tr>
          </thead>
          <tbody class="text-xs divide-y divide-slate-200">
            ${students.length === 0 ? `
              <tr>
                <td colspan="9" class="p-8 text-center text-slate-400">
                  <div class="flex flex-col items-center justify-center gap-2">
                    <i class="fa-solid fa-user-graduate text-3xl text-slate-300"></i>
                    <p class="font-medium text-slate-500">No registered students found in database.</p>
                    <button onclick="openModal('register-student-modal')" class="mt-2 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg transition">
                      Register Student Now
                    </button>
                  </div>
                </td>
              </tr>
            ` : students.map(s => {
              const latestCourse = s.latestCourse || s.enrollments?.[0]?.courseName || 'Not Enrolled';
              const latestIntake = s.latestIntake || s.enrollments?.[0]?.intakeName || '-';
              const totalTuition = Number(s.totalFeesExpected ?? s.enrollments?.[0]?.totalExpectedAmount ?? 0);
              const balance = Number(s.remainingBalance ?? s.enrollments?.[0]?.remainingBalance ?? 0);
              const safeName = (s.fullName || '').replace(/'/g, "\\'");

              return `
                <tr class="hover:bg-slate-50 transition">
                  <td class="p-3.5 font-mono font-bold text-emerald-700">${s.studentId || ''}</td>
                  <td class="p-3.5 font-bold text-slate-900">${s.fullName || 'Unnamed'}</td>
                  <td class="p-3.5 text-slate-600">${s.gender || 'Male'}</td>
                  <td class="p-3.5 text-slate-700">${s.phone || '-'}</td>
                  <td class="p-3.5 font-medium text-slate-800">${latestCourse}</td>
                  <td class="p-3.5 text-slate-600">${latestIntake}</td>
                  <td class="p-3.5 font-semibold text-slate-800">$${totalTuition.toFixed(2)}</td>
                  <td class="p-3.5 font-bold ${balance > 0 ? 'text-rose-600' : 'text-emerald-600'}">
                    $${balance.toFixed(2)}
                  </td>
                  <td class="p-3.5">
                    <div class="flex items-center justify-center gap-1.5">
                      <button onclick="viewStudent(${s.id})" title="View Student Profile" class="px-2.5 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold rounded text-[11px] border border-blue-200 transition flex items-center gap-1">
                        <i class="fa-regular fa-eye"></i> View
                      </button>
                      <button onclick="openEditStudentModal(${s.id})" title="Edit Student" class="px-2.5 py-1 bg-amber-50 text-amber-700 hover:bg-amber-100 font-bold rounded text-[11px] border border-amber-200 transition flex items-center gap-1">
                        <i class="fa-regular fa-pen-to-square"></i> Edit
                      </button>
                      <button onclick="deleteStudent(${s.id}, '${safeName}')" title="Delete Student" class="px-2.5 py-1 bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold rounded text-[11px] border border-rose-200 transition flex items-center gap-1">
                        <i class="fa-regular fa-trash-can"></i> Delete
                      </button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// =============================================================================
// STUDENT PROFILE / VIEW DETAILS
// =============================================================================
async function viewStudent(studentId) {
  let s = (state.students || []).find(x => x.id === studentId) || {};
  let studentPayments = (state.payments || []).filter(p => p.studentId === studentId);
  let studentEnrollments = s.enrollments || [];
  let financial = null;

  // Load detailed student profile from backend
  try {
    const res = await authFetch(`/api/students/${studentId}/profile`);
    if (res.ok) {
      const data = await res.json();
      if (data.student) s = { ...s, ...data.student };
      else if (data.id) s = { ...s, ...data };
      financial = data.financialSummary;
      if (data.enrollments && Array.isArray(data.enrollments)) {
        studentEnrollments = data.enrollments;
        const profilePayments = studentEnrollments.flatMap(e => e.payments || []);
        if (profilePayments.length > 0) studentPayments = profilePayments;
      }
    }
  } catch (e) {
    console.warn('Using existing state for student profile:', e);
  }

  const fullName = s.fullName || s.studentId || 'Student';
  const initials = (fullName.trim().split(/\s+/).map(n => n[0]).join('').substring(0, 2) || 'ST').toUpperCase();
  const safeName = fullName.replace(/'/g, "\\'");

  const totalExpected = Number(financial?.totalExpected ?? studentEnrollments.reduce((sum, e) => sum + Number(e.totalExpectedAmount || 0), 0));
  const totalPaid = Number(financial?.totalPaid ?? studentPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0));
  const remainingBalance = Number(financial?.remainingBalance ?? Math.max(0, totalExpected - totalPaid));
  const regDate = s.registrationDate ? new Date(s.registrationDate).toLocaleDateString() : 'N/A';

  const content = `
    <div class="flex flex-col h-full max-h-[85vh]">
      <!-- Header -->
      <div class="p-5 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800 rounded-t-2xl">
        <div class="flex items-center gap-3.5">
          <div class="w-12 h-12 rounded-full bg-emerald-500 text-slate-950 font-black flex items-center justify-center text-base shadow-md">
            ${initials}
          </div>
          <div>
            <div class="flex items-center gap-2">
              <h3 class="text-base font-bold">${fullName}</h3>
              <span class="px-2 py-0.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded text-[10px] font-semibold">${s.status || 'Active'}</span>
            </div>
            <p class="text-xs text-slate-400 font-mono mt-0.5">${s.studentId || ''} &bull; Registered: ${regDate}</p>
          </div>
        </div>
        <button onclick="closeModal()" class="text-slate-400 hover:text-white text-lg p-1.5 transition"><i class="fa-solid fa-xmark"></i></button>
      </div>

      <!-- Body -->
      <div class="p-6 space-y-6 overflow-y-auto custom-scrollbar flex-1 text-xs">
        <!-- Financial Summary -->
        <div class="grid grid-cols-3 gap-4">
          <div class="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
            <span class="text-slate-500 font-semibold block text-[11px]">Total Tuition Fee</span>
            <span class="text-lg font-black text-slate-900 mt-0.5 block">$${totalExpected.toFixed(2)}</span>
          </div>
          <div class="bg-emerald-50 p-3.5 rounded-xl border border-emerald-200">
            <span class="text-emerald-700 font-semibold block text-[11px]">Total Paid</span>
            <span class="text-lg font-black text-emerald-700 mt-0.5 block">$${totalPaid.toFixed(2)}</span>
          </div>
          <div class="bg-rose-50 p-3.5 rounded-xl border border-rose-200">
            <span class="text-rose-700 font-semibold block text-[11px]">Remaining Balance</span>
            <span class="text-lg font-black text-rose-700 mt-0.5 block">$${remainingBalance.toFixed(2)}</span>
          </div>
        </div>

        <!-- Personal & Contact Details -->
        <div class="bg-white p-4 rounded-xl border border-slate-200">
          <h4 class="font-bold text-slate-900 text-xs uppercase tracking-wider mb-3 pb-2 border-b border-slate-100 flex items-center gap-2">
            <i class="fa-solid fa-address-card text-emerald-600"></i> Student Information
          </h4>
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-3.5 text-xs">
            <div>
              <span class="text-slate-400 block text-[11px]">Phone Number</span>
              <span class="font-semibold text-slate-800">${s.phone || 'Not provided'}</span>
            </div>
            <div>
              <span class="text-slate-400 block text-[11px]">Email Address</span>
              <span class="font-semibold text-slate-800">${s.email || 'Not provided'}</span>
            </div>
            <div>
              <span class="text-slate-400 block text-[11px]">Gender</span>
              <span class="font-semibold text-slate-800">${s.gender || 'Male'}</span>
            </div>
            <div>
              <span class="text-slate-400 block text-[11px]">City / Location</span>
              <span class="font-semibold text-slate-800">${s.city || 'Mogadishu'}</span>
            </div>
            <div>
              <span class="text-slate-400 block text-[11px]">Address</span>
              <span class="font-semibold text-slate-800">${s.address || 'Standard'}</span>
            </div>
            <div>
              <span class="text-slate-400 block text-[11px]">Notes</span>
              <span class="font-semibold text-slate-800">${s.notes || '-'}</span>
            </div>
          </div>
        </div>

        <!-- Enrolled Courses -->
        <div>
          <div class="flex items-center justify-between mb-2">
            <h4 class="font-bold text-slate-900 text-xs uppercase tracking-wider">Course Enrollments</h4>
            <button onclick="closeModal(); openModal('create-enrollment-modal')" class="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded text-[10px] transition">
              + Enroll Course
            </button>
          </div>
          <div class="border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <table class="w-full text-left">
              <thead class="bg-slate-100 text-slate-700 font-semibold text-[11px]">
                <tr>
                  <th class="p-2.5">Course</th>
                  <th class="p-2.5">Intake</th>
                  <th class="p-2.5">Section</th>
                  <th class="p-2.5">Expected Fee</th>
                  <th class="p-2.5">Status</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 text-xs">
                ${studentEnrollments.length === 0 ? '<tr><td colspan="5" class="p-3 text-center text-slate-400">No active course enrollments yet.</td></tr>' : ''}
                ${studentEnrollments.map(e => `
                  <tr>
                    <td class="p-2.5 font-bold text-slate-900">${e.courseName || 'Course'}</td>
                    <td class="p-2.5 text-slate-600">${e.intakeName || '-'}</td>
                    <td class="p-2.5 text-emerald-700 font-medium">${e.sectionName || e.primarySectionName || 'Assigned'}</td>
                    <td class="p-2.5 font-semibold text-slate-800">$${Number(e.totalExpectedAmount || 0).toFixed(2)}</td>
                    <td class="p-2.5"><span class="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded font-bold text-[10px]">${e.status || 'Active'}</span></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- Payment Ledger Transactions -->
        <div>
          <div class="flex items-center justify-between mb-2">
            <h4 class="font-bold text-slate-900 text-xs uppercase tracking-wider">Payment Ledger History</h4>
            <button onclick="openRecordPaymentForStudent(${s.id})" class="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded text-[10px] transition flex items-center gap-1">
              <i class="fa-solid fa-plus"></i> Record Payment
            </button>
          </div>
          <div class="border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <table class="w-full text-left">
              <thead class="bg-slate-100 text-slate-700 font-semibold text-[11px]">
                <tr>
                  <th class="p-2.5">Receipt #</th>
                  <th class="p-2.5">Date</th>
                  <th class="p-2.5">Method</th>
                  <th class="p-2.5">Amount</th>
                  <th class="p-2.5 text-center">Receipt</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 text-xs">
                ${studentPayments.map(p => `
                  <tr>
                    <td class="p-2.5 font-mono font-bold text-slate-900">${p.receiptNumber || 'REC'}</td>
                    <td class="p-2.5 text-slate-600">${p.paymentDate ? new Date(p.paymentDate).toLocaleDateString() : '-'}</td>
                    <td class="p-2.5 text-slate-700">${p.paymentMethod || 'Cash'}</td>
                    <td class="p-2.5 font-bold text-emerald-700">+$${Number(p.amount || 0).toFixed(2)}</td>
                    <td class="p-2.5 text-center">
                      <button onclick="showReceiptModal('${p.receiptNumber}')" class="text-blue-600 hover:underline font-bold text-[11px]">
                        <i class="fa-solid fa-print"></i> Print
                      </button>
                    </td>
                  </tr>
                `).join('')}
                ${studentPayments.length === 0 ? '<tr><td colspan="5" class="p-3 text-center text-slate-400">No payments recorded for this student yet.</td></tr>' : ''}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- Footer -->
      <div class="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between rounded-b-2xl">
        <div class="flex items-center gap-2">
          <button onclick="closeModal(); openEditStudentModal(${s.id})" class="px-3 py-2 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-lg text-xs transition flex items-center gap-1.5">
            <i class="fa-regular fa-pen-to-square"></i> Edit Student
          </button>
          <button onclick="deleteStudent(${s.id}, '${safeName}')" class="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-lg text-xs transition flex items-center gap-1.5 border border-rose-200">
            <i class="fa-regular fa-trash-can"></i> Delete
          </button>
        </div>
        <button onclick="closeModal()" class="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 font-semibold rounded-lg text-xs transition">Close</button>
      </div>
    </div>
  `;

  document.getElementById('modal-container').innerHTML = content;
  document.getElementById('modal-backdrop').classList.remove('hidden');
}

// Backwards compatibility alias
window.viewStudent360 = viewStudent;

// =============================================================================
// EDIT STUDENT MODAL & HANDLER
// =============================================================================
function openEditStudentModal(studentId) {
  const s = (state.students || []).find(x => x.id === studentId);
  if (!s) {
    showToast('Student not found.', 'error');
    return;
  }

  const container = document.getElementById('modal-container');
  container.innerHTML = `
    <div class="p-5 bg-slate-900 text-white flex items-center justify-between rounded-t-2xl">
      <div>
        <h3 class="font-bold text-sm">Edit Student: ${s.fullName || s.studentId}</h3>
        <p class="text-[11px] text-emerald-400 font-mono">${s.studentId}</p>
      </div>
      <button onclick="closeModal()" class="text-slate-400 hover:text-white p-1.5"><i class="fa-solid fa-xmark"></i></button>
    </div>
    <form onsubmit="handleUpdateStudent(event, ${studentId})" class="p-6 space-y-4 text-xs overflow-y-auto custom-scrollbar flex-1">
      <div>
        <label class="font-semibold text-slate-700 block mb-1">Full Name *</label>
        <input type="text" id="edit-name" required value="${(s.fullName || '').replace(/"/g, '&quot;')}" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none">
      </div>
      <div class="grid grid-cols-2 gap-4">
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Gender</label>
          <select id="edit-gender" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none">
            <option value="Male" ${s.gender === 'Male' ? 'selected' : ''}>Male</option>
            <option value="Female" ${s.gender === 'Female' ? 'selected' : ''}>Female</option>
          </select>
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Phone Number *</label>
          <input type="text" id="edit-phone" required value="${(s.phone || '').replace(/"/g, '&quot;')}" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none">
        </div>
      </div>
      <div class="grid grid-cols-2 gap-4">
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Email</label>
          <input type="email" id="edit-email" value="${(s.email || '').replace(/"/g, '&quot;')}" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none">
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">City</label>
          <input type="text" id="edit-city" value="${(s.city || 'Mogadishu').replace(/"/g, '&quot;')}" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none">
        </div>
      </div>
      <div>
        <label class="font-semibold text-slate-700 block mb-1">Address</label>
        <input type="text" id="edit-address" value="${(s.address || '').replace(/"/g, '&quot;')}" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none">
      </div>
      <div>
        <label class="font-semibold text-slate-700 block mb-1">Notes</label>
        <textarea id="edit-notes" rows="2" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none">${s.notes || ''}</textarea>
      </div>
      <div class="flex justify-end gap-3 pt-4 border-t border-slate-200">
        <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold text-xs">Cancel</button>
        <button type="submit" id="edit-submit-btn" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs">Save Changes</button>
      </div>
    </form>
  `;

  document.getElementById('modal-backdrop').classList.remove('hidden');
}

async function handleUpdateStudent(e, studentId) {
  e.preventDefault();
  const btn = document.getElementById('edit-submit-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }

  const body = {
    fullName: document.getElementById('edit-name').value.trim(),
    gender: document.getElementById('edit-gender').value,
    phone: document.getElementById('edit-phone').value.trim(),
    email: document.getElementById('edit-email').value.trim(),
    city: document.getElementById('edit-city').value.trim(),
    address: document.getElementById('edit-address').value.trim(),
    notes: document.getElementById('edit-notes').value.trim()
  };

  try {
    const res = await authFetch(`/api/students/${studentId}`, {
      method: 'PUT',
      body: JSON.stringify(body)
    });

    if (res.ok) {
      closeModal();
      const fresh = await reloadEntity('students');
      if (fresh) state.students = fresh;
      renderCurrentView();
      showToast('Student information updated successfully!', 'success');
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(err.message || 'Failed to update student.', 'error');
    }
  } catch (ex) {
    if (ex.message !== 'Unauthorized') showToast('Server error: ' + ex.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Save Changes'; }
  }
}

// =============================================================================
// DELETE STUDENT
// =============================================================================
async function deleteStudent(studentId, studentName) {
  let confirmed = false;
  if (window.Swal) {
    const result = await Swal.fire({
      title: 'Delete Student?',
      html: `Are you sure you want to delete <b>"${studentName}"</b>?<br><br><span class="text-xs text-rose-600">This will permanently remove the student and all linked enrollments and payment records from PostgreSQL.</span>`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#e11d48',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'Yes, Delete Student',
      cancelButtonText: 'Cancel'
    });
    confirmed = result.isConfirmed;
  } else {
    confirmed = confirm(`Are you sure you want to delete student "${studentName}"?\n\nThis will permanently remove the student record and associated enrollments and payments from PostgreSQL.`);
  }
  if (!confirmed) return;

  try {
    const res = await authFetch(`/api/students/${studentId}`, {
      method: 'DELETE'
    });

    if (res.ok) {
      closeModal();
      const [freshStudents, freshEnrollments, freshPayments] = await Promise.all([
        reloadEntity('students'),
        reloadEntity('enrollments'),
        reloadEntity('payments')
      ]);
      if (freshStudents) state.students = freshStudents;
      if (freshEnrollments) state.enrollments = freshEnrollments;
      if (freshPayments) state.payments = freshPayments;

      renderCurrentView();
      if (window.Swal) {
        Swal.fire({
          icon: 'success',
          title: 'Student Deleted',
          text: `Student "${studentName}" was permanently removed from PostgreSQL.`,
          timer: 2000,
          showConfirmButton: false
        });
      } else {
        showToast(`Student "${studentName}" deleted successfully.`, 'success');
      }
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(err.message || 'Failed to delete student.', 'error');
    }
  } catch (ex) {
    if (ex.message !== 'Unauthorized') showToast('Server error: ' + ex.message, 'error');
  }
}

// =============================================================================
// 4. PAYMENTS LEDGER VIEW
// =============================================================================
function renderPayments() {
  return `
    <div class="space-y-6">
      <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h3 class="text-base font-bold text-slate-900">Immutable Financial Transaction Ledger</h3>
          <p class="text-xs text-slate-500">All payments are permanently recorded with sequential receipt tracking</p>
        </div>
        <button onclick="openModal('record-payment-modal')" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg shadow transition flex items-center gap-2">
          <i class="fa-solid fa-dollar-sign"></i> Record New Payment
        </button>
      </div>

      <div class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="bg-slate-900 text-white text-xs font-semibold">
              <th class="p-3.5">Receipt #</th>
              <th class="p-3.5">Student</th>
              <th class="p-3.5">Program</th>
              <th class="p-3.5">Intake</th>
              <th class="p-3.5">Payment Date</th>
              <th class="p-3.5">Method</th>
              <th class="p-3.5">Amount Paid</th>
              <th class="p-3.5">Remaining Bal</th>
              <th class="p-3.5 text-center">Receipt</th>
            </tr>
          </thead>
          <tbody class="text-xs divide-y divide-slate-200">
            ${state.payments.map(p => `
              <tr class="hover:bg-slate-50 transition">
                <td class="p-3.5 font-mono font-bold text-slate-900">${p.receiptNumber}</td>
                <td class="p-3.5">
                  <span class="font-bold text-slate-900 block">${p.studentName}</span>
                  <span class="font-mono text-[10px] text-slate-500">${p.studentCode}</span>
                </td>
                <td class="p-3.5 font-medium text-slate-800">${p.courseName}</td>
                <td class="p-3.5 text-slate-600">${p.intakeName}</td>
                <td class="p-3.5 text-slate-700">${p.paymentDate}</td>
                <td class="p-3.5"><span class="px-2 py-0.5 bg-slate-100 text-slate-800 rounded font-semibold">${p.paymentMethod}</span></td>
                <td class="p-3.5 font-black text-emerald-700 text-sm">+$${Number(p.amount).toFixed(2)}</td>
                <td class="p-3.5 font-bold text-slate-700">$${Number(p.remainingBalance).toFixed(2)}</td>
                <td class="p-3.5 text-center">
                  <button onclick="showReceiptModal('${p.receiptNumber}')" class="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold rounded border border-emerald-200 shadow-2xs">
                    <i class="fa-solid fa-print"></i> Print
                  </button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// Show Printable Receipt Modal
function showReceiptModal(receiptNumber) {
  const p = state.payments.find(x => x.receiptNumber === receiptNumber);
  if (!p) return;

  document.getElementById('rcpt-num').textContent = p.receiptNumber;
  document.getElementById('rcpt-date').textContent = p.paymentDate;
  document.getElementById('rcpt-student-id').textContent = p.studentCode;
  document.getElementById('rcpt-student-name').textContent = p.studentName;
  document.getElementById('rcpt-course').textContent = p.courseName;
  document.getElementById('rcpt-intake').textContent = p.intakeName;
  document.getElementById('rcpt-method').textContent = p.paymentMethod;
  document.getElementById('rcpt-prev-bal').textContent = `$${Number(p.previousBalance).toFixed(2)}`;
  document.getElementById('rcpt-amount').textContent = `$${Number(p.amount).toFixed(2)}`;
  document.getElementById('rcpt-rem-bal').textContent = `$${Number(p.remainingBalance).toFixed(2)}`;
  document.getElementById('rcpt-recorded-by').textContent = p.recordedBy || 'Admin';

  document.getElementById('receipt-modal').classList.remove('hidden');
}

function closeReceiptModal() {
  document.getElementById('receipt-modal').classList.add('hidden');
}

// =============================================================================
// 5. INTAKES (COHORTS) VIEW
// 5. MONTHLY INTAKES & BATCHES VIEW (Separated by Year)
// =============================================================================
function selectIntakeYear(year) {
  state.selectedIntakeYear = Number(year);
  renderCurrentView();
}

function renderIntakes() {
  const allIntakes = state.intakes || [];
  
  // Extract all distinct years
  const detectedYears = Array.from(new Set(allIntakes.map(i => {
    if (i.year) return Number(i.year);
    if (i.startDate) return new Date(i.startDate).getFullYear();
    const match = (i.name || '').match(/\b(20\d\d)\b/);
    return match ? Number(match[1]) : 2026;
  }))).sort((a, b) => b - a);

  const availableYears = detectedYears.length > 0 ? detectedYears : [2026, 2025, 2027];
  const activeYear = state.selectedIntakeYear || (availableYears.includes(2026) ? 2026 : availableYears[0]);

  // Filter intakes for active year
  const yearIntakes = allIntakes.filter(i => {
    const y = i.year || (i.startDate ? new Date(i.startDate).getFullYear() : null) || (i.name.match(/\b(20\d\d)\b/)?.[1] ? Number(i.name.match(/\b(20\d\d)\b/)[1]) : null);
    return y === activeYear;
  }).sort((a, b) => {
    const dateA = a.startDate ? new Date(a.startDate) : new Date();
    const dateB = b.startDate ? new Date(b.startDate) : new Date();
    return dateA - dateB;
  });

  return `
    <div class="space-y-6">
      <!-- Header -->
      <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h3 class="text-base font-bold text-slate-900">Monthly Intakes & Cohort Batches</h3>
          <p class="text-xs text-slate-500 mt-0.5">Every month on the year has an intake batch. Cohorts are separated by year.</p>
        </div>
        <div class="flex items-center gap-2.5">
          <button onclick="openModal('create-intake-modal')" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center gap-2">
            <i class="fa-solid fa-plus"></i> New Monthly Batch
          </button>
        </div>
      </div>

      <!-- Year Selector Tabs -->
      <div class="flex items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-xs overflow-x-auto">
        <span class="text-xs font-bold text-slate-400 px-3 uppercase tracking-wider">Year:</span>
        ${availableYears.map(y => `
          <button onclick="selectIntakeYear(${y})" class="px-4 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${activeYear === y ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'}">
            ${y} Batches ${y === 2026 ? '★ (Current)' : ''}
          </button>
        `).join('')}
      </div>

      <!-- Monthly Batches Grid for Active Year -->
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        ${yearIntakes.length === 0 ? `
          <div class="col-span-full bg-white p-8 rounded-2xl border border-slate-200 text-center text-slate-400">
            <i class="fa-regular fa-calendar-xmark text-3xl text-slate-300 mb-2 block"></i>
            <p class="font-medium text-slate-600">No monthly batches configured for ${activeYear} yet.</p>
            <button onclick="openModal('create-intake-modal')" class="mt-3 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition">
              + Create ${activeYear} Batch
            </button>
          </div>
        ` : yearIntakes.map(intake => {
          const studentCount = (state.students || []).filter(s => 
            (s.enrollments || []).some(e => e.intakeId === intake.id || e.intakeName === intake.name) ||
            s.latestIntake === intake.name
          ).length;
          const safeName = (intake.name || '').replace(/'/g, "\\'");
          const startStr = intake.startDate ? new Date(intake.startDate).toLocaleDateString() : '';
          const endStr = intake.endDate ? new Date(intake.endDate).toLocaleDateString() : '';

          return `
            <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between hover:border-emerald-300 transition">
              <div>
                <div class="flex items-center justify-between mb-2">
                  <span class="font-mono text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100">${intake.code}</span>
                  <span class="px-2 py-0.5 rounded text-[10px] font-bold ${intake.registrationOpen ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}">
                    ${intake.registrationOpen ? 'Open' : 'Closed'}
                  </span>
                </div>
                <h4 class="font-bold text-slate-900 text-base mt-1">${intake.name}</h4>
                <p class="text-xs text-slate-400 mt-0.5 font-medium">${startStr} &bull; ${endStr}</p>
                <div class="mt-3.5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span class="text-slate-500 font-medium">Students Enrolled:</span>
                  <span class="font-bold text-slate-900 px-2 py-0.5 bg-slate-100 rounded-md">${studentCount}</span>
                </div>
              </div>
              <div class="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <button onclick="openModal('create-enrollment-modal')" class="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold rounded-lg text-[11px] border border-emerald-200 transition flex items-center gap-1">
                  <i class="fa-solid fa-user-plus text-[10px]"></i> Enroll
                </button>
                <button onclick="deleteIntake(${intake.id}, '${safeName}')" class="px-2 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-lg text-[11px] border border-rose-200 transition" title="Delete Batch">
                  <i class="fa-regular fa-trash-can"></i>
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

// =============================================================================
// 6. COURSES & CURRICULUM VIEW
// =============================================================================
function renderCourses() {
  return `
    <div class="space-y-6">
      <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h3 class="text-base font-bold text-slate-900">Courses & Program Curricula</h3>
          <p class="text-xs text-slate-500">Advanced Courses (No exams), Diploma in ICT (Exams), Basic Computer Application (Exams)</p>
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        ${state.courses.map(course => `
          <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-5 flex flex-col justify-between">
            <div>
              <div class="flex items-center justify-between mb-2">
                <span class="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${course.categoryName === 'Advanced Courses' ? 'bg-purple-100 text-purple-800' : (course.categoryName === 'Diploma in ICT' ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800')}">
                  ${course.categoryName}
                </span>
                <span class="text-xs font-bold text-slate-800">$${course.defaultFee}</span>
              </div>
              <h4 class="font-bold text-slate-900 text-base">${course.name}</h4>
              <p class="text-xs text-slate-500 mt-1">${course.description}</p>
              <div class="my-3 py-2 bg-slate-50 rounded-lg px-3 flex justify-between text-xs font-semibold text-slate-700">
                <span>Duration: ${course.durationMonths} Months</span>
                <span>Exams: ${course.hasExams ? 'Required' : 'None'}</span>
              </div>

              <!-- Modules List -->
              ${course.modules && course.modules.length > 0 ? `
                <div class="mt-3">
                  <span class="text-[11px] font-bold text-slate-700 uppercase block mb-1">Curriculum Modules (${course.modules.length})</span>
                  <div class="space-y-1 max-h-32 overflow-y-auto custom-scrollbar pr-1">
                    ${course.modules.map(m => `
                      <div class="text-[11px] text-slate-600 flex justify-between py-1 border-b border-slate-100">
                        <span class="font-medium">${m.sequenceOrder}. ${m.name}</span>
                        <span class="text-slate-400 font-mono">${m.durationMonths} mo</span>
                      </div>
                    `).join('')}
                  </div>
                </div>
              ` : ''}
            </div>

            <div class="mt-4 pt-3 border-t border-slate-100 flex justify-between items-center text-xs">
              <span class="text-slate-500">Days: ${course.defaultScheduleType === 'Weekend' ? 'Thursday & Friday' : 'Saturday to Wednesday'}</span>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

// =============================================================================
// 7. CLASS SECTIONS VIEW
// =============================================================================
function renderClasses() {
  return `
    <div class="space-y-6">
      <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h3 class="text-base font-bold text-slate-900">Class Sections</h3>
          <p class="text-xs text-slate-500">Manage individual course sections (Section A, Section B) running across different rooms</p>
        </div>
        <button onclick="openModal('create-section-modal')" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg shadow transition flex items-center gap-2">
          <i class="fa-solid fa-plus"></i> Add Class Section
        </button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        ${state.classSections.map(sec => `
          <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded border border-emerald-200">${sec.roomName}</span>
              <span class="text-xs text-slate-500 font-semibold">${sec.enrolledCount} / ${sec.maxCapacity} Enrolled</span>
            </div>
            <h4 class="font-bold text-slate-900 text-base">${sec.sectionName}</h4>
            <p class="text-xs font-medium text-slate-600 mt-0.5">${sec.courseName} &bull; ${sec.intakeName}</p>
            <div class="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-1">
              <div><strong class="text-slate-800">Assigned Faculty:</strong> ${sec.instructorName}</div>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

// =============================================================================
// 8. EXAMS & GRADING VIEW
// =============================================================================
function renderExams() {
  return `
    <div class="space-y-6">
      <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h3 class="text-base font-bold text-slate-900">Exams & Grading Rules</h3>
          <p class="text-xs text-slate-500">Exams for Diploma in ICT & Basic Computer. Note: Advanced courses do NOT have exams.</p>
        </div>
        <button onclick="openModal('create-exam-modal')" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg shadow transition flex items-center gap-2">
          <i class="fa-solid fa-plus"></i> Schedule Exam
        </button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
        ${state.exams.map(ex => `
          <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded border border-blue-200">${ex.courseName}</span>
              <span class="text-xs text-slate-500 font-semibold">${ex.examDate}</span>
            </div>
            <h4 class="font-bold text-slate-900 text-base">${ex.title}</h4>
            <p class="text-xs text-slate-600 mt-0.5">Module: ${ex.moduleName} &bull; ${ex.intakeName}</p>
            <div class="grid grid-cols-3 gap-3 my-3 p-3 bg-slate-50 rounded-lg text-center text-xs">
              <div>
                <span class="text-slate-500 block">Max Marks</span>
                <strong class="text-slate-900 text-sm">${ex.maxMarks}</strong>
              </div>
              <div>
                <span class="text-slate-500 block">Pass Marks</span>
                <strong class="text-emerald-700 text-sm">${ex.passMarks}</strong>
              </div>
              <div>
                <span class="text-slate-500 block">Passed</span>
                <strong class="text-emerald-700 text-sm">${ex.passedCount} / ${ex.candidateCount}</strong>
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

// =============================================================================
// 9. CERTIFICATES VIEW
// =============================================================================
function renderCertificates() {
  return `
    <div class="space-y-6">
      <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h3 class="text-base font-bold text-slate-900">Certificates Repository</h3>
          <p class="text-xs text-slate-500">Official completion credentials linked permanently to student, course, and intake</p>
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        ${state.certificates.map(cert => `
          <div class="bg-gradient-to-b from-white to-slate-50 rounded-xl border-2 border-emerald-500/30 p-6 shadow-sm relative overflow-hidden">
            <div class="flex items-center justify-between mb-3">
              <span class="font-mono text-xs font-bold text-emerald-800">${cert.certificateNumber}</span>
              <span class="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-bold rounded">${cert.classification}</span>
            </div>
            <h4 class="font-bold text-slate-900 text-base">${cert.studentName}</h4>
            <p class="text-xs text-slate-600 mt-1">${cert.courseName}</p>
            <p class="text-xs text-slate-500 mt-0.5">${cert.intakeName} &bull; Issued: ${cert.issueDate}</p>
            <div class="mt-4 pt-3 border-t border-slate-200 flex justify-between items-center text-xs">
              <span class="text-emerald-700 font-semibold"><i class="fa-solid fa-check"></i> Fee Settled</span>
              <button onclick="showToast('Official certificate print preview ready', 'success')" class="text-blue-600 font-bold hover:underline">View</button>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

// =============================================================================
// 10. ROOMS & INSTRUCTORS VIEW
// =============================================================================
function renderRooms() {
  return `
    <div class="space-y-6">
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <!-- Rooms List -->
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h3 class="font-bold text-slate-900 text-base mb-3">Classrooms & Computer Labs</h3>
          <div class="space-y-3">
            ${state.rooms.map(r => `
              <div class="flex items-center justify-between p-3 rounded-lg border border-slate-200 bg-slate-50/70 text-xs">
                <div>
                  <span class="font-bold text-slate-900 text-sm block">${r.name}</span>
                  <span class="text-slate-500">Capacity: ${r.capacity} Students &bull; ${r.notes}</span>
                </div>
                <span class="px-2 py-1 bg-emerald-100 text-emerald-800 font-bold rounded">${r.status}</span>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- Instructors List -->
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h3 class="font-bold text-slate-900 text-base mb-3">Faculty & Instructors</h3>
          <div class="space-y-3">
            ${state.instructors.map(inst => `
              <div class="flex items-center justify-between p-3 rounded-lg border border-slate-200 bg-slate-50/70 text-xs">
                <div>
                  <span class="font-bold text-slate-900 text-sm block">${inst.name}</span>
                  <span class="text-slate-600">${inst.specialization}</span>
                  <span class="text-slate-400 block text-[11px]">${inst.phone} &bull; ${inst.email}</span>
                </div>
                <span class="px-2 py-1 bg-blue-100 text-blue-800 font-bold rounded">${inst.status}</span>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    </div>
  `;
}

// =============================================================================
// 11. REPORTS VIEW
// =============================================================================
function renderReports() {
  return `
    <div class="space-y-6">
      <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <h3 class="text-base font-bold text-slate-900">Institutional Reports & Analytics</h3>
        <p class="text-xs text-slate-500">Revenue breakdowns, cohort analysis, and facility utilization</p>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
        <!-- Revenue by Course -->
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h4 class="font-bold text-slate-900 text-sm mb-3">Tuition Revenue by Course Category</h4>
          <table class="w-full text-left">
            <thead class="bg-slate-100 text-slate-700 font-semibold">
              <tr>
                <th class="p-2">Program</th>
                <th class="p-2">Enrolled</th>
                <th class="p-2">Collected</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr>
                <td class="p-2 font-bold">Diploma in ICT</td>
                <td class="p-2">20</td>
                <td class="p-2 font-black text-emerald-700">$200.00</td>
              </tr>
              <tr>
                <td class="p-2 font-bold">Basic Computer Application</td>
                <td class="p-2">18</td>
                <td class="p-2 font-black text-emerald-700">$10.00</td>
              </tr>
              <tr>
                <td class="p-2 font-bold">Advanced Courses</td>
                <td class="p-2">12</td>
                <td class="p-2 font-black text-emerald-700">$180.00</td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Room Utilization -->
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h4 class="font-bold text-slate-900 text-sm mb-3">Room Capacity & Utilization</h4>
          <table class="w-full text-left">
            <thead class="bg-slate-100 text-slate-700 font-semibold">
              <tr>
                <th class="p-2">Room</th>
                <th class="p-2">Capacity</th>
                <th class="p-2">Weekly Sessions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr>
                <td class="p-2 font-bold">Room 1</td>
                <td class="p-2">35</td>
                <td class="p-2 font-bold text-blue-700">10 Hours</td>
              </tr>
              <tr>
                <td class="p-2 font-bold">Room 2</td>
                <td class="p-2">35</td>
                <td class="p-2 font-bold text-blue-700">10 Hours</td>
              </tr>
              <tr>
                <td class="p-2 font-bold">Room 3</td>
                <td class="p-2">30</td>
                <td class="p-2 font-bold text-blue-700">8 Hours</td>
              </tr>
              <tr>
                <td class="p-2 font-bold">Lab 1</td>
                <td class="p-2">25</td>
                <td class="p-2 font-bold text-emerald-700">15 Hours</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

// =============================================================================
// ENROLLMENTS VIEW (was missing â€” caused crash)
// =============================================================================
function renderEnrollments() {
  const enrollments = state.enrollments || [];
  return `
    <div class="space-y-6">
      <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h3 class="font-bold text-slate-900 text-sm">All Student Enrollments</h3>
          <p class="text-slate-500 text-xs">${enrollments.length} enrollment records in database</p>
        </div>
        <button onclick="openModal('create-enrollment-modal')" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg shadow transition flex items-center gap-2">
          <i class="fa-solid fa-plus"></i> New Enrollment
        </button>
      </div>
      <div class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="bg-slate-900 text-white text-xs font-semibold">
              <th class="p-3.5">Student</th>
              <th class="p-3.5">Course</th>
              <th class="p-3.5">Intake</th>
              <th class="p-3.5">Section</th>
              <th class="p-3.5">Total Fee</th>
              <th class="p-3.5">Paid</th>
              <th class="p-3.5">Balance</th>
              <th class="p-3.5">Status</th>
            </tr>
          </thead>
          <tbody class="text-xs divide-y divide-slate-200">
            ${enrollments.length === 0 ? '<tr><td colspan="8" class="p-6 text-center text-slate-400">No enrollments yet. Click "New Enrollment" to enroll a student into a course.</td></tr>' : ''}
            ${enrollments.map(e => `
              <tr class="hover:bg-slate-50 transition">
                <td class="p-3.5 font-bold text-slate-900">${e.studentCode || ''} ${e.studentName || ''}</td>
                <td class="p-3.5 text-slate-800">${e.courseName || ''}</td>
                <td class="p-3.5 text-slate-600">${e.intakeName || ''}</td>
                <td class="p-3.5 text-emerald-700 font-medium">${e.sectionName || 'Unassigned'}</td>
                <td class="p-3.5 font-semibold">$${(e.totalExpectedAmount || 0).toFixed(2)}</td>
                <td class="p-3.5 text-emerald-700 font-bold">$${(e.totalPaid || 0).toFixed(2)}</td>
                <td class="p-3.5 font-bold ${(e.remainingBalance || 0) > 0 ? 'text-rose-600' : 'text-emerald-600'}">$${(e.remainingBalance || 0).toFixed(2)}</td>
                <td class="p-3.5"><span class="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded font-bold text-[10px]">${e.status || 'Active'}</span></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}


// =============================================================================
// 12. MODALS ENGINE & INTERACTIONS
// =============================================================================
function openModal(modalType) {
  const container = document.getElementById('modal-container');

  if (modalType === 'register-student-modal') {
    container.innerHTML = `
      <div class="p-5 bg-slate-900 text-white flex items-center justify-between">
        <h3 class="font-bold text-sm">Register New Student</h3>
        <button onclick="closeModal()" class="text-slate-400 hover:text-white"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <form onsubmit="handleRegisterStudent(event)" class="p-6 space-y-4 text-xs overflow-y-auto custom-scrollbar flex-1">
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Full Name *</label>
          <input type="text" id="reg-name" required placeholder="e.g. Jama Hassan Mohamed" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Gender</label>
            <select id="reg-gender" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
              <option value="Male">Male</option>
              <option value="Female">Female</option>
            </select>
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Phone *</label>
            <input type="text" id="reg-phone" required placeholder="+252 61..." class="w-full px-3 py-2 border border-slate-300 rounded-lg">
          </div>
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Email</label>
          <input type="email" id="reg-email" placeholder="student@tanaad.edu.so" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
        </div>
        <div class="flex justify-end gap-3 pt-4 border-t border-slate-200">
          <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold">Cancel</button>
          <button type="submit" id="reg-submit-btn" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold">Register Student</button>
        </div>
      </form>
    `;
  } else if (modalType === 'record-payment-modal') {
    const enrOptions = (state.enrollments || []).map(e =>
      `<option value="${e.id}" data-student-id="${e.studentId}">${e.studentCode || ''} - ${e.studentName || ''} / ${e.courseName || ''} (Bal: $${(e.remainingBalance || 0).toFixed(2)})</option>`
    ).join('');
    container.innerHTML = `
      <div class="p-5 bg-slate-900 text-white flex items-center justify-between">
        <h3 class="font-bold text-sm">Record Fee Payment (Immutable Ledger)</h3>
        <button onclick="closeModal()" class="text-slate-400 hover:text-white"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <form onsubmit="handleRecordPayment(event)" class="p-6 space-y-4 text-xs overflow-y-auto custom-scrollbar flex-1">
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Select Student Enrollment *</label>
          <select id="pay-enrollment" required class="w-full px-3 py-2 border border-slate-300 rounded-lg">
            <option value="">-- Select an enrolled student --</option>
            ${enrOptions}
          </select>
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Amount Paid ($) *</label>
            <input type="number" step="0.01" id="pay-amount" required placeholder="e.g. 5.00" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Payment Method *</label>
            <select id="pay-method" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
              <option value="Cash">Cash</option>
              <option value="Zaad">Zaad (Telesom)</option>
              <option value="E-Dahab">E-Dahab</option>
              <option value="Bank Transfer">Bank Transfer</option>
            </select>
          </div>
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Notes / Remarks</label>
          <input type="text" id="pay-notes" placeholder="e.g. Month 1 partial payment" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
        </div>
        <div class="flex justify-end gap-3 pt-4 border-t border-slate-200">
          <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold">Cancel</button>
          <button type="submit" id="pay-submit-btn" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold">Save Transaction & Print Receipt</button>
        </div>
      </form>
    `;
  } else if (modalType === 'create-exam-modal') {
    container.innerHTML = `
      <div class="p-5 bg-slate-900 text-white flex items-center justify-between">
        <h3 class="font-bold text-sm">Schedule Exam</h3>
        <button onclick="closeModal()" class="text-slate-400 hover:text-white"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <form onsubmit="handleCreateExam(event)" class="p-6 space-y-4 text-xs">
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Select Program / Course *</label>
          <select id="exam-course" required onchange="handleExamCourseChange(this.value)" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
            <option value="">-- Select Course --</option>
            ${state.courses.map(c => `<option value="${c.id}" data-has-exams="${c.hasExams}">${c.name || c.code}</option>`).join('')}
          </select>
          <p id="exam-warning" class="text-[11px] text-rose-600 mt-1 font-bold hidden">
            <i class="fa-solid fa-ban"></i> Advanced courses do NOT have exams. Creation is strictly prohibited.
          </p>
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Intake *</label>
          <select id="exam-intake" required class="w-full px-3 py-2 border border-slate-300 rounded-lg">
            ${state.intakes.map(i => `<option value="${i.id}">${i.name || i.code}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Exam Title *</label>
          <input type="text" id="exam-title" required placeholder="e.g. Web Design Final Exam" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Exam Date *</label>
          <input type="date" id="exam-date" required class="w-full px-3 py-2 border border-slate-300 rounded-lg">
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Max Marks</label>
            <input type="number" id="exam-max" value="100" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Pass Marks</label>
            <input type="number" id="exam-pass" value="50" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
          </div>
        </div>
        <div class="flex justify-end gap-3 pt-4 border-t border-slate-200">
          <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold">Cancel</button>
          <button type="submit" id="exam-submit-btn" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold">Schedule Exam</button>
        </div>
      </form>
    `;
  } else if (modalType === 'create-enrollment-modal') {
    container.innerHTML = `
      <div class="p-5 bg-slate-900 text-white flex items-center justify-between">
        <h3 class="font-bold text-sm">Enroll Student in Course</h3>
        <button onclick="closeModal()" class="text-slate-400 hover:text-white"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <form onsubmit="handleCreateEnrollment(event)" class="p-6 space-y-4 text-xs overflow-y-auto custom-scrollbar flex-1">
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Student *</label>
          <select id="enr-student" required class="w-full px-3 py-2 border border-slate-300 rounded-lg">
            <option value="">-- Select Student --</option>
            ${state.students.map(s => `<option value="${s.id}">${s.studentId || s.studentCode} - ${s.fullName}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Course *</label>
          <select id="enr-course" required class="w-full px-3 py-2 border border-slate-300 rounded-lg">
            <option value="">-- Select Course --</option>
            ${state.courses.map(c => `<option value="${c.id}">${c.name || c.code} ($${c.defaultFee || 0})</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Monthly Intake Batch *</label>
          <select id="enr-intake" required class="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none">
            <option value="">-- Select Monthly Batch --</option>
            ${renderIntakeSelectOptions()}
          </select>
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Start Date</label>
            <input type="date" id="enr-start" value="${new Date().toISOString().split('T')[0]}" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs">
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Discount ($)</label>
            <input type="number" step="0.01" id="enr-discount" value="0" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs">
          </div>
        </div>
        <div class="flex justify-end gap-3 pt-4 border-t border-slate-200">
          <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold text-xs">Cancel</button>
          <button type="submit" id="enr-submit-btn" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs">Enroll Student</button>
        </div>
      </form>
    `;
  } else if (modalType === 'create-intake-modal') {
    const currentYear = new Date().getFullYear();
    const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    container.innerHTML = `
      <div class="p-5 bg-slate-900 text-white flex items-center justify-between rounded-t-2xl">
        <h3 class="font-bold text-sm">Create Monthly Intake Batch</h3>
        <button onclick="closeModal()" class="text-slate-400 hover:text-white p-1.5"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <form onsubmit="handleCreateIntake(event)" class="p-6 space-y-4 text-xs">
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Batch Month *</label>
            <select id="intake-month" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs" onchange="syncIntakeName()">
              ${months.map(m => `<option value="${m}">${m}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Batch Year *</label>
            <input type="number" id="intake-year" value="${currentYear}" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs" oninput="syncIntakeName()">
          </div>
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Batch Name *</label>
          <input type="text" id="intake-name" required value="January ${currentYear} Batch" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold">
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Start Date</label>
            <input type="date" id="intake-start" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs">
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">End Date</label>
            <input type="date" id="intake-end" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs">
          </div>
        </div>
        <div class="flex items-center gap-2 pt-1">
          <input type="checkbox" id="intake-open" checked class="rounded text-emerald-600">
          <label for="intake-open" class="font-semibold text-slate-700">Registration Open for Admissions</label>
        </div>
        <div class="flex justify-end gap-3 pt-4 border-t border-slate-200">
          <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold text-xs">Cancel</button>
          <button type="submit" id="intake-submit-btn" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs">Create Monthly Batch</button>
        </div>
      </form>
    `;
    setTimeout(syncIntakeName, 50);
  } else if (modalType === 'create-section-modal') {
    container.innerHTML = `
      <div class="p-5 bg-slate-900 text-white flex items-center justify-between">
        <h3 class="font-bold text-sm">Create Class Section</h3>
        <button onclick="closeModal()" class="text-slate-400 hover:text-white"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <form onsubmit="handleCreateSection(event)" class="p-6 space-y-4 text-xs">
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Section Name *</label>
          <input type="text" id="sec-name" required placeholder="e.g. Section A" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Course *</label>
            <select id="sec-course" required class="w-full px-3 py-2 border border-slate-300 rounded-lg">
              ${state.courses.map(c => `<option value="${c.id}">${c.name || c.code}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Intake *</label>
            <select id="sec-intake" required class="w-full px-3 py-2 border border-slate-300 rounded-lg">
              ${state.intakes.map(i => `<option value="${i.id}">${i.name || i.code}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Instructor</label>
            <select id="sec-instructor" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
              <option value="">-- Optional --</option>
              ${state.instructors.map(i => `<option value="${i.id}">${i.name}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Room</label>
            <select id="sec-room" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
              <option value="">-- Optional --</option>
              ${state.rooms.map(r => `<option value="${r.id}">${r.name} (Cap: ${r.capacity})</option>`).join('')}
            </select>
          </div>
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Max Capacity</label>
          <input type="number" id="sec-capacity" value="30" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
        </div>
        <div class="flex justify-end gap-3 pt-4 border-t border-slate-200">
          <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold">Cancel</button>
          <button type="submit" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold">Create Section</button>
        </div>
      </form>
    `;
  } else if (modalType === 'add-schedule-modal') {
    const secOptions = (state.classSections || []).map(s =>
      `<option value="${s.id}">${s.sectionName} - ${s.courseName || ''}</option>`
    ).join('');
    const slotOptions = (state.timeSlots || []).map(t =>
      `<option value="${t.id}">${t.name || (t.startTime + ' - ' + t.endTime)}</option>`
    ).join('');
    container.innerHTML = `
      <div class="p-5 bg-slate-900 text-white flex items-center justify-between">
        <h3 class="font-bold text-sm">Add Schedule to Section</h3>
        <button onclick="closeModal()" class="text-slate-400 hover:text-white"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <form onsubmit="handleAddSchedule(event)" class="p-6 space-y-4 text-xs">
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Class Section *</label>
          <select id="sched-section" required class="w-full px-3 py-2 border border-slate-300 rounded-lg">
            <option value="">-- Select Section --</option>
            ${secOptions}
          </select>
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Day *</label>
            <select id="sched-day" required class="w-full px-3 py-2 border border-slate-300 rounded-lg">
              <option>Saturday</option><option>Sunday</option><option>Monday</option>
              <option>Tuesday</option><option>Wednesday</option><option>Thursday</option>
            </select>
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Time Slot *</label>
            <select id="sched-slot" required class="w-full px-3 py-2 border border-slate-300 rounded-lg">
              ${slotOptions}
            </select>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Room</label>
            <select id="sched-room" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
              <option value="">-- Auto --</option>
              ${state.rooms.map(r => `<option value="${r.id}">${r.name}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Instructor</label>
            <select id="sched-instructor" class="w-full px-3 py-2 border border-slate-300 rounded-lg">
              <option value="">-- Auto --</option>
              ${state.instructors.map(i => `<option value="${i.id}">${i.name}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="flex justify-end gap-3 pt-4 border-t border-slate-200">
          <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold">Cancel</button>
          <button type="submit" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold">Add Schedule</button>
        </div>
      </form>
    `;
  }

  document.getElementById('modal-backdrop').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

function closeModal() {
  document.getElementById('modal-backdrop').classList.add('hidden');
}

function handleExamCourseChange(courseId) {
  const course = state.courses.find(c => c.id == courseId);
  const warn = document.getElementById('exam-warning');
  const btn = document.getElementById('exam-submit-btn');
  if (course && course.hasExams === false) {
    warn.classList.remove('hidden');
    btn.disabled = true;
    btn.classList.add('opacity-50', 'cursor-not-allowed');
  } else {
    warn.classList.add('hidden');
    btn.disabled = false;
    btn.classList.remove('opacity-50', 'cursor-not-allowed');
  }
}

// =============================================================================
// FORM HANDLERS â€” ALL NOW POST TO BACKEND API
// =============================================================================

async function handleRegisterStudent(e) {
  e.preventDefault();
  const btn = document.getElementById('reg-submit-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
  const body = {
    fullName: document.getElementById('reg-name').value.trim(),
    gender: document.getElementById('reg-gender').value,
    phone: document.getElementById('reg-phone').value.trim(),
    email: document.getElementById('reg-email').value.trim()
  };
  try {
    const res = await authFetch('/api/students', { method: 'POST', body: JSON.stringify(body) });
    if (res.ok) {
      const student = await res.json();
      closeModal();
      const fresh = await reloadEntity('students');
      if (fresh) state.students = fresh;
      renderCurrentView();
      showToast(`Student ${student.studentId || student.studentCode || ''} registered in database!`, 'success');
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(err.message || 'Failed to register student', 'error');
    }
  } catch (ex) {
    if (ex.message !== 'Unauthorized') showToast('Server error: ' + ex.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Register Student'; }
  }
}

async function handleRecordPayment(e) {
  e.preventDefault();
  const btn = document.getElementById('pay-submit-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
  const enrollmentSelect = document.getElementById('pay-enrollment');
  const enrollmentId = Number(enrollmentSelect.value);
  const selectedOption = enrollmentSelect.selectedOptions[0];
  const studentId = Number(selectedOption?.dataset?.studentId || 0);
  const amount = Number(document.getElementById('pay-amount').value);
  const method = document.getElementById('pay-method').value;
  const notes = document.getElementById('pay-notes')?.value || '';
  const user = getCurrentUser();
  const body = {
    studentId, enrollmentId, amount,
    paymentMethod: method,
    recordedBy: user.fullName || user.username || 'Admin',
    notes
  };
  try {
    const res = await authFetch('/api/payments', { method: 'POST', body: JSON.stringify(body) });
    if (res.ok) {
      const payment = await res.json();
      closeModal();
      const [freshPay, freshEnr] = await Promise.all([reloadEntity('payments'), reloadEntity('enrollments')]);
      if (freshPay) state.payments = freshPay;
      if (freshEnr) state.enrollments = freshEnr;
      renderCurrentView();
      if (payment.receiptNumber) showReceiptModal(payment.receiptNumber);
      showToast(`Payment of $${amount.toFixed(2)} recorded in database ledger!`, 'success');
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(err.message || 'Failed to record payment', 'error');
    }
  } catch (ex) {
    if (ex.message !== 'Unauthorized') showToast('Server error: ' + ex.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Save Transaction & Print Receipt'; }
  }
}

function openRecordPaymentForStudent(studentId) {
  closeModal();
  openModal('record-payment-modal');
  setTimeout(() => {
    const sel = document.getElementById('pay-enrollment');
    if (sel) {
      for (let opt of sel.options) {
        if (opt.dataset.studentId == studentId) { opt.selected = true; break; }
      }
    }
  }, 100);
}

async function handleCreateExam(e) {
  e.preventDefault();
  const btn = document.getElementById('exam-submit-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
  const body = {
    title: document.getElementById('exam-title').value.trim(),
    courseId: Number(document.getElementById('exam-course').value),
    intakeId: Number(document.getElementById('exam-intake').value),
    examDate: document.getElementById('exam-date').value,
    maxMarks: Number(document.getElementById('exam-max').value),
    passMarks: Number(document.getElementById('exam-pass').value)
  };
  try {
    const res = await authFetch('/api/exams', { method: 'POST', body: JSON.stringify(body) });
    if (res.ok) {
      closeModal();
      const fresh = await reloadEntity('exams');
      if (fresh) state.exams = fresh;
      renderCurrentView();
      showToast('Exam scheduled in database!', 'success');
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(err.message || 'Failed to create exam', 'error');
    }
  } catch (ex) {
    if (ex.message !== 'Unauthorized') showToast('Server error: ' + ex.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Schedule Exam'; }
  }
}

async function handleCreateEnrollment(e) {
  e.preventDefault();
  const btn = document.getElementById('enr-submit-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Enrolling...'; }
  const startDate = document.getElementById('enr-start').value || new Date().toISOString().split('T')[0];
  const body = {
    studentId: Number(document.getElementById('enr-student').value),
    courseId: Number(document.getElementById('enr-course').value),
    intakeId: Number(document.getElementById('enr-intake').value),
    startDate, expectedEndDate: startDate,
    discount: Number(document.getElementById('enr-discount').value || 0),
    scheduleType: 'Normal'
  };
  try {
    const res = await authFetch('/api/enrollments', { method: 'POST', body: JSON.stringify(body) });
    if (res.ok) {
      closeModal();
      const [freshEnr, freshStudents] = await Promise.all([reloadEntity('enrollments'), reloadEntity('students')]);
      if (freshEnr) state.enrollments = freshEnr;
      if (freshStudents) state.students = freshStudents;
      renderCurrentView();
      showToast('Student enrolled in database!', 'success');
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(err.message || 'Failed to create enrollment', 'error');
    }
  } catch (ex) {
    if (ex.message !== 'Unauthorized') showToast('Server error: ' + ex.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Enroll Student'; }
  }
}

async function handleCreateIntake(e) {
  e.preventDefault();
  const body = {
    name: document.getElementById('intake-name').value.trim(),
    startDate: document.getElementById('intake-start').value,
    endDate: document.getElementById('intake-end').value,
    registrationOpen: document.getElementById('intake-open').checked
  };
  try {
    const res = await authFetch('/api/intakes', { method: 'POST', body: JSON.stringify(body) });
    if (res.ok) {
      closeModal();
      const fresh = await reloadEntity('intakes');
      if (fresh) state.intakes = fresh;
      renderCurrentView();
      showToast('Intake created in database!', 'success');
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(err.message || 'Failed to create intake', 'error');
    }
  } catch (ex) {
    if (ex.message !== 'Unauthorized') showToast('Server error: ' + ex.message, 'error');
  }
}

async function handleCreateSection(e) {
  e.preventDefault();
  const body = {
    sectionName: document.getElementById('sec-name').value.trim(),
    courseId: Number(document.getElementById('sec-course').value),
    intakeId: Number(document.getElementById('sec-intake').value),
    instructorId: Number(document.getElementById('sec-instructor').value) || null,
    roomId: Number(document.getElementById('sec-room').value) || null,
    maxCapacity: Number(document.getElementById('sec-capacity').value || 30)
  };
  try {
    const res = await authFetch('/api/classsections', { method: 'POST', body: JSON.stringify(body) });
    if (res.ok) {
      closeModal();
      const fresh = await reloadEntity('classsections');
      if (fresh) state.classSections = fresh;
      renderCurrentView();
      showToast('Class section created in database!', 'success');
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(err.message || 'Failed to create section', 'error');
    }
  } catch (ex) {
    if (ex.message !== 'Unauthorized') showToast('Server error: ' + ex.message, 'error');
  }
}

async function handleAddSchedule(e) {
  e.preventDefault();
  const body = {
    classSectionId: Number(document.getElementById('sched-section').value),
    dayOfWeek: document.getElementById('sched-day').value,
    timeSlotId: Number(document.getElementById('sched-slot').value),
    roomId: Number(document.getElementById('sched-room').value) || null,
    instructorId: Number(document.getElementById('sched-instructor').value) || null
  };
  try {
    const res = await authFetch('/api/classsections/schedule', { method: 'POST', body: JSON.stringify(body) });
    if (res.ok) {
      closeModal();
      const [freshSec, freshTimetable] = await Promise.all([reloadEntity('classsections'), reloadEntity('timetable')]);
      if (freshSec) state.classSections = freshSec;
      if (freshTimetable) state.schedules = freshTimetable;
      renderCurrentView();
      showToast('Schedule added to database!', 'success');
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(err.message || 'Schedule conflict detected!', 'error');
    }
  } catch (ex) {
    if (ex.message !== 'Unauthorized') showToast('Server error: ' + ex.message, 'error');
  }
}

function testConflictScenario() {
  showToast("CONFLICT REJECTED: Room 1 is already booked at 08:00 AM for Hardware (A+) - Section A!", "error");
}

// =============================================================================
// SWEETALERT2 NOTIFICATIONS & CRUD HELPERS
// =============================================================================
function showToast(message, type = 'info') {
  if (window.Swal) {
    const icon = type === 'error' ? 'error' : (type === 'success' ? 'success' : (type === 'warning' ? 'warning' : 'info'));
    const Toast = Swal.mixin({
      toast: true,
      position: 'top-end',
      showConfirmButton: false,
      timer: 3500,
      timerProgressBar: true,
      didOpen: (toast) => {
        toast.onmouseenter = Swal.stopTimer;
        toast.onmouseleave = Swal.resumeTimer;
      }
    });
    Toast.fire({
      icon: icon,
      title: message
    });
    return;
  }

  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  const bg = type === 'success' ? 'bg-emerald-600' : (type === 'error' ? 'bg-rose-600' : 'bg-slate-900');
  toast.className = `${bg} text-white px-4 py-3 rounded-xl shadow-xl text-xs font-semibold flex items-center gap-3 transition-all duration-300 transform translate-y-2 opacity-0 pointer-events-auto border border-white/10`;
  toast.innerHTML = `
    <i class="fa-solid ${type === 'success' ? 'fa-circle-check' : (type === 'error' ? 'fa-triangle-exclamation' : 'fa-info')}"></i>
    <span>${message}</span>
  `;
  container.appendChild(toast);
  setTimeout(() => { toast.classList.remove('translate-y-2', 'opacity-0'); }, 50);
  setTimeout(() => {
    toast.classList.add('opacity-0', 'translate-x-2');
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

function renderIntakeSelectOptions() {
  const allIntakes = state.intakes || [];
  if (allIntakes.length === 0) {
    return '<option value="">No monthly batches loaded</option>';
  }

  const byYear = {};
  allIntakes.forEach(i => {
    const y = i.year || (i.startDate ? new Date(i.startDate).getFullYear() : null) || (i.name.match(/\b(20\d\d)\b/)?.[1] ? Number(i.name.match(/\b(20\d\d)\b/)[1]) : 2026);
    if (!byYear[y]) byYear[y] = [];
    byYear[y].push(i);
  });

  return Object.keys(byYear).sort((a, b) => b - a).map(year => `
    <optgroup label="${year} Monthly Batches">
      ${byYear[year].map(i => `<option value="${i.id}">${i.name} ${i.registrationOpen ? '★ (Open)' : ''}</option>`).join('')}
    </optgroup>
  `).join('');
}
window.renderIntakeSelectOptions = renderIntakeSelectOptions;

function syncIntakeName() {
  const mEl = document.getElementById('intake-month');
  const yEl = document.getElementById('intake-year');
  const nameEl = document.getElementById('intake-name');
  const startEl = document.getElementById('intake-start');
  const endEl = document.getElementById('intake-end');
  if (mEl && yEl && nameEl) {
    const month = mEl.value;
    const year = yEl.value;
    nameEl.value = `${month} ${year} Batch`;
    
    const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const monthIndex = months.indexOf(month);
    if (monthIndex >= 0 && startEl && endEl) {
      const sDate = new Date(Date.UTC(Number(year), monthIndex, 1));
      const eDate = new Date(Date.UTC(Number(year), monthIndex + 1, 0));
      startEl.value = sDate.toISOString().split('T')[0];
      endEl.value = eDate.toISOString().split('T')[0];
    }
  }
}
window.syncIntakeName = syncIntakeName;

async function deleteIntake(intakeId, intakeName) {
  let confirmed = false;
  if (window.Swal) {
    const res = await Swal.fire({
      title: 'Delete Batch?',
      html: `Are you sure you want to delete <b>"${intakeName}"</b>?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#e11d48',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'Yes, Delete',
      cancelButtonText: 'Cancel'
    });
    confirmed = res.isConfirmed;
  } else {
    confirmed = confirm(`Are you sure you want to delete batch "${intakeName}"?`);
  }
  if (!confirmed) return;

  try {
    const res = await authFetch(`/api/intakes/${intakeId}`, { method: 'DELETE' });
    if (res.ok) {
      state.intakes = await reloadEntity('intakes') || [];
      renderCurrentView();
      if (window.Swal) {
        Swal.fire({
          icon: 'success',
          title: 'Batch Deleted',
          text: `"${intakeName}" deleted successfully.`,
          timer: 1800,
          showConfirmButton: false
        });
      } else {
        showToast(`Batch "${intakeName}" deleted.`, 'success');
      }
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(err.message || 'Failed to delete batch.', 'error');
    }
  } catch (ex) {
    if (ex.message !== 'Unauthorized') showToast('Server error: ' + ex.message, 'error');
  }
}
window.deleteIntake = deleteIntake;

function filterStudentsTable() {
  const query = document.getElementById('student-search-input').value.toLowerCase();
  const rows = document.querySelectorAll('#students-table tbody tr');
  rows.forEach(row => {
    const text = row.textContent.toLowerCase();
    row.style.display = text.includes(query) ? '' : 'none';
  });
}

