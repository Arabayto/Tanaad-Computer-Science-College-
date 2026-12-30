import { num, todayInput, fmtDate, titleCase, badge, emptyState, plural, initials } from './format'
import { ui, state } from './store'
import { sectionTimeSortKey, sectionDisplayLabel, sectionDisplayParts } from './options'
import { scopedIntakeName, currentView, navigate } from './navigation'
import { mount } from './runtime'
import { dateInput } from './dates'
import { confirmAction } from './forms'
import { api, apiJson } from './session'
import { btn, primaryBtn } from './actions'
import { showToast } from './notifications'
export { renderAttendance, loadAttendance }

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
let attendanceSeq = 0
let attModel = null // { section, dates, students, cells: Map }
let attPendingMarkAll = false
const ATT_STATUSES = ['Present', 'Absent', 'Late', 'Excused']
const ATT_LETTER = { Present: 'P', Absent: 'A', Late: 'L', Excused: 'E' }
const ATT_CELL_CLASS = {
  Present: 'att-p',
  Absent: 'att-a',
  Late: 'att-l',
  Excused: 'att-e',
  '': 'att-blank',
}

function attNormalizeStatus(raw) {
  if (raw === null || raw === undefined) return ''
  const value = String(raw).trim()
  if (!value) return ''
  const byLetter = { P: 'Present', A: 'Absent', L: 'Late', E: 'Excused' }
  if (byLetter[value.toUpperCase()] && value.length === 1) return byLetter[value.toUpperCase()]
  return ATT_STATUSES.find((st) => st.toLowerCase() === value.toLowerCase()) || ''
}
function attKey(studentId, date) {
  return `${studentId}|${date}`
}
function isoDateOf(date) {
  return date.toISOString().slice(0, 10)
}
function dateFromIso(iso) {
  const [y, m, d] = String(iso).split('-').map(num)
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1))
}
function addDaysIso(iso, days) {
  const date = dateFromIso(iso)
  date.setUTCDate(date.getUTCDate() + days)
  return isoDateOf(date)
}
// Visible range for the current mode/anchor. Week = Saturday..Friday
// (the college week), month = the calendar month of the anchor.
function attendanceRange() {
  const anchor = ui.attendanceDate || todayInput()
  const dates: any[] = []
  if (ui.attendanceMode === 'month') {
    const first = anchor.slice(0, 8) + '01'
    const start = dateFromIso(first)
    const daysInMonth = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate()
    for (let i = 0; i < daysInMonth; i++) dates.push(addDaysIso(first, i))
    return {
      from: dates[0],
      to: dates[dates.length - 1],
      dates,
      label: start.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    }
  }
  const dow = dateFromIso(anchor).getUTCDay() // 0 Sun .. 6 Sat
  const saturday = addDaysIso(anchor, -((dow + 1) % 7))
  for (let i = 0; i < 7; i++) dates.push(addDaysIso(saturday, i))
  return {
    from: dates[0],
    to: dates[6],
    dates,
    label: `${fmtDate(dates[0])} – ${fmtDate(dates[6])}`,
  }
}
function attDayName(iso) {
  return dateFromIso(iso).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })
}
function attStudentTotals(model, studentId) {
  const totals = { percent: null, Present: 0, Absent: 0, Late: 0, Excused: 0, marked: 0 }
  for (const date of model.dates) {
    const status = model.cells.get(attKey(studentId, date))?.status || ''
    if (status) {
      totals[status]++
      totals.marked++
    }
  }
  totals.percent = totals.marked ? Math.round(((totals.Present + totals.Late) / totals.marked) * 100) : null
  return totals
}
function attDirtyCells(model) {
  if (!model) return []
  const dirty: any[] = []
  for (const [key, cell] of model.cells) {
    if (cell.status !== cell.original) {
      const [studentId, date] = key.split('|')
      dirty.push({ studentId: num(studentId), date, status: cell.status, enrollmentId: cell.enrollmentId })
    }
  }
  return dirty
}
function attBlankModel(section, dates, students) {
  const cells = new Map()
  for (const st of students) {
    for (const date of dates) {
      cells.set(attKey(st.studentId, date), {
        status: '',
        original: '',
        enrollmentId: st.enrollmentId ?? null,
      })
    }
  }
  return { section: section || {}, dates, students, cells }
}
function attSetCell(model, studentId, date, rawStatus) {
  const cell = model.cells.get(attKey(studentId, date))
  if (!cell) return
  cell.status = attNormalizeStatus(rawStatus)
  cell.original = cell.status
}
// Parse a range-shaped grid response; returns null when the response is
// the legacy single-date shape so the caller can fall back per date.
function parseAttendanceRange(data, dates) {
  const students = (data?.students || data?.rows || [])
    .map((st) => ({
      studentId: st.studentId ?? st.id,
      studentCode: st.studentCode || st.studentIdCode || '',
      studentName: st.studentName || st.fullName || '',
      enrollmentId: st.enrollmentId ?? null,
      _raw: st,
    }))
    .filter((st) => st.studentId !== undefined && st.studentId !== null)
  const topRecords = data?.records || data?.marks || data?.attendanceRecords || null
  const perStudent = students.some(
    (st) =>
      st._raw.records ||
      st._raw.marks ||
      st._raw.byDate ||
      st._raw.statusByDate ||
      st._raw.recordsByDate ||
      st._raw.attendance,
  )
  const rangeShaped =
    Array.isArray(data?.dates) || Array.isArray(topRecords) || !!(data?.from || data?.to) || perStudent
  if (!rangeShaped) return null
  const model = attBlankModel(data?.section || {}, dates, students)
  const dateSet = new Set(dates)
  const applyRecord = (studentId, date, status) => {
    const day = String(date || '').slice(0, 10)
    if (dateSet.has(day)) attSetCell(model, studentId, day, status)
  }
  for (const record of topRecords || []) {
    applyRecord(record.studentId ?? record.id, record.date, record.status)
  }
  for (const st of students) {
    const raw = st._raw
    for (const source of [raw.records, raw.marks, raw.attendance]) {
      if (Array.isArray(source)) {
        source.forEach((r) => applyRecord(st.studentId, r.date, r.status))
      } else if (source && typeof source === 'object') {
        Object.entries(source).forEach(([date, status]) =>
          applyRecord(
            st.studentId,
            date,
            typeof status === 'object' ? (status as { status?: string })?.status : status,
          ),
        )
      }
    }
    for (const source of [raw.byDate, raw.statusByDate, raw.recordsByDate]) {
      if (source && typeof source === 'object' && !Array.isArray(source)) {
        Object.entries(source).forEach(([date, status]) =>
          applyRecord(
            st.studentId,
            date,
            typeof status === 'object' ? (status as { status?: string })?.status : status,
          ),
        )
      }
    }
    delete st._raw
  }
  return model
}
// Build a model from legacy single-date grids: { isoDate: gridResponse },
// with markedCountByDate from the sections endpoint when available.
function modelFromDailyGrids(gridsByDate, dates, markedCountByDate = {}) {
  const studentsById = new Map()
  let section: Record<string, any> = {}
  for (const date of dates) {
    const grid = gridsByDate[date]
    if (grid?.section) section = grid.section
    for (const st of grid?.students || []) {
      if (!studentsById.has(st.studentId)) {
        studentsById.set(st.studentId, {
          studentId: st.studentId,
          studentCode: st.studentCode || '',
          studentName: st.studentName || '',
          enrollmentId: st.enrollmentId ?? null,
        })
      }
    }
  }
  const students = [...studentsById.values()].sort((a, b) =>
    String(a.studentName).localeCompare(String(b.studentName)),
  )
  const model = attBlankModel(section, dates, students)
  for (const date of dates) {
    const rows = gridsByDate[date]?.students || []
    const markedCount = markedCountByDate[date]
    // Legacy grid defaults unmarked students to Present. A day nobody
    // marked must stay blank, not become a column of invented P's.
    const unmarkedDay =
      markedCount !== undefined && markedCount !== null
        ? num(markedCount) === 0
        : rows.length > 0 && rows.every((st) => attNormalizeStatus(st.status) === 'Present')
    if (unmarkedDay) continue
    for (const st of rows) {
      if (st.status === null || st.status === undefined) continue
      attSetCell(model, st.studentId, date, st.status)
    }
  }
  return model
}
// Section picker options: time · component · batch · branch, sorted by
// time. Identical-looking labels get a distinguishing suffix so the
// searchable picker never hides a section.

function renderAttendance() {
  if (!ui.attendanceDate) ui.attendanceDate = todayInput()
  return (
    <>
      <div id="attendance-toolbar">
        <div className="skeleton" style={{ height: '96px' }} aria-busy="true"></div>
      </div>
      <div id="attendance-grid"></div>
    </>
  )
}
function attendanceVisibleSections() {
  const sections = [...(state.attendanceSections || [])].sort(
    (a, b) =>
      sectionTimeSortKey(a) - sectionTimeSortKey(b) ||
      sectionDisplayLabel(a).localeCompare(sectionDisplayLabel(b)),
  )
  if (!ui.intakeScope) return sections
  const name = scopedIntakeName()
  const filtered = sections.filter(
    (sec) => String(sec.intakeId ?? '') === String(ui.intakeScope) || (name && sec.intakeName === name),
  )
  return filtered.length ? filtered : sections
}
function friendlyDate(iso) {
  return dateFromIso(iso).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
function renderAttendanceToolbar() {
  const box = document.getElementById('attendance-toolbar')
  if (!box) return
  const sections = attendanceVisibleSections()
  const range = attendanceRange()
  const date = ui.attendanceDate || todayInput()
  const scopeName = scopedIntakeName()
  mount(
    box,
    <>
      <div className="toolbar att-toolbar" style={{ marginBottom: '8px' }}>
        <div className="seg att-view-seg" role="group" aria-label="Attendance view">
          {[
            ['roster', 'Roster'],
            ['sheet', 'Sheet'],
          ].map(([view, label]) => (
            <button
              type="button"
              aria-pressed={ui.attendanceView === view}
              className="seg-p"
              onClick={() => {
                attendanceSetView(view)
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {ui.attendanceView === 'sheet' ? (
          <div className="seg att-view-seg" role="group" aria-label="Sheet range">
            {['week', 'month'].map((mode) => (
              <button
                type="button"
                aria-pressed={ui.attendanceMode === mode}
                className="seg-p"
                onClick={() => {
                  attendanceSetMode(mode)
                }}
              >
                {mode === 'week' ? 'Week' : 'Month'}
              </button>
            ))}
          </div>
        ) : (
          ''
        )}
        <span className="att-date-nav">
          <button
            type="button"
            className="btn btn-secondary"
            aria-label="Previous"
            onClick={() => {
              attendanceShift(-1)
            }}
          >
            <i className="fa-solid fa-chevron-left"></i>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              attendanceGoToday()
            }}
          >
            Today
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            aria-label="Next"
            onClick={() => {
              attendanceShift(1)
            }}
          >
            <i className="fa-solid fa-chevron-right"></i>
          </button>
        </span>
        <strong className="att-date-label">
          {ui.attendanceView === 'roster' ? friendlyDate(date) : range.label}
        </strong>
        <span className="fk-toolbar-control att-date-picker">
          {dateInput(
            'attendanceJump',
            date,
            {},
            {
              ariaLabel: 'Jump to date',
              onChange: (event) => {
                attendanceJumpToDate(event.currentTarget.value)
              },
            },
          )}
        </span>
      </div>
      <div className="chip-row att-chip-row" role="group" aria-label="Class section">
        {sections.length ? (
          sections.map((sec) => {
            const id = sec.sectionId ?? sec.id
            const p = sectionDisplayParts(sec)
            const count = num(sec.studentCount)
            const otherIntake = scopeName && sec.intakeName && sec.intakeName !== scopeName
            return (
              <button
                type="button"
                className="section-chip"
                aria-pressed={String(id) === String(ui.attendanceSectionId)}
                title={sectionDisplayLabel(sec, true)}
                onClick={() => {
                  attendancePickSection(id)
                }}
              >
                {p.time || 'No time'}
                {p.branch ? ' · ' + titleCase(p.branch) : ''}
                {count > 0 ? ` · ${count}` : ''}
                {otherIntake ? badge(titleCase(sec.intakeName), 'neutral') : ''}
              </button>
            )
          })
        ) : (
          <p className="text-sm" style={{ color: 'var(--text-2)' }}>
            No Diploma in ICT sections yet.
          </p>
        )}
      </div>
    </>,
  )
}
async function attendanceSetView(view) {
  if (ui.attendanceView === view) return
  ui.attendanceView = view
  renderAttendanceToolbar()
  renderAttendanceSheet()
}
async function attendanceGuardUnsaved() {
  if (!attDirtyCells(attModel).length) return true
  return confirmAction(
    'Unsaved attendance',
    'You have attendance changes that are not saved yet. Leave this view and lose them?',
    'Discard changes',
  )
}
async function attendancePickSection(sectionId) {
  if (!sectionId) {
    renderAttendanceToolbar()
    return
  } // cleared picker: keep current sheet
  if (!(await attendanceGuardUnsaved())) {
    renderAttendanceToolbar()
    return
  }
  ui.attendanceSectionId = sectionId
  loadAttendanceGrid()
}
async function attendanceSetMode(mode) {
  if (ui.attendanceMode === mode) return
  if (!(await attendanceGuardUnsaved())) return
  ui.attendanceMode = mode
  renderAttendanceToolbar()
  loadAttendanceGrid()
}
async function attendanceShift(direction) {
  if (!(await attendanceGuardUnsaved())) return
  const anchor = ui.attendanceDate || todayInput()
  if (ui.attendanceView === 'roster') {
    ui.attendanceDate = addDaysIso(anchor, direction)
  } else if (ui.attendanceMode === 'month') {
    const date = dateFromIso(anchor)
    date.setUTCDate(1)
    date.setUTCMonth(date.getUTCMonth() + direction)
    ui.attendanceDate = isoDateOf(date)
  } else {
    ui.attendanceDate = addDaysIso(anchor, direction * 7)
  }
  renderAttendanceToolbar()
  loadAttendanceGrid()
}
async function attendanceGoToday() {
  if (!(await attendanceGuardUnsaved())) return
  ui.attendanceDate = todayInput()
  renderAttendanceToolbar()
  loadAttendanceGrid()
}
async function attendanceJumpToDate(value) {
  if (!value) return
  if (!(await attendanceGuardUnsaved())) {
    renderAttendanceToolbar()
    return
  }
  ui.attendanceDate = value
  renderAttendanceToolbar()
  loadAttendanceGrid()
}

async function loadAttendance() {
  const seq = ++attendanceSeq
  let sections
  try {
    const data = await api(`/api/attendance/sections?date=${encodeURIComponent(todayInput())}`)
    sections = Array.isArray(data) ? data : data?.sections || data?.items || []
  } catch (err) {
    if (seq !== attendanceSeq || currentView() !== 'attendance') return
    const box = document.getElementById('attendance-toolbar')
    if (box)
      mount(
        box,
        <p className="text-sm text-rose-700 font-semibold">
          Attendance sections could not be loaded: {err.message}
        </p>,
      )
    return
  }
  if (seq !== attendanceSeq || currentView() !== 'attendance') return
  state.attendanceSections = sections
  if (!sections.some((sec) => String(sec.sectionId ?? sec.id) === String(ui.attendanceSectionId))) {
    // Open on the first class time that actually has students.
    const firstWithStudents = [...sections]
      .sort((a, b) => sectionTimeSortKey(a) - sectionTimeSortKey(b))
      .find((sec) => num(sec.studentCount) > 0)
    ui.attendanceSectionId =
      (firstWithStudents || sections[0])?.sectionId ?? (firstWithStudents || sections[0])?.id ?? ''
  }
  renderAttendanceToolbar()
  await loadAttendanceGrid(seq)
}

async function fetchAttendanceModel(sectionId, range) {
  // 1) Range grid (newer backend).
  let legacyFirst = null
  try {
    const data = await api(
      `/api/attendance/grid?sectionId=${encodeURIComponent(sectionId)}` +
        `&from=${range.from}&to=${range.to}&date=${range.from}`,
    )
    const model = parseAttendanceRange(data, range.dates)
    if (model) {
      if (!model.section || !Object.keys(model.section).length) {
        model.section =
          (state.attendanceSections || []).find(
            (sec) => String(sec.sectionId ?? sec.id) === String(sectionId),
          ) || {}
      }
      return model
    }
    legacyFirst = data // single-date shape; reuse it below
  } catch (err) {
    if (err.status && err.status !== 400 && err.status !== 404) throw err
  }
  // 2) Legacy per-date grids.
  const gridsByDate: Record<string, any> = {}
  if (legacyFirst && String(legacyFirst.date || '').slice(0, 10) === range.from) {
    gridsByDate[range.from] = legacyFirst
  }
  const missingDates = range.dates.filter((date) => !gridsByDate[date])
  const batchSize = 8
  for (let i = 0; i < missingDates.length; i += batchSize) {
    const batch = missingDates.slice(i, i + batchSize)
    const results = await Promise.all(
      batch.map((date) =>
        api(`/api/attendance/grid?sectionId=${encodeURIComponent(sectionId)}&date=${date}`),
      ),
    )
    batch.forEach((date, j) => {
      gridsByDate[date] = results[j]
    })
  }
  // Week view: ask the sections endpoint how many were really marked
  // each day, so unmarked days stay blank instead of default-Present.
  const markedCountByDate: Record<string, any> = {}
  if (ui.attendanceMode === 'week') {
    const results = await Promise.all(
      range.dates.map((date) => api(`/api/attendance/sections?date=${date}`).catch(() => null)),
    )
    range.dates.forEach((date, i) => {
      const list = Array.isArray(results[i]) ? results[i] : results[i]?.sections || []
      const mine = list.find((sec) => String(sec.sectionId ?? sec.id) === String(sectionId))
      if (mine) markedCountByDate[date] = num(mine.markedCount)
    })
  }
  return modelFromDailyGrids(gridsByDate, range.dates, markedCountByDate)
}

async function loadAttendanceGrid(parentSeq?: number) {
  const seq = parentSeq ?? ++attendanceSeq
  const box = document.getElementById('attendance-grid')
  if (!box) return
  const sections = state.attendanceSections || []
  if (!sections.length) {
    attModel = null
    mount(
      box,
      emptyState(
        'fa-clipboard-check',
        'No Diploma in ICT sections yet',
        'Attendance is only for Diploma in ICT. Assign students a class time from Students and their section will appear here.',
        <div className="mt-4">
          {btn(
            'Go to Students',
            () => {
              navigate('students')
            },
            'green',
            'fa-graduation-cap',
          )}
        </div>,
      ),
    )
    return
  }
  if (!ui.attendanceSectionId) {
    mount(box, '')
    return
  }
  mount(box, <p className="text-sm text-slate-500">Loading attendance sheet…</p>)
  const range = attendanceRange()
  let model
  try {
    model = await fetchAttendanceModel(ui.attendanceSectionId, range)
  } catch (err) {
    if (seq !== attendanceSeq || currentView() !== 'attendance') return
    mount(
      box,
      <p className="text-sm text-rose-700 font-semibold">
        Attendance sheet could not be loaded: {err.message}
      </p>,
    )
    return
  }
  if (seq !== attendanceSeq || currentView() !== 'attendance') return
  attModel = model
  state.attendanceGrid = model
  renderAttendanceSheet()
  if (attPendingMarkAll) {
    attPendingMarkAll = false
    markAllPresentToday()
  }
}

function attCellContent(student, date) {
  const cell = attModel.cells.get(attKey(student.studentId, date)) || { status: '', original: '' }
  const dirty = cell.status !== cell.original
  const isToday = date === todayInput()
  return (
    <td className={`att-td ${isToday ? 'att-today-col' : ''}`}>
      <button
        type="button"
        className={`att-cell ${ATT_CELL_CLASS[cell.status]} ${dirty ? 'att-dirty' : ''}`}
        data-student-id={student.studentId}
        data-date={date}
        onClick={() => {
          attCycleCell(num(student.studentId), date)
        }}
        title={`${student.studentName} · ${fmtDate(date)}: ${cell.status || 'not marked'} — click to change`}
        aria-label={`${student.studentName}, ${fmtDate(date)}, ${cell.status || 'not marked'}`}
      >
        {ATT_LETTER[cell.status] || ''}
      </button>
    </td>
  )
}
function attTotalsContent(student) {
  const totals = attStudentTotals(attModel, student.studentId)
  return (
    <td className="att-td att-total" data-totals-for={student.studentId}>
      <span
        className={`font-semibold ${totals.percent === null ? 'text-slate-300' : totals.percent >= 80 ? 'text-emerald-700' : totals.percent >= 60 ? 'text-amber-700' : 'text-rose-700'}`}
      >
        {totals.percent === null ? '—' : totals.percent + '%'}
      </span>
      <span className="block text-xs text-slate-400 font-semibold">
        {totals.Present}P · {totals.Absent}A · {totals.Late}L · {totals.Excused}E
      </span>
    </td>
  )
}
function renderAttendanceSheet() {
  const box = document.getElementById('attendance-grid')
  if (!box || !attModel) return
  const range = attendanceRange()
  const section =
    (state.attendanceSections || []).find(
      (sec) => String(sec.sectionId ?? sec.id) === String(ui.attendanceSectionId),
    ) ||
    attModel.section ||
    {}
  const students = attModel.students
  const today = todayInput()
  if (ui.attendanceView === 'roster') {
    renderAttendanceRoster(section, students)
    return
  }
  const header = (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <h4 className="font-semibold text-slate-900">
            {sectionDisplayLabel(section, true) || section.sectionName || 'Class'}
          </h4>
          <p id="attendance-summary" className="text-sm text-slate-500 mt-1"></p>
        </div>
        <div className="flex flex-wrap gap-2 att-sheet-actions">
          {btn(
            'Mark all present (today)',
            () => {
              markAllPresentToday()
            },
            'slate',
            'fa-check-double',
          )}
          <button
            type="button"
            id="attendance-save"
            onClick={() => {
              saveAttendance()
            }}
            className="btn btn-primary"
          >
            <i className="fa-solid fa-floppy-disk"></i>
            <span id="attendance-save-label">Save</span>
          </button>
        </div>
      </div>
      <p className="text-sm text-slate-600 bg-emerald-50 border border-emerald-100 rounded-xl px-3.5 py-2.5 mb-4">
        <strong>How it works:</strong> click a cell to change it —
        <strong className="text-emerald-700">P</strong> = Present,
        <strong className="text-rose-700">A</strong> = Absent,
        <strong className="text-amber-700">L</strong> = Late,
        <strong className="text-blue-700">E</strong> = Excused. Blank = not marked yet. When you finish, press{' '}
        <strong>Save</strong>. The % counts Present + Late out of the days marked.
      </p>
    </>
  )
  if (!students.length) {
    mount(
      box,
      <section className="bg-white rounded-2xl border border-slate-200 p-4 md:p-5 att-sheet-card">
        {header}
        <div className="text-center py-12 px-6">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 text-amber-500 flex items-center justify-center text-2xl">
            <i className="fa-solid fa-clock"></i>
          </div>
          <h3 className="mt-4 font-bold text-slate-800">
            No students assigned to this time yet — assign student times from Students
          </h3>
          <p className="text-sm text-slate-500 mt-1">
            Tick the students there, pick this class time, and press Assign time. They will appear on this
            sheet.
          </p>
          <div className="mt-4">
            {btn(
              'Go to Students',
              () => {
                navigate('students')
              },
              'green',
              'fa-graduation-cap',
            )}
          </div>
        </div>
      </section>,
    )
    updateAttendanceSummary()
    return
  }
  mount(
    box,
    <section className="bg-white rounded-2xl border border-slate-200 p-4 md:p-5 att-sheet-card">
      {header}
      <div className="att-wrap custom-scrollbar">
        <table className="att-sheet">
          <thead>
            <tr>
              <th className="att-student att-corner" scope="col">
                Student
              </th>
              {attModel.dates.map((date) => (
                <th scope="col" className={`att-date ${date === today ? 'att-today-head' : ''}`}>
                  <span
                    className={`block text-xs uppercase tracking-wide ${date === today ? 'text-amber-700' : 'text-slate-400'}`}
                  >
                    {date === today ? 'Today' : attDayName(date)}
                  </span>
                  <span className="block">
                    {num(date.slice(8, 10))}{' '}
                    {dateFromIso(date).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}
                  </span>
                </th>
              ))}
              <th scope="col" className="att-date att-total-head">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {students.map((student, index) => (
              <tr>
                <td className="att-student">
                  <span className="text-slate-300 font-semibold mr-1.5">{index + 1}</span>
                  <span className="font-bold text-slate-900">{student.studentName || '—'}</span>
                  <span className="block text-xs text-slate-400 font-mono ml-6">
                    {student.studentCode || ''}
                  </span>
                </td>
                {attModel.dates.map((date) => attCellContent(student, date))}
                {attTotalsContent(student)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-400 mt-3">
        {range.label} · {students.length} students · scroll sideways to see{' '}
        {ui.attendanceMode === 'month' ? 'the rest of the month' : 'all days'}; student names stay fixed on
        the left.
      </p>
    </section>,
  )
  updateAttendanceSummary()
  // Bring today's column into view in month mode.
  const todayHead = box.querySelector('.att-today-head')
  const wrap = box.querySelector('.att-wrap')
  if (todayHead && wrap && ui.attendanceMode === 'month') {
    wrap.scrollLeft = Math.max(0, (todayHead as HTMLElement).offsetLeft - 260)
  }
}

function rosterStatus(studentId, date) {
  return attModel.cells.get(attKey(studentId, date))?.status || 'Present'
}
function renderAttendanceRoster(section, students) {
  const box = document.getElementById('attendance-grid')
  const date = ui.attendanceDate || todayInput()
  if (!students.length) {
    mount(
      box,
      emptyState(
        'fa-clipboard-check',
        'No students in this section yet',
        'Assign student times from Students and they will appear here.',
        <div className="mt-4">
          {primaryBtn(
            'Go to Students',
            () => {
              navigate('students')
            },
            'fa-graduation-cap',
          )}
        </div>,
      ),
    )
    return
  }
  mount(
    box,
    <section className="card att-roster-card" style={{ padding: '0', overflow: 'hidden' }}>
      <div style={{ padding: '16px 16px 8px' }} className="flex flex-wrap items-center gap-3 att-roster-head">
        <div className="min-w-0">
          <h2 className="font-semibold" style={{ fontSize: '16px', lineHeight: '24px' }}>
            {sectionDisplayLabel(section, true) || 'Class'}
          </h2>
          <p className="text-sm" style={{ color: 'var(--text-2)' }}>
            {plural(students.length, 'student')} · {friendlyDate(date)} · everyone starts Present, tap only
            exceptions
          </p>
        </div>
        <span className="spacer" style={{ flex: '1' }}></span>
        {btn(
          'Mark all present',
          () => {
            markAllPresentRoster()
          },
          'secondary',
          'fa-check-double',
        )}
      </div>
      <div className="att-roster-list">
        {students.map((student) => {
          const status = rosterStatus(student.studentId, date)
          return (
            <div
              className="flex flex-wrap items-center gap-3 att-student-row"
              style={{ padding: '10px 16px', borderTop: '1px solid #f1f5f9' }}
            >
              <span className="avatar" aria-hidden="true">
                {initials(student.studentName)}
              </span>
              <span className="min-w-0" style={{ flex: '1', minWidth: '160px' }}>
                <span className="block font-semibold truncate">{titleCase(student.studentName || '—')}</span>
                <span className="block text-xs mono" style={{ color: 'var(--text-3)' }}>
                  {student.studentCode || ''}
                </span>
              </span>
              <span
                className="seg att-status-seg"
                role="group"
                aria-label={`Attendance for ${student.studentName}`}
              >
                {[
                  ['Present', 'seg-p'],
                  ['Late', 'seg-l'],
                  ['Absent', 'seg-a'],
                  ['Excused', 'seg-e'],
                ].map(([label, cls]) => (
                  <button
                    type="button"
                    className={cls}
                    aria-pressed={status === label}
                    onClick={() => {
                      rosterSetStatus(num(student.studentId), label)
                    }}
                  >
                    {label}
                  </button>
                ))}
              </span>
            </div>
          )
        })}
      </div>
      <div className="sticky-save att-save-bar">
        <span id="attendance-summary" className="text-sm font-semibold"></span>
        <span style={{ flex: '1' }}></span>
        <span id="attendance-unsaved" className="text-sm" style={{ color: 'var(--warning)' }}></span>
        <button
          type="button"
          id="attendance-save"
          className="btn btn-primary"
          onClick={() => {
            saveAttendance()
          }}
        >
          <i className="fa-solid fa-floppy-disk"></i>
          <span id="attendance-save-label">Save attendance</span>
        </button>
      </div>
    </section>,
  )
  updateAttendanceSummary()
}
function rosterSetStatus(studentId, status) {
  const date = ui.attendanceDate || todayInput()
  const cell = attModel?.cells.get(attKey(studentId, date))
  if (!cell) return
  cell.status = status
  renderAttendanceSheet()
}
function markAllPresentRoster() {
  const date = ui.attendanceDate || todayInput()
  for (const student of attModel.students) {
    const cell = attModel.cells.get(attKey(student.studentId, date))
    if (cell) cell.status = 'Present'
  }
  renderAttendanceSheet()
}
function updateAttendanceSummary() {
  const el = document.getElementById('attendance-summary')
  const saveLabel = document.getElementById('attendance-save-label')
  const saveButton = document.getElementById('attendance-save')
  if (!attModel) return
  const dirtyCount = attDirtyCells(attModel).length
  if (saveLabel)
    saveLabel.textContent =
      ui.attendanceView === 'roster'
        ? 'Save attendance'
        : dirtyCount
          ? `Save (${dirtyCount} change${dirtyCount === 1 ? '' : 's'})`
          : 'Save'
  const unsaved = document.getElementById('attendance-unsaved')
  if (unsaved) unsaved.textContent = dirtyCount ? plural(dirtyCount, 'unsaved change') : ''
  if (saveButton) saveButton.classList.toggle('opacity-60', dirtyCount === 0)
  if (!el) return
  const today = ui.attendanceView === 'roster' ? ui.attendanceDate || todayInput() : todayInput()
  const counts = { Present: 0, Absent: 0, Late: 0, Excused: 0, blank: 0 }
  if (attModel.dates.includes(today)) {
    for (const student of attModel.students) {
      const status =
        attModel.cells.get(attKey(student.studentId, today))?.status ||
        (ui.attendanceView === 'roster' ? 'Present' : '')
      if (status) counts[status]++
      else counts.blank++
    }
    el.textContent =
      ui.attendanceView === 'roster'
        ? `${counts.Present} present · ${counts.Absent} absent · ${counts.Late} late${counts.Excused ? ` · ${counts.Excused} excused` : ''}`
        : `${attModel.students.length} students · today: ${counts.Present} present · ` +
          `${counts.Absent} absent · ${counts.Late} late · ${counts.Excused} excused · ${counts.blank} not marked` +
          (dirtyCount ? ` · ${dirtyCount} unsaved change${dirtyCount === 1 ? '' : 's'}` : '')
  } else {
    el.textContent =
      `${attModel.students.length} students · ${attendanceRange().label}` +
      (dirtyCount ? ` · ${dirtyCount} unsaved change${dirtyCount === 1 ? '' : 's'}` : '')
  }
}
function refreshAttCellButton(studentId, date) {
  const button = document.querySelector(`.att-cell[data-student-id="${studentId}"][data-date="${date}"]`)
  const cell = attModel?.cells.get(attKey(studentId, date))
  if (!button || !cell) return
  button.textContent = ATT_LETTER[cell.status] || ''
  button.className = `att-cell ${ATT_CELL_CLASS[cell.status]} ${cell.status !== cell.original ? 'att-dirty' : ''}`
}
function refreshAttRowTotals(studentId) {
  const cell = document.querySelector(`[data-totals-for="${studentId}"]`)
  const student = attModel?.students.find((st) => String(st.studentId) === String(studentId))
  if (cell && student) mount(cell, attTotalsContent(student).props.children)
}
function attCycleCell(studentId, date) {
  const cell = attModel?.cells.get(attKey(studentId, date))
  if (!cell) return
  // Blank -> P -> A -> L -> E -> back to P. A cell that was blank when
  // loaded can cycle back to blank (undo before saving); a saved mark
  // cannot be deleted through the mark API, so it cycles P..E only.
  const cycle = cell.original ? ATT_STATUSES : ['', ...ATT_STATUSES]
  const next = cycle[(cycle.indexOf(cell.status) + 1) % cycle.length]
  cell.status = next
  refreshAttCellButton(studentId, date)
  refreshAttRowTotals(studentId)
  updateAttendanceSummary()
}
async function markAllPresentToday() {
  if (!attModel) return
  const today = todayInput()
  if (!attModel.dates.includes(today)) {
    if (!(await attendanceGuardUnsaved())) return
    attPendingMarkAll = true
    ui.attendanceDate = today
    renderAttendanceToolbar()
    loadAttendanceGrid()
    return
  }
  for (const student of attModel.students) {
    const cell = attModel.cells.get(attKey(student.studentId, today))
    if (cell && cell.status !== 'Present') {
      cell.status = 'Present'
      refreshAttCellButton(student.studentId, today)
      refreshAttRowTotals(student.studentId)
    }
  }
  updateAttendanceSummary()
  showToast('Everyone marked Present for today. Press Save to keep it.', 'info')
}
async function saveAttendance() {
  if (!attModel || !ui.attendanceSectionId) {
    showToast('Nothing to save.', 'error')
    return
  }
  if (ui.attendanceView === 'roster') {
    const date = ui.attendanceDate || todayInput()
    for (const student of attModel.students) {
      const cell = attModel.cells.get(attKey(student.studentId, date))
      if (cell && !cell.status) cell.status = 'Present'
    }
  }
  const dirty = attDirtyCells(attModel).filter((cell) => cell.status)
  if (!dirty.length) {
    showToast('Attendance already saved for this class.', 'info')
    return
  }
  const byDate = new Map()
  for (const cell of dirty) {
    if (!byDate.has(cell.date)) byDate.set(cell.date, [])
    byDate.get(cell.date).push({
      studentId: cell.studentId,
      enrollmentId: cell.enrollmentId ? num(cell.enrollmentId) : null,
      status: cell.status,
    })
  }
  const saveButton = document.getElementById('attendance-save')
  if (saveButton) (saveButton as HTMLButtonElement).disabled = true
  let savedCount = 0
  const failures: any[] = []
  for (const [date, marks] of [...byDate.entries()].sort()) {
    try {
      await apiJson('/api/attendance/mark', 'POST', {
        classSectionId: num(ui.attendanceSectionId),
        date,
        marks,
      })
      savedCount += marks.length
      for (const mark of marks) {
        const cell = attModel.cells.get(attKey(mark.studentId, date))
        if (cell) cell.original = cell.status
        refreshAttCellButton(mark.studentId, date)
      }
    } catch (err) {
      failures.push(`${fmtDate(date)}: ${err.message}`)
    }
  }
  if (saveButton) (saveButton as HTMLButtonElement).disabled = false
  updateAttendanceSummary()
  if (failures.length) {
    showToast(`Saved ${savedCount} mark(s), but some failed — ${failures.join('; ')}`, 'error')
    return
  }
  showToast(`Attendance saved (${savedCount} mark${savedCount === 1 ? '' : 's'}).`, 'success')
  // Refresh section counts (students/marked today) without losing place.
  try {
    const data = await api(`/api/attendance/sections?date=${encodeURIComponent(todayInput())}`)
    state.attendanceSections = Array.isArray(data) ? data : data?.sections || state.attendanceSections
    renderAttendanceToolbar()
  } catch {
    /* counts refresh is best-effort; the marks are saved */
  }
}
