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

// Thousands of students from one CSV file, for ONE class: branch +
// course + component + batch + class time are chosen once for the whole
// file. Preview first (nothing imports until Import is clicked), then
// valid rows go to POST /api/students/bulk-import in chunks of 500 with
// a progress bar. Duplicate phone in the same course + batch is
// skipped, never duplicated; the same phone in another course reuses
// the existing student.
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
  if (Math.round(amount * 100) !== amount * 100)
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
  const course = (state.courses || [])
    .filter((c) => c.isActive !== false)
    .find(
      (c) =>
        bulkNorm(c.name) === bulkNorm(coursePart) ||
        bulkNorm(c.code) === bulkNorm(coursePart) ||
        (key === 'diploma' && /diploma/i.test(c.name)) ||
        (key === 'basic' && /^basic/i.test(c.name)),
    )
  if (!course) return { error: `Course "${raw}" not found. Use the exact course name.` }
  const modules = (course.modules || []).filter((m) => m.isActive !== false)
  let module = null
  if (modules.length) {
    if (modulePart) {
      const moduleKey =
        key === 'diploma' && /^(c#|programming|c# programming|programming c#)$/i.test(modulePart)
          ? bulkNorm('Programming (C#)')
          : bulkNorm(modulePart)
      module =
        modules.find((m) => bulkNorm(m.name) === moduleKey) ||
        (moduleKey.length >= 3 ? modules.find((m) => bulkNorm(m.name).includes(moduleKey)) : null)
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
// Parses + validates file rows. existingPhones = normalized phones
// already enrolled in the chosen course + batch (may be empty before a
// course/batch is chosen). Row numbers are spreadsheet rows (header=1).
function parseBulkCsv(text, existingPhones = new Set()) {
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
        'The file needs FullName, Phone, Course and ClassTime columns. Download the template to see the format.',
      rows: [],
    }
  }
  const cell = (row, fieldName) =>
    columns[fieldName] === undefined ? '' : String(row[columns[fieldName]] ?? '').trim()
  const parsed: any[] = []
  const seenPhones = new Map()
  rows.forEach((row, index) => {
    if (index <= headerAt) return
    if (!row.some((c) => String(c).trim() !== '')) return // blank row
    const entry = {
      rowIndex: index + 1,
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
      paymentMethod: 'Cash',
      discount: null,
      status: 'valid',
      reason: '',
    }
    const fail = (reason) => {
      entry.status = 'error'
      entry.reason = reason
    }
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
    else if (!entry.gender) fail('Gender must be Male or Female.')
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
      else if (!entry.classTimeRaw) fail('ClassTime is missing.')
      else if (!slot) fail(`ClassTime "${entry.classTimeRaw}" not found. Use a class time like 8:00 AM.`)
      else {
        entry.courseId = resolved.course.id
        entry.moduleId = resolved.module?.id || null
        entry.courseLabel = resolved.course.name + (resolved.module ? ' - ' + resolved.module.name : '')
        entry.timeSlotId = slot.id
        const normalized = normalizeBulkPhone(entry.phone) + ':' + entry.courseId
        if (seenPhones.has(normalized)) {
          entry.status = 'duplicate'
          entry.reason = `Duplicate phone in file (first on row ${seenPhones.get(normalized)}).`
        } else if (existingPhones.has(normalized)) {
          entry.status = 'duplicate'
          entry.reason = 'Phone already enrolled in this course and batch.'
          seenPhones.set(normalized, entry.rowIndex)
        } else seenPhones.set(normalized, entry.rowIndex)
      }
    }
    parsed.push(entry)
  })
  if (!parsed.length) return { error: 'No student rows found under the header.', rows: [] }
  return { error: '', rows: parsed }
}
function bulkCsvEscape(value) {
  const text = String(value ?? '')
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}
function bulkRowsToCsv(rows) {
  const lines = ['Row,FullName,Phone,Gender,Course,ClassTime,FirstPayment,PaymentMethod,Discount,Problem']
  rows.forEach((r) =>
    lines.push(
      [
        r.rowIndex,
        r.fullName,
        r.phone,
        r.gender || r.genderRaw || '',
        r.courseRaw || r.courseLabel || '',
        r.classTimeRaw || '',
        r.firstPayment ?? '',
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
    'FullName,Phone,Gender,Course,ClassTime,FirstPayment\r\n' +
      'Amina Ali,0634222001,Female,Basic Computer Application,8:00 AM,10\r\n' +
      'Bilal Omar,0634222002,Male,Basic Computer Application,10:00 AM,10\r\n',
  )
}
function bulkExistingPhones(intakeId) {
  const phones = new Set()
  if (!intakeId) return phones
  ;(state.enrollments || [])
    .filter(
      (e) => String(e.intakeId) === String(intakeId) && (e.status === 'Active' || e.status === 'Suspended'),
    )
    .forEach((e) => {
      const normalized = normalizeBulkPhone(e.studentPhone)
      if (normalized) phones.add(normalized + ':' + e.courseId)
    })
  return phones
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
            CSV columns:
            <strong>FullName, Phone, Gender, Course, ClassTime, FirstPayment</strong>. Students go to{' '}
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
            'In Excel or Google Sheets use Save As / Download as CSV. Course example: Basic Computer Application. ClassTime example: 8:00 AM.',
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
  const parsed = parseBulkCsv(bulkImport.text, bulkExistingPhones(bulkDefaultIntake()?.id))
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
        ['Row', 'Student', 'Course', 'Class time', 'First payment', 'Result'],
        previewRows.map((r) => (
          <tr>
            <td className="num">{r.rowIndex}</td>
            <td className="nowrap">
              <span className="font-semibold">{titleCase(r.fullName) || '—'}</span>
            </td>
            <td>{r.courseLabel || r.courseRaw || '—'}</td>
            <td className="nowrap">{r.classTimeRaw || '—'}</td>
            <td className="num">{r.firstPayment ? money(r.firstPayment) + ' · ' + r.paymentMethod : '—'}</td>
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
  const problems = [
    ...clientFailed,
    ...clientSkipped,
    ...serverResults
      .filter((r) => r.status !== 'created')
      .map((r) => ({ ...r, gender: '', firstPayment: null, paymentMethod: '', discount: null })),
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
