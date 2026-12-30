import type { CollegeData } from './contracts'
import { setAuthState, currentUser, roleLabel, isManager, api } from './session'
import { initials, skeletonRows } from './format'
import { syncBottomNav } from './filters'
import { renderCurrentView, VIEWS, navigate, renderIntakeScope } from './navigation'
import { mount } from './runtime'
import { fetchStudentPage, fetchPaymentPage } from './pagination'
import { showToast } from './notifications'
export {
  state,
  initApp,
  resetState,
  ui,
  VIEW_NEEDS,
  loadedKeys,
  startDeferredLoad,
  renderLoading,
  loadKeys,
  CORE_KEYS,
  reload,
}

const state: CollegeData = {
  dashboard: null,
  students: [],
  courses: [],
  categories: [],
  intakes: [],
  branches: [],
  rooms: [],
  instructors: [],
  sections: [],
  slots: [],
  timetable: null,
  payments: [],
  exams: [],
  examResults: [],
  certificates: [],
  enrollments: [],
  users: [],
  gradeScales: [],
  feeStructures: [],
  reports: null,
  loadErrors: [],
  monthlyLedgers: [],
  monthlyCashMonth: null,
  attendanceSections: [],
  attendanceGrid: null,
  // Server-paged lists (Students / Payments ledger): one page at a
  // time from the API. state.students/state.payments mirror the
  // current page rows (copies) so row actions keep working.
  studentPage: {
    data: [],
    total: 0,
    page: 1,
    totalPages: 0,
    limit: 25,
    loaded: false,
    loading: false,
    error: '',
  },
  paymentPage: {
    data: [],
    total: 0,
    page: 1,
    totalPages: 0,
    limit: 25,
    loaded: false,
    loading: false,
    error: '',
    summary: null,
  },
}
const ui = {
  studentSearch: '',
  studentStatus: '',
  paymentSearch: '',
  paymentMethod: '',
  examSearch: '',
  examTab: 'diploma',
  examBatch: '',
  examTime: '',
  examExpanded: {},
  certificateSearch: '',
  intakeYear: '',
  timetableDay: '',
  courseSearch: '',
  reportTab: 'revenue-course',
  monthlySearch: '',
  monthlyCourse: '',
  monthlyIntake: '',
  monthlyMonth: '',
  monthlyMissingOnly: false,
  paymentCourse: '',
  paymentIntake: '',
  paymentMonth: '',
  attendanceDate: '',
  attendanceSectionId: '',
  attendanceMode: 'week',
  enrollmentChecked: {},
  bulkTargetIntake: '',
  bulkTargetSection: '',
  visibleEnrollmentIds: [],
  bulkAssignTimeSlotId: '',
  profileAssignTime: {},
  visibleNoTimeEnrollmentIds: [],
  classSearch: '',
  intakeScope: '',
  studentCourse: '',
  studentIntake: '',
  studentPayment: '',
  studentBranch: '',
  studentMonth: '',
  studentMonthStatus: '',
  paymentTab: 'ledger',
  paymentFrom: '',
  paymentTo: '',
  attendanceView: 'roster',
}
function resetState() {
  for (const key of Object.keys(state)) {
    state[key] = Array.isArray(state[key]) ? [] : null
  }
  state.loadErrors = []
  state.studentPage = {
    data: [],
    total: 0,
    page: 1,
    totalPages: 0,
    limit: 25,
    loaded: false,
    loading: false,
    error: '',
  }
  state.paymentPage = {
    data: [],
    total: 0,
    page: 1,
    totalPages: 0,
    limit: 25,
    loaded: false,
    loading: false,
    error: '',
    summary: null,
  }
  state.monthlyLedgers = []
  state.monthlyCashMonth = null
}

let appInitialized = false
async function initApp() {
  // Only reached with a validated session (boot /me check or fresh login).
  setAuthState('authenticated')
  const user = currentUser()
  document.getElementById('sidebar-user-name').textContent = user.fullName || user.username || 'User'
  document.getElementById('sidebar-user-role').textContent =
    roleLabel(user.role) + (user.branchName ? ' · ' + user.branchName : '')
  document.getElementById('nav-users').style.display = isManager() ? '' : 'none'
  document.getElementById('topbar-avatar').textContent = initials(user.fullName || user.username || 'User')
  syncBottomNav()
  if (localStorage.getItem('tanaad_sidebar_collapsed') === '1' && window.innerWidth >= 768) {
    document.getElementById('sidebar').classList.add('sidebar-collapsed')
  }
  if (!appInitialized) {
    // Clean URLs: Back/Forward fire popstate; sidebar links are real
    // /view hrefs intercepted for pushState navigation (no reload).
    window.addEventListener('popstate', renderCurrentView)
    document.addEventListener('click', (event) => {
      const link = (event.target as HTMLElement).closest?.('a.nav-link')
      if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
        return
      const view = link.id.replace('nav-', '')
      if (!VIEWS[view]) return
      event.preventDefault()
      navigate(view)
    })
    appInitialized = true
  }
  renderLoading()
  await loadKeys(CORE_KEYS)
  renderCurrentView()
  startDeferredLoad()
}

function renderLoading() {
  mount(document.getElementById('main-view'), skeletonRows(6))
}

// Data loading is split so first paint does not wait for every endpoint:
// CORE_KEYS render the dashboard and the quick-add forms; the rest load
// in the background and views that need them wait via VIEW_NEEDS.
const ENDPOINTS = {
  dashboard: '/api/dashboard',
  courses: '/api/courses?includeInactive=true',
  categories: '/api/courses/categories',
  intakes: '/api/intakes',
  branches: '/api/branches',
  rooms: '/api/rooms',
  instructors: '/api/instructors',
  sections: '/api/classsections',
  slots: '/api/timetable/slots',
  timetable: '/api/timetable',
  exams: '/api/exams',
  examResults: '/api/exams/student-results',
  certificates: '/api/certificates',
  enrollments: '/api/enrollments',
  users: '/api/users',
  gradeScales: '/api/settings/grade-scales',
  feeStructures: '/api/settings/fee-structures',
}
// Students and Payments are server-paged (fetchStudentPage /
// fetchPaymentPage below), so they are not bulk-loaded here.
const CORE_KEYS = ['dashboard', 'courses', 'categories', 'intakes', 'branches', 'sections', 'enrollments']
const DEFERRED_KEYS = [
  'rooms',
  'instructors',
  'slots',
  'timetable',
  'exams',
  'examResults',
  'certificates',
  'gradeScales',
  'feeStructures',
]
const VIEW_NEEDS = {
  classes: ['rooms', 'instructors', 'slots', 'timetable'],
  timetable: ['timetable', 'rooms', 'instructors', 'slots'],
  exams: ['exams', 'examResults', 'gradeScales'],
  certificates: ['certificates'],
  rooms: ['rooms', 'instructors', 'slots'],
  users: ['users'],
  settings: ['gradeScales', 'feeStructures'],
}
const loadedKeys = new Set()
let deferredPromise = null

async function loadKeys(keys) {
  const wanted = keys.filter(
    (key) => key !== 'students' && key !== 'payments' && (key !== 'users' || isManager()),
  )
  const results = await Promise.allSettled(wanted.map((key) => api(ENDPOINTS[key])))
  results.forEach((result, i) => {
    const key = wanted[i]
    loadedKeys.add(key)
    state.loadErrors = state.loadErrors.filter((e) => !e.startsWith(key + ': '))
    if (result.status === 'fulfilled') {
      state[key] = result.value
    } else if (result.reason?.message !== 'Session expired.') {
      state.loadErrors.push(`${key}: ${result.reason?.message || 'failed to load'}`)
    }
  })
  renderIntakeScope()
}

function startDeferredLoad() {
  if (deferredPromise) return deferredPromise
  const keys = isManager() ? [...DEFERRED_KEYS, 'users'] : DEFERRED_KEYS
  deferredPromise = loadKeys(keys).finally(() => {
    deferredPromise = null
  })
  return deferredPromise
}

async function reload(keys) {
  await Promise.all(
    keys.map(async (key) => {
      try {
        // Paged lists refetch the current page with current filters
        // (totals/summary refresh; an emptied last page steps back).
        if (key === 'students') {
          await fetchStudentPage({ render: false })
          return
        }
        if (key === 'payments') {
          await fetchPaymentPage({ render: false })
          return
        }
        state[key] = await api(ENDPOINTS[key])
        loadedKeys.add(key)
      } catch (err) {
        showToast(err.message, 'error')
      }
    }),
  )
  renderIntakeScope()
}
