import type { Session } from './contracts'
import { AUTH_KEY, num, badge, money } from './format'
import { state } from './store'
import { showLoginPage } from './login'
export {
  setAuthState,
  apiJson,
  saveSession,
  clearSession,
  currentUser,
  roleLabel,
  isManager,
  api,
  getToken,
  formatFeeMonth,
  branchNameById,
  isAllBranches,
  branchOptions,
  missingChips,
  branchBadge,
  tokenExpired,
  getSession,
}

function getSession(): Session | null {
  try {
    return JSON.parse(localStorage.getItem(AUTH_KEY) || 'null')
  } catch {
    return null
  }
}
function saveSession(data: Session) {
  localStorage.setItem(AUTH_KEY, JSON.stringify(data))
}
function clearSession() {
  localStorage.removeItem(AUTH_KEY)
}
function getToken() {
  return getSession()?.token || null
}
// Auth boot gate: body starts auth-pending (shell hidden in CSS) and only
// becomes auth-authenticated after the session is validated, so a refresh
// can never flash the dashboard/sidebar over the login form.
function setAuthState(stateName: 'authenticated' | 'pending' | 'login') {
  document.body.classList.remove('auth-pending', 'auth-login', 'auth-authenticated')
  document.body.classList.add('auth-' + stateName)
}
function tokenExpired(token: string) {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return !payload.exp || payload.exp * 1000 <= Date.now()
  } catch {
    return true
  }
}
function currentUser(): Partial<Session> {
  return getSession() || {}
}
function isManager() {
  return currentUser().role === 'Manager'
}
function isAllBranches() {
  const u = currentUser()
  return u.isManager === true || (u.isManager === undefined && u.role === 'Manager')
}
function roleLabel(role) {
  return role === 'Manager' ? 'Manager' : role || '—'
}
function branchNameById(id) {
  return (state.branches || []).find((b) => b.id === num(id))?.name || ''
}
function branchOptions(sharedLabel) {
  const opts: any[] = []
  if (sharedLabel !== null) opts.push({ value: '', label: sharedLabel || 'Shared / all branches' })
  ;(state.branches || [])
    .filter((b) => b.isActive !== false)
    .forEach((b) => opts.push({ value: b.id, label: b.name }))
  return opts
}
function branchBadge(branchName) {
  return branchName ? badge(branchName, 'blue') : ''
}
function formatFeeMonth(value) {
  if (!value) return '—'
  const m = String(value).match(/^(\d{4})-(\d{2})/)
  if (!m) return String(value)
  const d = new Date(num(m[1]), num(m[2]) - 1, 1)
  return d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
}
function missingChips(missingMonths) {
  const list = missingMonths || []
  if (!list.length)
    return (
      <span className="text-xs" style={{ color: 'var(--text-3)' }}>
        None
      </span>
    )
  return (
    <span className="flex flex-wrap gap-1">
      {list.map((m) =>
        badge(`${m.label || m.monthLabel || formatFeeMonth(m.month)} ${money(m.balance)}`, 'danger'),
      )}
    </span>
  )
}

async function api(
  url: string,
  options: { headers?: Record<string, string>; method?: string; body?: string } = {},
) {
  const headers = { ...(options.headers || {}) }
  const token = getToken()
  if (token) headers.Authorization = 'Bearer ' + token
  if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json'
  let res
  try {
    res = await fetch(url, { ...options, headers })
  } catch {
    throw new Error('Cannot reach the server. Check your connection and try again.')
  }
  if (res.status === 401 && !url.includes('/api/auth/login')) {
    clearSession()
    showLoginPage('Your session has expired. Please sign in again.')
    throw new Error('Session expired.')
  }
  const text = await res.text()
  let data = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = null
    }
  }
  if (!res.ok) {
    let message = data?.message || `Request failed (${res.status}).`
    if (data?.errors) {
      const details = Object.values(data.errors).flat().join(' ')
      if (details) message = details
    }
    const err = new Error(message)
    Object.assign(err, { status: res.status })
    throw err
  }
  return data
}
function apiJson(url: string, method: string, body?: unknown) {
  return api(url, { method, body: body === undefined ? undefined : JSON.stringify(body) })
}
