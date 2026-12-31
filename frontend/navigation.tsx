import { mount } from './runtime'
import { comboInput } from './combobox'
import { batchComboOptions } from './options'
import {
  state,
  ui,
  VIEW_NEEDS,
  loadedKeys,
  startDeferredLoad,
  renderLoading,
  loadKeys,
  CORE_KEYS,
} from './store'
import { skeletonRows } from './format'
import { getToken, isManager } from './session'
import { showLoginPage } from './login'
import { syncBottomNav } from './filters'
import { renderDashboard } from './dashboard'
import { renderStudents } from './students'
import { renderClasses } from './sections'
import { renderTimetable } from './timetable'
import { renderAttendance, loadAttendance } from './attendance'
import { renderCourses } from './courses'
import { renderIntakes } from './intakes'
import { renderPayments, loadMonthlyLedgers } from './payments'
import { renderExams } from './exams'
import { renderCertificates } from './certificates'
import { renderBranches } from './branches'
import { renderRooms } from './facilities'
import { renderReports } from './reports'
import { renderUsers } from './users'
import { renderSettings } from './settings'
import { fetchStudentPage, fetchPaymentPage } from './pagination'
export {
  retryLoad,
  renderCurrentView,
  VIEWS,
  navigate,
  renderIntakeScope,
  currentView,
  toggleMobileSidebar,
  setIntakeScope,
  scopedIntakeName,
  canonicalizeRoute,
  toggleSidebarCollapse,
}

const INTAKE_SCOPE_VIEWS = ['students', 'attendance', 'payments', 'classes']
function renderIntakeScope() {
  const wrap = document.getElementById('intake-scope-wrap')
  const slot = document.getElementById('intake-scope-slot')
  if (!wrap || !slot) return
  wrap.style.display = INTAKE_SCOPE_VIEWS.includes(currentView()) ? '' : 'none'
  mount(
    slot,
    comboInput(
      'intakeScope',
      [{ value: '', label: 'All intakes' }, ...batchComboOptions(state.intakes)],
      ui.intakeScope,
      {
        placeholder: 'All intakes',
        onChange: (event) => {
          setIntakeScope(event.currentTarget.value)
        },
      },
    ),
  )
}
function setIntakeScope(value) {
  ui.intakeScope = value
  ui.studentIntake = value
  ui.paymentIntake = value
  ui.monthlyIntake = value
  state.studentPage.page = 1
  state.studentPage.loaded = false
  state.paymentPage.page = 1
  state.paymentPage.loaded = false
  renderCurrentView()
}
function scopedIntakeName() {
  return (state.intakes || []).find((i) => String(i.id) === String(ui.intakeScope))?.name || ''
}

function toggleSidebarCollapse() {
  const sidebar = document.getElementById('sidebar')
  sidebar.classList.toggle('sidebar-collapsed')
  localStorage.setItem(
    'tanaad_sidebar_collapsed',
    sidebar.classList.contains('sidebar-collapsed') ? '1' : '0',
  )
}
function toggleMobileSidebar(force?: boolean) {
  const sidebar = document.getElementById('sidebar')
  const backdrop = document.getElementById('sidebar-backdrop')
  const open = force !== undefined ? force : !sidebar.classList.contains('mobile-open')
  sidebar.classList.toggle('mobile-open', open)
  backdrop.classList.toggle('hidden', !open)
}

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
  settings: ['Settings', 'Profile, password, grade scales and fee structures'],
}
// Clean URLs (/students, /payments, ...). There is no Enrollments
// section (removed by design; enrollment lives inside Students), so
// /enrollments is an alias for /students. Legacy /#students links are
// rewritten to the clean path once, without a reload or history entry.
const ROUTE_ALIASES = { enrollments: 'students' }
function viewFromPath(pathname) {
  const segment = String(pathname || '/')
    .replace(/^\/+|\/+$/g, '')
    .split('/')[0]
    .toLowerCase()
  if (!segment) return 'dashboard'
  const view = ROUTE_ALIASES[segment] || segment
  return VIEWS[view] ? view : 'dashboard'
}
function canonicalizeRoute() {
  let view = null
  if (location.hash) {
    const hashView = location.hash.slice(1).split('?')[0].toLowerCase()
    const resolved = ROUTE_ALIASES[hashView] || hashView
    if (VIEWS[resolved]) view = resolved
  }
  if (!view) view = viewFromPath(location.pathname)
  const target = '/' + view
  if (location.pathname !== target || location.hash) {
    history.replaceState({ view }, '', target + location.search)
  }
  return view
}
function currentView() {
  return viewFromPath(location.pathname)
}
function navigate(view) {
  const resolved = ROUTE_ALIASES[view] || view
  const target = VIEWS[resolved] ? resolved : 'dashboard'
  if (location.pathname === '/' + target && !location.hash) {
    renderCurrentView()
    return
  }
  history.pushState({ view: target }, '', '/' + target)
  renderCurrentView()
}
function renderCurrentView() {
  canonicalizeRoute()
  if (!getToken()) {
    showLoginPage()
    return
  }
  let view = currentView()
  if (view === 'users' && !isManager()) {
    history.replaceState({ view: 'dashboard' }, '', '/dashboard')
    view = 'dashboard'
  }

  const [title, subtitle] = VIEWS[view]
  document.getElementById('page-title').textContent = title
  document.getElementById('page-subtitle').textContent = subtitle
  document.querySelectorAll('.nav-link').forEach((link) => {
    const active = link.id === 'nav-' + view
    link.classList.toggle('nav-active', active)
    if (active) {
      link.setAttribute('aria-current', 'page')
      link
        .closest('.sidebar-nav-group')
        ?.querySelector('.sidebar-group-toggle')
        ?.setAttribute('aria-expanded', 'true')
    } else link.removeAttribute('aria-current')
  })
  toggleMobileSidebar(false)
  renderIntakeScope()
  const missing = (VIEW_NEEDS[view] || []).filter((key) => !loadedKeys.has(key))
  if (missing.length) {
    // Background data for this view is still loading: show the skeleton
    // and render as soon as it lands (if the user is still on this view).
    mount(document.getElementById('main-view'), skeletonRows(6))
    startDeferredLoad().then(() => {
      if (currentView() === view && getToken()) renderCurrentView()
    })
    syncBottomNav(view)
    return
  }
  const renderers = {
    dashboard: renderDashboard,
    students: renderStudents,
    classes: renderClasses,
    timetable: renderTimetable,
    attendance: renderAttendance,
    courses: renderCourses,
    intakes: renderIntakes,
    payments: renderPayments,
    exams: renderExams,
    certificates: renderCertificates,
    branches: renderBranches,
    rooms: renderRooms,
    reports: renderReports,
    users: renderUsers,
    settings: renderSettings,
  }
  const main = document.getElementById('main-view')
  const errorBanner = state.loadErrors.length ? (
    <div className="mb-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl px-4 py-3 text-sm font-semibold flex flex-wrap gap-3 items-center justify-between">
      <span>Some data could not be loaded: {state.loadErrors.join('; ')}</span>
      <button
        onClick={() => {
          retryLoad()
        }}
        className="bg-rose-600 text-white px-3 py-1.5 rounded-lg text-xs font-bold"
      >
        Retry
      </button>
    </div>
  ) : (
    ''
  )
  const Page = renderers[view]
  mount(
    main,
    <>
      {errorBanner}
      <Page />
    </>,
  )

  if (view === 'attendance') loadAttendance()
  if (view === 'students' && !state.studentPage.loaded && !state.studentPage.loading) fetchStudentPage()
  if (view === 'payments') {
    if (!state.paymentPage.loaded && !state.paymentPage.loading) fetchPaymentPage()
    if (ui.paymentTab === 'monthly') loadMonthlyLedgers()
  }
  syncBottomNav(view)
  main.scrollTop = 0
}
async function retryLoad() {
  renderLoading()
  state.studentPage.loaded = false
  state.paymentPage.loaded = false
  await loadKeys(CORE_KEYS)
  renderCurrentView()
  startDeferredLoad()
}
