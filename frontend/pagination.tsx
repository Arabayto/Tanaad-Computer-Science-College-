import { state, ui } from './store'
import { parseCourseComponentFilter } from './options'
import { api, getToken } from './session'
import { num, plural } from './format'
import { showToast } from './notifications'
import { currentView, renderCurrentView } from './navigation'
export {
  fetchStudentPage,
  fetchPaymentPage,
  refreshStudents,
  onStudentSearch,
  serverPager,
  goStudentPage,
  ensureStudentCached,
  onPaymentSearch,
  refreshPayments,
  goPaymentPage,
}

// Students and the Payments ledger fetch one page at a time:
// { data, total, page, totalPages, limit } (+ summary for payments).
// Filter/search changes reset to page 1; search is debounced 300ms;
// sequence guards drop stale responses.
let studentPageSeq = 0
let paymentPageSeq = 0
let studentSearchTimer = null
let paymentSearchTimer = null

function studentPageQuery() {
  const params = new URLSearchParams()
  params.set('page', String(state.studentPage.page))
  params.set('limit', String(state.studentPage.limit))
  if (ui.studentSearch.trim()) params.set('search', ui.studentSearch.trim())
  if (ui.studentStatus) params.set('status', ui.studentStatus)
  const f = parseCourseComponentFilter(ui.studentCourse)
  if (f.courseId) params.set('courseId', String(f.courseId))
  if (f.moduleId) params.set('moduleId', String(f.moduleId))
  if (ui.studentIntake) params.set('intakeId', ui.studentIntake)
  if (ui.studentBranch) params.set('branchId', ui.studentBranch)
  if (ui.studentPayment) params.set('paymentStatus', ui.studentPayment)
  if (ui.studentMonth) params.set('month', ui.studentMonth)
  if (ui.studentMonthStatus) params.set('monthStatus', ui.studentMonthStatus)
  return '/api/students?' + params.toString()
}
function paymentPageQuery() {
  const params = new URLSearchParams()
  params.set('page', String(state.paymentPage.page))
  params.set('limit', String(state.paymentPage.limit))
  if (ui.paymentSearch.trim()) params.set('search', ui.paymentSearch.trim())
  if (ui.paymentMethod) params.set('method', ui.paymentMethod)
  const f = parseCourseComponentFilter(ui.paymentCourse)
  if (f.courseId) params.set('courseId', String(f.courseId))
  if (f.moduleId) params.set('moduleId', String(f.moduleId))
  if (ui.paymentMonth) params.set('month', ui.paymentMonth)
  if (ui.paymentIntake) params.set('intakeId', ui.paymentIntake)
  if (ui.paymentFrom) params.set('from', ui.paymentFrom)
  if (ui.paymentTo) params.set('to', ui.paymentTo)
  return '/api/payments?' + params.toString()
}
async function fetchStudentPage(options: Record<string, any> = {}) {
  const seq = ++studentPageSeq
  state.studentPage.loading = true
  try {
    const result = await api(studentPageQuery())
    if (seq !== studentPageSeq) return
    const data = Array.isArray(result?.data) ? result.data : []
    state.studentPage.data = data
    state.studentPage.total = num(result?.total)
    state.studentPage.page = num(result?.page) || state.studentPage.page
    state.studentPage.totalPages = num(result?.totalPages)
    state.studentPage.limit = num(result?.limit) || state.studentPage.limit
    state.studentPage.error = ''
    state.students = [...data]
    // Page emptied by a delete/filter: step back one page.
    if (!data.length && state.studentPage.total > 0 && state.studentPage.page > 1) {
      state.studentPage.page -= 1
      state.studentPage.loading = false
      await fetchStudentPage(options)
      return
    }
    state.studentPage.loaded = true
  } catch (err) {
    if (seq !== studentPageSeq) return
    if (err.message !== 'Session expired.') {
      state.studentPage.error = err.message || 'Students could not be loaded.'
      state.studentPage.loaded = true // stop refetch loops; Retry/filter retries
      showToast(state.studentPage.error, 'error')
    }
  } finally {
    if (seq === studentPageSeq) state.studentPage.loading = false
  }
  if (options.render !== false && currentView() === 'students' && getToken()) {
    if (options.preserveFocus) renderPreservingSearchFocus('Search name, ID or phone…')
    else renderCurrentView()
  }
}
async function fetchPaymentPage(options: Record<string, any> = {}) {
  const seq = ++paymentPageSeq
  state.paymentPage.loading = true
  try {
    const result = await api(paymentPageQuery())
    if (seq !== paymentPageSeq) return
    const data = Array.isArray(result?.data) ? result.data : []
    state.paymentPage.data = data
    state.paymentPage.total = num(result?.total)
    state.paymentPage.page = num(result?.page) || state.paymentPage.page
    state.paymentPage.totalPages = num(result?.totalPages)
    state.paymentPage.limit = num(result?.limit) || state.paymentPage.limit
    state.paymentPage.summary = result?.summary || null
    state.paymentPage.error = ''
    state.payments = [...data]
    if (!data.length && state.paymentPage.total > 0 && state.paymentPage.page > 1) {
      state.paymentPage.page -= 1
      state.paymentPage.loading = false
      await fetchPaymentPage(options)
      return
    }
    state.paymentPage.loaded = true
  } catch (err) {
    if (seq !== paymentPageSeq) return
    if (err.message !== 'Session expired.') {
      state.paymentPage.error = err.message || 'Payments could not be loaded.'
      state.paymentPage.loaded = true
      showToast(state.paymentPage.error, 'error')
    }
  } finally {
    if (seq === paymentPageSeq) state.paymentPage.loading = false
  }
  if (options.render !== false && currentView() === 'payments' && getToken()) {
    if (options.preserveFocus) renderPreservingSearchFocus('Search receipt or student…')
    else renderCurrentView()
  }
}
function renderPreservingSearchFocus(placeholder) {
  const active = document.activeElement
  const pos =
    active && (active as HTMLInputElement).placeholder === placeholder
      ? (active as HTMLInputElement).selectionStart
      : null
  renderCurrentView()
  if (pos === null) return
  const next = [...document.querySelectorAll('#main-view input')].find(
    (i) => (i as HTMLInputElement).placeholder === placeholder,
  )
  if (next) {
    ;(next as HTMLElement).focus({ preventScroll: true })
    try {
      ;(next as HTMLInputElement).setSelectionRange(pos, pos)
    } catch {
      /* non-text input */
    }
  }
}
// Filter changes: back to page 1, refetch (renderCurrentView triggers
// the fetch and shows the loading state over the previous rows).
function refreshStudents() {
  state.studentPage.page = 1
  state.studentPage.loaded = false
  renderCurrentView()
}
function refreshPayments() {
  state.paymentPage.page = 1
  state.paymentPage.loaded = false
  renderCurrentView()
}
function onStudentSearch(input) {
  ui.studentSearch = input.value
  clearTimeout(studentSearchTimer)
  studentSearchTimer = setTimeout(() => {
    state.studentPage.page = 1
    state.studentPage.loaded = false
    fetchStudentPage({ preserveFocus: true })
  }, 300)
}
function onPaymentSearch(input) {
  ui.paymentSearch = input.value
  clearTimeout(paymentSearchTimer)
  paymentSearchTimer = setTimeout(() => {
    state.paymentPage.page = 1
    state.paymentPage.loaded = false
    fetchPaymentPage({ preserveFocus: true })
  }, 300)
}
function goStudentPage(delta) {
  const next = state.studentPage.page + delta
  if (next < 1 || next > Math.max(1, state.studentPage.totalPages)) return
  state.studentPage.page = next
  state.studentPage.loaded = false
  renderCurrentView()
}
function goPaymentPage(delta) {
  const next = state.paymentPage.page + delta
  if (next < 1 || next > Math.max(1, state.paymentPage.totalPages)) return
  state.paymentPage.page = next
  state.paymentPage.loaded = false
  renderCurrentView()
}
function serverPager(pageState, noun, goFn) {
  if (pageState.totalPages <= 1) return null
  const total = num(pageState.total)
  const start = total === 0 ? 0 : (pageState.page - 1) * pageState.limit + 1
  const end = Math.min(total, pageState.page * pageState.limit)
  const busy = pageState.loading || !pageState.loaded
  return (
    <div
      className="ds-pagination flex flex-wrap items-center justify-between gap-3 px-4 py-2 text-sm"
      style={{ color: 'var(--text-2)' }}
    >
      <span>
        {total === 0 ? `0 ${noun}s` : `${start}–${end} of ${plural(total, noun)}`}
        {busy ? ' · Loading…' : ''}
      </span>
      <span className="flex items-center gap-2">
        <span>
          Page {Math.min(pageState.page, Math.max(1, pageState.totalPages))} of{' '}
          {Math.max(1, pageState.totalPages)}
        </span>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          style={{ minHeight: '44px' }}
          onClick={() => {
            goFn(-1)
          }}
          {...(busy || pageState.page <= 1 ? { disabled: true } : {})}
        >
          Previous
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          style={{ minHeight: '44px' }}
          onClick={() => {
            goFn(1)
          }}
          {...(busy || pageState.page >= pageState.totalPages ? { disabled: true } : {})}
        >
          Next
        </button>
      </span>
    </div>
  )
}
// Profile-origin actions may target a student who is not on the
// current page: fetch that one student and cache it for the form.
async function ensureStudentCached(studentId) {
  const existing = (state.students || []).find((x) => x.id === num(studentId))
  if (existing) return existing
  const student = await api(`/api/students/${num(studentId)}`)
  if (student && student.id) {
    state.students = [...(state.students || []).filter((x) => x.id !== student.id), student]
    return student
  }
  return null
}
