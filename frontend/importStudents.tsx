import { dateInput } from './dates'
import { currentUser, apiJson } from './session'
import { PAYMENT_METHODS, num, titleCase, money, badge, plural, todayInput, shortCourseLabel } from './format'
import { state, reload, ui } from './store'
import { sortedSlots, slotLabel, fmtTime } from './options'
import { openModal, modalShell, closeModal, captureModal } from './dialogs'
import { field, fileInput } from './fields'
import { btn, primaryBtn } from './actions'
import { formButtons } from './forms'
import { mount } from './runtime'
import { tableWrap } from './tables'
import { fkValidateForm } from './validation'
import { showToast } from './notifications'
import { renderCurrentView, navigate } from './navigation'
export { bulkImporting, canBulkUpload, openBulkUpload }

let bulkImport = null
let bulkImporting = false
function canBulkUpload() {
  const role = currentUser().role
  return role === 'Manager' || role === 'Cashier'
}
// bulk-csv-start: pure CSV rules, mirrored by the server endpoint.
function normalizeBulkPhone(phone) {
  let digits = String(phone || '').replace(/\D/g, '')
  if (digits.startsWith('252') && digits.length > 9) digits = digits.slice(3)
  return digits.replace(/^0+/, '')
}
function canonicalBulkGender(value) {
  const v = String(value || '')
    .trim()
    .toLowerCase()
  if (v === 'male' || v === 'm') return 'Male'
  if (v === 'female' || v === 'f') return 'Female'
  return ''
}
function canonicalBulkMethod(value) {
  const v = String(value || '').trim()
  if (!v) return 'Cash'
  const hit = PAYMENT_METHODS.find((m) => m.toLowerCase() === v.toLowerCase())
  if (hit) return hit
  const lower = v.toLowerCase()
  if (lower === 'e dahab' || lower === 'edahab') return 'E-Dahab'
  if (lower === 'bank' || lower === 'transfer') return 'Bank Transfer'
  return ''
}
function parseBulkAmount(value) {
  const cleaned = String(value ?? '')
    .trim()
    .replace(/[$,]/g, '')
    .trim()
  if (!cleaned) return { value: null, error: '' }
  const amount = Number(cleaned)
  if (!Number.isFinite(amount)) return { value: null, error: `"${value}" is not an amount.` }
  if (amount < 0) return { value: null, error: 'Amounts cannot be negative.' }
  if (amount !== Number(amount.toFixed(2)))
    return { value: null, error: 'Amounts must have at most two decimal places.' }
  return { value: amount, error: '' }
}
// RFC-style CSV: quoted fields, "" escapes, CRLF, BOM. Returns rows of
// cells; blank rows are kept here so spreadsheet row numbers stay true.
function parseCsvRows(text) {
  const source = String(text || '').replace(/^\uFEFF/, '')
  const rows: any[] = []
  let row = [],
    cell = '',
    quoted = false
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          cell += '"'
          i++
        } else quoted = false
      } else cell += ch
    } else if (ch === '"' && cell === '') {
      quoted = true
    } else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i++
      row.push(cell)
      cell = ''
      rows.push(row)
      row = []
    } else cell += ch
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}
const BULK_HEADER_ALIASES = {
  id: 'sheetId',
  balance: 'sheetBalance',
  date: 'paymentDate',
  fullname: 'fullName',
  name: 'fullName',
  studentname: 'fullName',
  phone: 'phone',
  phonenumber: 'phone',
  mobile: 'phone',
  mobilenumber: 'phone',
  contact: 'phone',
  telephone: 'phone',
  gender: 'gender',
  sex: 'gender',
  course: 'course',
  coursename: 'course',
  program: 'course',
  classtime: 'classTime',
  time: 'classTime',
  classtimeslot: 'classTime',
  firstpayment: 'firstPayment',
  payment: 'firstPayment',
  amount: 'firstPayment',
  paid: 'firstPayment',
  amountpaid: 'firstPayment',
  paymentmethod: 'paymentMethod',
  method: 'paymentMethod',
  discount: 'discount',
}
const bulkNorm = (v) =>
  String(v || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
const normalizeBulkName = (value) => String(value || '').trim().replace(/\s+/g, ' ').toUpperCase()

function bulkModuleKey(name) {
  const value = String(name || '').trim().toLowerCase()
  if (['a+', 'a+ month 1', 'hardware (a+)'].includes(value)) return 'a'
  if (['a+2', 'a+ 2', 'a+ month 2', 'hardware (a+) month 2'].includes(value)) return 'a2'
  if (value === 'web desing') return 'webdesign'
  if (/^(c#|programming|c# programming|programming c#)$/.test(value)) return 'programmingc'
  return bulkNorm(value)
}

function resolveBulkCourse(raw) {
  const parts = String(raw || '')
    .split(/\s[-–—/]\s/)
    .map((x) => x.trim())
    .filter(Boolean)
  const coursePart = parts[0] || '',
    modulePart = parts.slice(1).join(' - ')
  const aliases = {
    diplomaict: 'diploma',
    diplomainict: 'diploma',
    ict: 'diploma',
    basic: 'basic',
    basiccomputer: 'basic',
    basiccomputerapplication: 'basic',
  }
  const normalizedCourse = bulkNorm(shortCourseLabel(coursePart))
  const key = aliases[normalizedCourse] || normalizedCourse
  const activeCourses = (state.courses || []).filter((c) => c.isActive !== false)
  const course = activeCourses.find(
    (c) =>
      bulkNorm(c.name) === bulkNorm(coursePart) ||
      bulkNorm(c.code) === bulkNorm(coursePart) ||
      (key === 'diploma' && /diploma/i.test(c.name)) ||
      (key === 'basic' && /^basic/i.test(c.name)),
  )
  if (!course && !modulePart) {
    const matches = activeCourses
      .filter((c) => /diploma/i.test(c.name))
      .flatMap((c) =>
        (c.modules || [])
          .filter((m) => m.isActive !== false && bulkModuleKey(m.name) === bulkModuleKey(coursePart))
          .map((module) => ({ course: c, module })),
      )
    if (matches.length === 1) return matches[0]
    if (matches.length > 1) return { error: `"${raw}" matches multiple courses. Include the course name.` }
  }
  if (!course) return { error: `Course "${raw}" not found. Use the exact course name.` }
  const modules = (course.modules || []).filter((m) => m.isActive !== false)
  let module = null
  if (modules.length) {
    if (modulePart) {
      const keyForModule = /diploma/i.test(course.name) ? bulkModuleKey : bulkNorm
      const moduleKey = keyForModule(modulePart)
      module =
        modules.find((m) => keyForModule(m.name) === moduleKey) ||
        (moduleKey.length >= 3 ? modules.find((m) => keyForModule(m.name).includes(moduleKey)) : null)
    }
    if (!module)
      return {
        course,
        error: `Course "${course.name}" needs its component, e.g. "${course.name} - ${modules[0].name}".`,
      }
  }
  return { course, module }
}
function resolveBulkTime(raw) {
  const norm = (v) =>
    String(v || '')
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/^0/, '')
  return (
    sortedSlots().find((t) =>
      [slotLabel(t), t.name, fmtTime(t.startTime), t.startTime].some((v) => norm(v) === norm(raw)),
    ) || null
  )
}
function bulkDefaultIntake() {
  const list = [...(state.intakes || [])]
  return (
    list
      .filter((i) => i.registrationOpen)
      .sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)))[0] ||
    list.sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)))[0] ||
    null
  )
}
function bulkDefaultBranch() {
  const u = currentUser()
  if (u.branchId) return (state.branches || []).find((b) => b.id === num(u.branchId)) || { id: u.branchId }
  return (state.branches || []).find((b) => /campus one/i.test(b.name)) || (state.branches || [])[0] || null
}
function parseBulkCsv(text) {
  const rows = parseCsvRows(text)
  const headerAt = rows.findIndex((r) => r.some((c) => String(c).trim() !== ''))
  if (headerAt < 0) return { error: 'The file is empty.', rows: [] }
  const columns: Record<string, any> = {}
  rows[headerAt].forEach((header, index) => {
    const key = String(header || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
    const fieldName = BULK_HEADER_ALIASES[key]
    if (fieldName && columns[fieldName] === undefined) columns[fieldName] = index
  })
  if (
    columns.fullName === undefined ||
    columns.phone === undefined ||
    columns.course === undefined ||
    columns.classTime === undefined
  ) {
    return {
      error:
        'The file needs Name, Phone, Course and Time columns. Download the template to see the format.',
      rows: [],
    }
  }
  const cell = (row, fieldName) =>
    columns[fieldName] === undefined ? '' : String(row[columns[fieldName]] ?? '').trim()
  const parsed: any[] = []
  rows.forEach((row, index) => {
    if (index <= headerAt) return
    if (!row.some((c) => String(c).trim() !== '')) return // blank row
    const entry = {
      rowIndex: index + 1,
      sheetId: cell(row, 'sheetId'),
      sheetBalance: cell(row, 'sheetBalance'),
      paymentDate: cell(row, 'paymentDate'),
      fullName: cell(row, 'fullName'),
      phone: cell(row, 'phone'),
      gender: canonicalBulkGender(cell(row, 'gender')),
      genderRaw: cell(row, 'gender'),
      courseRaw: cell(row, 'course'),
      classTimeRaw: cell(row, 'classTime'),
      courseId: null,
      moduleId: null,
      timeSlotId: null,
      courseLabel: '',
      firstPayment: null,
      firstPaymentRaw: cell(row, 'firstPayment'),
      paymentMethod: 'Cash',
      discount: null,
      status: 'valid',
      reason: '',
    }
    const fail = (reason) => {
      entry.status = 'error'
      entry.reason = reason
    }
    const date = entry.paymentDate
    const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date + 'T00:00:00Z') : null
    const payment = parseBulkAmount(cell(row, 'firstPayment'))
    const discount = parseBulkAmount(cell(row, 'discount'))
    entry.firstPayment = payment.value
    entry.discount = discount.value
    entry.paymentMethod = canonicalBulkMethod(cell(row, 'paymentMethod'))
    if (!entry.fullName) fail('Full name is missing.')
    else if (entry.fullName.length > 120) fail('Full name must be 120 characters or fewer.')
    else if (!entry.phone) fail('Phone is missing.')
    else if (entry.phone.length > 30) fail('Phone must be 30 characters or fewer.')
    else if (normalizeBulkPhone(entry.phone).length < 6) fail('Phone number looks too short.')
    else if (entry.genderRaw && !entry.gender) fail('Gender must be Male or Female when provided.')
    else if (
      date &&
      (!parsedDate ||
        !Number.isFinite(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== date ||
        date.startsWith('0000-'))
    )
      fail('Voucher date must be a valid date in YYYY-MM-DD format.')
    else if (payment.error) fail(`First payment: ${payment.error}`)
    else if (discount.error) fail(`Discount: ${discount.error}`)
    else if (!entry.paymentMethod)
      fail(
        `Payment method "${cell(row, 'paymentMethod')}" is not known. Use Cash, Zaad, E-Dahab, Bank Transfer, Card or Other.`,
      )
    else {
      const resolved = resolveBulkCourse(entry.courseRaw)
      const slot = resolveBulkTime(entry.classTimeRaw)
      if (!entry.courseRaw) fail('Course is missing.')
      else if (resolved.error) fail(resolved.error)
      else if (!entry.classTimeRaw) fail('Time is missing.')
      else if (!slot) fail(`No active slot matches ${entry.classTimeRaw}. Add the slot in Timetable or correct the time.`)
      else {
        entry.courseId = resolved.course.id
        entry.moduleId = resolved.module?.id || null
        entry.courseLabel = resolved.course.name + (resolved.module ? ' - ' + resolved.module.name : '')
        entry.timeSlotId = slot.id
      }
    }
    parsed.push(entry)
  })
  const rowsByName = new Map<string, typeof parsed>()
  for (const row of parsed.filter((r) => r.status === 'valid')) {
    const name = normalizeBulkName(row.fullName)
    if (!rowsByName.has(name)) rowsByName.set(name, [])
    rowsByName.get(name).push(row)
  }
  for (const matching of rowsByName.values()) {
    if (new Set(matching.map((row) => normalizeBulkPhone(row.phone))).size > 1) {
      for (const row of matching) {
        row.status = 'error'
        row.reason = 'This name appears with different phone numbers. Review these rows.'
      }
      continue
    }
    const firstByCourse = new Map()
    for (const row of matching) {
      if (firstByCourse.has(row.courseId)) {
        row.status = 'duplicate'
        row.reason = `Name already appears for this course on row ${firstByCourse.get(row.courseId)}.`
      } else firstByCourse.set(row.courseId, row.rowIndex)
    }
  }
  if (!parsed.length) return { error: 'No student rows found under the header.', rows: [] }
  return { error: '', rows: parsed }
}
function bulkCsvEscape(value) {
  const text = String(value ?? '')
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}
function bulkRowsToCsv(rows) {
  const lines = ['Row,ID,Name,Phone,Time,Course,Amount,Balance,Date,Gender,PaymentMethod,Discount,Problem']
  rows.forEach((r) =>
    lines.push(
      [
        r.rowIndex,
        r.sheetId,
        r.fullName,
        r.phone,
        r.classTimeRaw || '',
        r.courseRaw || r.courseLabel || '',
        r.firstPaymentRaw ?? r.firstPayment ?? '',
        r.sheetBalance,
        r.paymentDate,
        r.gender || r.genderRaw || '',
        r.paymentMethod || '',
        r.discount ?? '',
        r.reason || '',
      ]
        .map(bulkCsvEscape)
        .join(','),
    ),
  )
  return lines.join('\r\n')
}
// bulk-csv-end
function downloadBulkCsv(filename, csvText) {
  const blob = new Blob(['\uFEFF' + csvText], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function downloadBulkTemplate() {
  downloadBulkCsv(
    'tanaad-students-template.csv',
    'ID,Name,Phone,Time,Course,Amount,Balance,Date\r\n' +
      '26-101,Amina Ali,0634222001,08:00 AM,A+,$15,$0,2027-01-02\r\n' +
      '26-102,Bilal Omar,0634222002,10:00 AM,A+2,$15,$0,2027-01-02\r\n',
  )
}
function openBulkUpload() {
  bulkImport = null
  const intake = bulkDefaultIntake(),
    branch = bulkDefaultBranch()
  openModal(
    modalShell(
      'Bulk upload students',
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          runBulkImport(form)
        }}
        id="bulk-upload-form"
        className="fk-form-grid"
      >
        <div className="fk-span-2 fk-info-row">
          <i className="fa-solid fa-circle-info" aria-hidden="true"></i>
          <span>
            <strong>ID, Name, Phone, Time, Course, Amount, Balance, Date</strong>. Students go to{' '}
            {branch?.name || 'your branch'} · {intake?.name || 'current batch'}.
          </span>
        </div>
        {field(
          'Start date *',
          dateInput(
            'startDate',
            intake?.startDate || todayInput(),
            { required: true },
            { ariaLabel: 'Start date' },
          ),
          'First day of study for this file.',
        )}
        <div className="fk-span-2">
          {field(
            'Student file (CSV) *',
            fileInput(
              'csvFile',
              {
                accept: '.csv,text/csv',
                required: true,
                onChange: (event) => {
                  onBulkFileChosen(event.currentTarget)
                },
              },
              { ariaLabel: 'CSV file' },
            ),
            'Date is the voucher date (YYYY-MM-DD). ID and Balance are shown for reference. Tanaad calculates fees from its own ledger.',
          )}
        </div>
        <div className="fk-span-2 flex flex-wrap gap-2">
          {btn(
            'Download template',
            () => {
              downloadBulkTemplate()
            },
            'secondary',
            'fa-download',
          )}
        </div>
        <div className="fk-span-2" id="bulk-preview"></div>
        <div className="fk-span-2" id="bulk-progress" style={{ display: 'none' }}></div>
        {formButtons('Import students')}
      </form>,
    ),
    'lg',
  )
  const form = document.getElementById('bulk-upload-form')
  refreshBulkPreview()
}
async function onBulkFileChosen(input) {
  const file = input.files?.[0]
  if (!file) return
  try {
    const text = await file.text()
    bulkImport = { fileName: file.name, text, rows: [], error: '' }
  } catch {
    bulkImport = { fileName: file.name, text: '', rows: [], error: 'Could not read that file.' }
  }
  refreshBulkPreview()
}
function refreshBulkPreview() {
  const box = document.getElementById('bulk-preview')
  const form = document.getElementById('bulk-upload-form')
  if (!box || !form) return
  const submit = form.querySelector('[type="submit"]')
  const setSubmit = (enabled, label) => {
    if (submit) {
      ;(submit as HTMLButtonElement).disabled = !enabled
      submit.textContent = label
    }
  }
  if (!bulkImport) {
    mount(
      box,
      <div className="fk-info-row">
        <i className="fa-solid fa-circle-info" aria-hidden="true"></i>
        <span>Pick the CSV file. You will see a preview before anything is imported.</span>
      </div>,
    )
    setSubmit(false, 'Import students')
    return
  }
  const parsed = parseBulkCsv(bulkImport.text)
  bulkImport.rows = parsed.rows
  bulkImport.error = parsed.error
  if (parsed.error) {
    mount(
      box,
      <div className="fk-info-row">
        <i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
        <span>{parsed.error}</span>
      </div>,
    )
    setSubmit(false, 'Import students')
    return
  }
  const valid = parsed.rows.filter((r) => r.status === 'valid')
  const duplicates = parsed.rows.filter((r) => r.status === 'duplicate')
  const errors = parsed.rows.filter((r) => r.status === 'error')
  const problems = [...errors, ...duplicates]
  const previewRows = parsed.rows.slice(0, 200)
  mount(
    box,
    <>
      <div className="bulk-summary">
        <div className="card">
          <strong>{parsed.rows.length}</strong>
          <span>Rows in file</span>
        </div>
        <div className="card">
          <strong style={{ color: 'var(--success,#15803d)' }}>{valid.length}</strong>
          <span>Ready to import</span>
        </div>
        <div className="card">
          <strong>{duplicates.length}</strong>
          <span>Duplicates skipped</span>
        </div>
        <div className="card">
          <strong style={{ color: 'var(--danger,#b91c1c)' }}>{errors.length}</strong>
          <span>Errors</span>
        </div>
      </div>
      {problems.length ? (
        <div className="flex flex-wrap gap-2" style={{ marginBottom: '12px' }}>
          {btn(
            'Download problem rows',
            () => {
              downloadBulkProblems()
            },
            'secondary',
            'fa-download',
          )}
        </div>
      ) : (
        ''
      )}
      {tableWrap(
        ['Row', 'Student', 'Course', 'Class time', 'First payment', 'Sheet balance', 'Result'],
        previewRows.map((r) => (
          <tr key={r.rowIndex}>
            <td className="num">{r.rowIndex}</td>
            <td className="nowrap">
              <span className="font-semibold">{titleCase(r.fullName) || '—'}</span>
              {r.sheetId && <small className="record-detail">{r.sheetId}</small>}
            </td>
            <td>{r.courseLabel || r.courseRaw || '—'}</td>
            <td className="nowrap">{r.classTimeRaw || '—'}</td>
            <td className="num">
              {r.firstPayment == null ? '—' : money(r.firstPayment)}
              {r.paymentDate && <small className="record-detail">{r.paymentDate}</small>}
            </td>
            <td className="num">{r.sheetBalance || '—'}</td>
            <td>
              {r.status === 'valid' ? (
                badge('Ready', 'success')
              ) : r.status === 'duplicate' ? (
                <>
                  {badge('Duplicate', 'amber')}
                  {<span className="text-xs">{r.reason}</span>}
                </>
              ) : (
                <>
                  {badge('Error', 'danger')}
                  {<span className="text-xs">{r.reason}</span>}
                </>
              )}
            </td>
          </tr>
        )),
      )}
      {parsed.rows.length > previewRows.length ? (
        <p className="text-xs mt-2" style={{ color: 'var(--text-3)' }}>
          Showing first {previewRows.length} of {parsed.rows.length} rows. All ready rows will import.
        </p>
      ) : (
        ''
      )}
    </>,
  )
  setSubmit(
    valid.length > 0 && !!bulkDefaultIntake() && !!bulkDefaultBranch(),
    valid.length ? `Import ${plural(valid.length, 'student')}` : 'Import students',
  )
}
function downloadBulkProblems() {
  const problems = (bulkImport?.rows || []).filter((r) => r.status !== 'valid')
  if (problems.length) downloadBulkCsv('tanaad-bulk-problem-rows.csv', bulkRowsToCsv(problems))
}
async function runBulkImport(form) {
  if (bulkImporting || !bulkImport?.rows?.length) return
  if (!fkValidateForm(form)) return
  const intake = bulkDefaultIntake(),
    branch = bulkDefaultBranch()
  const startDate = new FormData(form).get('startDate')
  const valid = bulkImport.rows.filter((r) => r.status === 'valid')
  if (!valid.length) {
    showToast('No ready rows to import.', 'error')
    return
  }
  const clientSkipped = bulkImport.rows.filter((r) => r.status === 'duplicate')
  const clientFailed = bulkImport.rows.filter((r) => r.status === 'error')
  const importId = crypto.randomUUID
    ? crypto.randomUUID()
    : String(Date.now()) + Math.random().toString(16).slice(2)
  const progress = document.getElementById('bulk-progress')
  const submit = form.querySelector('[type="submit"]')
  bulkImporting = true
  form.querySelectorAll('input, select, button').forEach((el) => {
    el.disabled = true
  })
  if (submit)
    mount(
      submit,
      <>
        <span className="fk-spinner"></span> Importing…
      </>,
    )
  const totals = { created: 0, skipped: clientSkipped.length, failed: clientFailed.length }
  const serverResults: any[] = []
  let done = 0
  const showProgress = () => {
    const pct = valid.length ? Math.round((done / valid.length) * 100) : 100
    progress.style.display = ''
    mount(
      progress,
      <>
        <p className="text-sm" style={{ marginBottom: '8px' }}>
          Importing {done} of {plural(valid.length, 'student')}…
        </p>
        <div className="progress">
          <div style={{ width: `${pct}%` }}></div>
        </div>
      </>,
    )
  }
  showProgress()
  try {
    const groups = new Map()
    valid.forEach((r) => {
      const key = [r.courseId, r.moduleId || '', r.timeSlotId].join(':')
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(r)
    })
    for (const groupRows of groups.values()) {
      for (let at = 0; at < groupRows.length; at += 500) {
        const chunk = groupRows.slice(at, at + 500)
        const first = chunk[0]
        const response = await apiJson('/api/students/bulk-import', 'POST', {
          importId,
          matchByName: true,
          branchId: num(branch.id),
          courseId: num(first.courseId),
          moduleId: first.moduleId ? num(first.moduleId) : null,
          intakeId: num(intake.id),
          startDate,
          timeSlotId: num(first.timeSlotId),
          rows: chunk.map((r) => ({
            rowIndex: r.rowIndex,
            fullName: r.fullName,
            phone: r.phone,
            gender: r.gender,
            firstPayment: r.firstPayment,
            paymentDate: r.paymentDate || null,
            paymentMethod: r.paymentMethod,
            discount: r.discount,
          })),
        })
        totals.created += num(response.created)
        totals.skipped += num(response.skipped)
        totals.failed += num(response.failed)
        ;(response.results || []).forEach((r) => serverResults.push(r))
        done += chunk.length
        showProgress()
      }
    }
  } catch (err) {
    bulkImporting = false
    mount(
      progress,
      <div className="fk-info-row">
        <i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
        <span>
          Import stopped: {err.message}{' '}
          {done
            ? `${done} rows were already sent; re-importing the same file is safe — duplicates are skipped.`
            : 'Nothing was imported.'}
        </span>
      </div>,
    )
    form.querySelectorAll('input, select, button').forEach((el) => {
      el.disabled = false
    })
    refreshBulkPreview()
    return
  }
  bulkImporting = false
  const sourceByRow = new Map<number, Record<string, unknown>>(valid.map((row) => [row.rowIndex, row]))
  const problems = [
    ...clientFailed,
    ...clientSkipped,
    ...serverResults
      .filter((r) => r.status !== 'created')
      .map((r) => ({ ...sourceByRow.get(r.rowIndex), ...r })),
  ].sort((a, b) => a.rowIndex - b.rowIndex)
  bulkImport.resultProblems = problems
  bulkImport.resultIntakeId = intake.id
  showToast(
    `Bulk upload done: ${totals.created} created, ${totals.skipped} skipped, ${totals.failed} failed.`,
    totals.failed ? 'info' : 'success',
  )
  const container = document.getElementById('modal-container')
  mount(
    container,
    modalShell(
      'Bulk upload result',
      <>
        <div className="bulk-summary">
          <div className="card">
            <strong style={{ color: 'var(--success,#15803d)' }}>{totals.created}</strong>
            <span>Created</span>
          </div>
          <div className="card">
            <strong>{totals.skipped}</strong>
            <span>Skipped (duplicates)</span>
          </div>
          <div className="card">
            <strong style={{ color: 'var(--danger,#b91c1c)' }}>{totals.failed}</strong>
            <span>Failed</span>
          </div>
          <div className="card">
            <strong>{bulkImport.rows.length}</strong>
            <span>Rows in file</span>
          </div>
        </div>
        {problems.length ? (
          <>
            <div className="flex flex-wrap gap-2" style={{ marginBottom: '12px' }}>
              {btn(
                'Download problem rows',
                () => {
                  downloadBulkResultProblems()
                },
                'secondary',
                'fa-download',
              )}
            </div>
            {tableWrap(
              ['Row', 'Student', 'Phone', 'Result'],
              problems.slice(0, 200).map((r) => (
                <tr>
                  <td className="num">{r.rowIndex}</td>
                  <td className="nowrap">
                    <span className="font-semibold">{titleCase(r.fullName) || '—'}</span>
                  </td>
                  <td className="nowrap">{r.phone || '—'}</td>
                  <td>
                    {r.status === 'skipped' || r.status === 'duplicate'
                      ? badge('Skipped', 'amber')
                      : badge('Failed', 'danger')}
                    <span className="text-xs">{r.reason || ''}</span>
                  </td>
                </tr>
              )),
            )}
            {problems.length > 200 ? (
              <p className="text-xs mt-2" style={{ color: 'var(--text-3)' }}>
                Showing first 200 problem rows. Download the CSV for all of them.
              </p>
            ) : (
              ''
            )}
          </>
        ) : (
          <p className="text-sm">Every row imported cleanly.</p>
        )}
      </>,
      `${btn(
        'Close',
        () => {
          closeModal()
        },
        'secondary',
      )}
     ${primaryBtn(
       'View students in this batch',
       () => {
         viewBulkImportedStudents()
       },
       'fa-users',
     )}`,
    ),
  )
  captureModal()
  await reload(['students', 'enrollments', 'sections', 'dashboard', 'payments', 'intakes'])
  renderCurrentView()
}
function downloadBulkResultProblems() {
  const problems = bulkImport?.resultProblems || []
  if (problems.length) downloadBulkCsv('tanaad-bulk-problem-rows.csv', bulkRowsToCsv(problems))
}
function viewBulkImportedStudents() {
  const intakeId = bulkImport?.resultIntakeId || ''
  ui.studentIntake = String(intakeId)
  ui.intakeScope = String(intakeId)
  closeModal()
  navigate('students')
}
