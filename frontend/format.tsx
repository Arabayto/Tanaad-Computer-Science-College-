import { retryLoad } from './navigation'
import { btn } from './actions'
export {
  AUTH_KEY,
  num,
  badge,
  money,
  initials,
  skeletonRows,
  plural,
  dateInputValue,
  fmtDate,
  todayInput,
  statusBadge,
  titleCase,
  shortCourseLabel,
  errorState,
  emptyState,
  PAYMENT_METHODS,
  DAYS,
  fmtDateTime,
}

const AUTH_KEY = 'tanaad_auth_v1'
const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
const PAYMENT_METHODS = ['Cash', 'Zaad', 'E-Dahab', 'Bank Transfer', 'Card', 'Other']

function num(value: unknown) {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}
function money(value: unknown) {
  return '$' + num(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
function titleCase(value: unknown) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .replace(/\b(Ict|A\+|Ms)\b/g, (m) => m.toUpperCase())
}
// Compact labels are for staff screens. Keep stored names for forms and documents.
function shortCourseLabel(value: unknown) {
  return String(value ?? '')
    .trim()
    .replace(/\binformation\s+(?:and|&)\s+communications?\s+technology\b/gi, 'ICT')
    .replace(/^diploma\s+(?:in|of)\s+ict$/i, 'Diploma in ICT')
    .replace(/^basic computer application$/i, 'Basic Computer')
}
function plural(count: number, singular: string, pluralForm?: string) {
  return `${count} ${num(count) === 1 ? singular : pluralForm || singular + 's'}`
}
function initials(name) {
  return (
    String(name || '?')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || '?'
  )
}
function fmtDate(value) {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}
function fmtDateTime(value) {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
}
function dateInputValue(value) {
  if (!value) return ''
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10)
}
function todayInput() {
  return new Date().toISOString().slice(0, 10)
}
function badge(text, tone) {
  if (
    text === null ||
    text === undefined ||
    text === '' ||
    (num(text) === 0 && /^0+$/.test(String(text).trim()))
  )
    return ''
  const tones = {
    green: 'success',
    success: 'success',
    red: 'danger',
    danger: 'danger',
    amber: 'warning',
    warning: 'warning',
    blue: 'info',
    info: 'info',
    slate: 'neutral',
    neutral: 'neutral',
  }
  return <span className={`badge badge-${tones[tone] || 'neutral'}`}>{text}</span>
}
function statusBadge(status) {
  const s = String(status || '')
  if (['Active', 'Available', 'Paid', 'Open', 'Present'].includes(s)) return badge(s, 'green')
  if (['Partial', 'Suspended', 'Maintenance', 'Late'].includes(s)) return badge(s, 'amber')
  if (
    [
      'Dropped',
      'Inactive',
      'Unpaid',
      'Unavailable',
      'Voided',
      'Revoked',
      'Failed',
      'Missing',
      'Absent',
      'Overdue',
    ].includes(s)
  )
    return badge(s, 'red')
  if (['Completed', 'Passed', 'Excused'].includes(s)) return badge(s, 'blue')
  return badge(s || '—', 'slate')
}
function emptyState(icon, title, hint, actionContent: React.ReactNode = '') {
  return (
    <div className="card text-center" style={{ padding: '32px 16px' }}>
      <div className="avatar" style={{ width: '48px', height: '48px', fontSize: '20px' }}>
        <i aria-hidden="true" className={`fa-solid ${icon}`}></i>
      </div>
      <p className="mt-3 font-semibold" style={{ color: 'var(--text)' }}>
        {title}
      </p>
      <p className="text-sm mt-1" style={{ color: 'var(--text-2)' }}>
        {hint}
      </p>
      {actionContent}
    </div>
  )
}
function skeletonRows(count = 5) {
  return (
    <div className="card" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, () => (
        <div className="skeleton" style={{ height: '20px', margin: '12px 0' }}></div>
      ))}
    </div>
  )
}
function errorState(
  message,
  retryOnclick: any = () => {
    retryLoad()
  },
) {
  return (
    <div className="card" role="alert">
      <p className="font-semibold" style={{ color: 'var(--danger)' }}>
        Could not load this list
      </p>
      <p className="text-sm mt-1" style={{ color: 'var(--text-2)' }}>
        {message}
      </p>
      <div className="mt-3">{btn('Retry', retryOnclick, 'secondary')}</div>
    </div>
  )
}
