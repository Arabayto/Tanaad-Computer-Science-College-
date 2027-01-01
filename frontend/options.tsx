import { num, money, fmtDate, initials, badge, shortCourseLabel } from './format'
import { state } from './store'
import { feeStructureFor } from './registration'
import { formatFeeMonth, branchNameById } from './session'
export {
  parseCourseComponentFilter,
  batchComboOptions,
  studentHasTime,
  enrollmentTimeLabel,
  courseComponentFilterLabel,
  courseComponentFilterOptions,
  monthFilterOptions,
  timeSlotComboOptions,
  moduleComboOptions,
  slotLabel,
  courseComboOptions,
  sortedSlots,
  fmtTime,
  isDiplomaCourse,
  enrollmentHasTime,
  enrollmentSectionLabel,
  noTimeBadge,
  sectionComboOption,
  studentComboOptions,
  sectionDisplayParts,
  scheduleTimeLabel,
  sectionTimeSortKey,
  sectionDisplayLabel,
  roomComboOptions,
  instructorComboOptions,
  sectionById,
  timeLabelForSection,
  courseFeeLabel,
  matchesCourseComponentFilter,
  enrollmentComboOptions,
}

function fmtTime(value) {
  if (!value) return ''
  const m = String(value)
    .trim()
    .match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?$/)
  if (!m) return String(value).trim()
  let hour = num(m[1])
  let suffix = m[3] ? m[3].toUpperCase() : ''
  if (!suffix) {
    suffix = hour >= 12 ? 'PM' : 'AM'
    hour = hour % 12 || 12
  }
  return `${hour}:${m[2]} ${suffix}`
}
function slotLabel(slot) {
  if (!slot) return ''
  const range = [fmtTime(slot.startTime), fmtTime(slot.endTime)].filter(Boolean).join(' – ')
  return range || slot.name || ''
}
function sortedSlots() {
  return [...(state.slots || [])]
    .filter((t) => t.isActive !== false)
    .sort((a, b) => String(a.startTime || a.name).localeCompare(String(b.startTime || b.name)))
}
function timeSlotComboOptions() {
  return sortedSlots().map((t) => ({
    value: t.id,
    label: slotLabel(t),
    sub: t.sessionType || '',
    search: `${t.name || ''} ${t.sessionType || ''}`,
  }))
}
// Stage fee label only — never a total of all months/stages.
function courseFeeLabel(c) {
  if (!c) return ''
  if (isDiplomaCourse(c.name)) return '$15.00 / stage'
  const items = [...(feeStructureFor(c.id)?.items || [])].sort(
    (a, b) => num(a.sequenceOrder) - num(b.sequenceOrder),
  )
  if (items.length > 1) return items.map((i) => money(i.amount)).join(' / ') + ' per month'
  return money(c.defaultFee)
}
function courseComboOptions(courses, withFee = false) {
  return (courses || []).map((c) => ({
    value: c.id,
    label: shortCourseLabel(c.name),
    allowDuplicateLabel: true,
    sub: [c.code, c.categoryName, withFee ? courseFeeLabel(c) : ''].filter(Boolean).join(' · '),
    search: `${c.name} ${c.code || ''} ${c.categoryName || ''}`,
  }))
}
function batchComboOptions(intakes) {
  return (intakes || []).map((i) => ({
    value: i.id,
    label: i.name,
    sub: [
      i.registrationOpen ? 'Open' : 'Closed',
      i.startDate ? `${fmtDate(i.startDate)} – ${fmtDate(i.endDate)}` : '',
    ]
      .filter(Boolean)
      .join(' · '),
    search: i.code || '',
  }))
}
function moduleComboOptions(course) {
  return (course?.modules || []).map((m) => ({
    value: m.id,
    label: m.name,
    sub: [
      m.durationMonths > 1
        ? `Months ${m.startMonth}–${m.endMonth}`
        : m.sequenceOrder
          ? `Component ${num(m.sequenceOrder)}`
          : '',
      m.examRequired ? 'Has exam' : '',
    ]
      .filter(Boolean)
      .join(' · '),
  }))
}
// Course + component filter: big course sections with their components
// grouped underneath. Value is "course:<id>" (whole course) or
// "module:<id>" (one component, e.g. Diploma in ICT -> Multimedia).
function courseComponentFilterOptions(allLabel = 'All courses') {
  const options: {
    value: string
    label: string
    group?: string
    sub?: string
    search?: string
    allowDuplicateLabel?: boolean
  }[] = [{ value: '', label: allLabel }]
  for (const c of state.courses || []) {
    const modules = [...(c.modules || [])]
      .filter((m) => m.isActive !== false)
      .sort((a, b) => num(a.sequenceOrder) - num(b.sequenceOrder))
    options.push({
      value: `course:${c.id}`,
      label: shortCourseLabel(c.name),
      allowDuplicateLabel: true,
      group: shortCourseLabel(c.name),
      sub: modules.length ? 'All modules' : c.categoryName || '',
      search: `${c.name} ${c.code || ''} ${c.categoryName || ''}`,
    })
    for (const m of modules) {
      options.push({
        value: `module:${m.id}`,
        label: `↳ ${m.name}`,
        group: shortCourseLabel(c.name),
        sub: shortCourseLabel(c.name),
        search: `${c.name} ${m.name}`,
        allowDuplicateLabel: true,
      })
    }
  }
  return options
}
function parseCourseComponentFilter(value) {
  const [kind, id] = String(value || '').split(':')
  return { courseId: kind === 'course' ? num(id) : 0, moduleId: kind === 'module' ? num(id) : 0 }
}
function courseComponentFilterLabel(value) {
  const { courseId, moduleId } = parseCourseComponentFilter(value)
  if (moduleId) {
    for (const c of state.courses || []) {
      const m = (c.modules || []).find((x) => num(x.id) === moduleId)
      if (m) return `${shortCourseLabel(c.name)} · ${m.name}`
    }
  }
  if (courseId) return shortCourseLabel((state.courses || []).find((c) => num(c.id) === courseId)?.name)
  return ''
}
function matchesCourseComponentFilter(value, courseId, moduleId) {
  const f = parseCourseComponentFilter(value)
  if (f.moduleId) return num(moduleId) === f.moduleId
  if (f.courseId) return num(courseId) === f.courseId
  return true
}
// Month filter options: months present in payments/intakes plus a
// rolling window, newest useful first (current month on top area).
function monthFilterOptions(allLabel = 'All months') {
  const months = new Set<string>()
  const now = new Date()
  for (let i = -6; i <= 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1)
    months.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }
  for (const p of state.payments || []) {
    if (/^\d{4}-\d{2}/.test(p.feeMonth || '')) months.add(String(p.feeMonth).slice(0, 7))
    if (/^\d{4}-\d{2}/.test(p.paymentDate || '')) months.add(String(p.paymentDate).slice(0, 7))
  }
  for (const i of state.intakes || []) {
    if (/^\d{4}-\d{2}/.test(i.startDate || '')) months.add(String(i.startDate).slice(0, 7))
  }
  return [
    { value: '', label: allLabel },
    ...[...months].sort().map((m) => ({ value: m, label: formatFeeMonth(m) })),
  ]
}

function roomComboOptions(rooms) {
  return (rooms || []).map((r) => ({
    value: r.id,
    label: r.name,
    sub: `${num(r.capacity)} seats${r.status ? ' · ' + r.status : ''}`,
  }))
}
function instructorComboOptions(instructors) {
  return (instructors || []).map((i) => ({
    value: i.id,
    label: i.name,
    sub: i.specialization || '',
    search: i.phone || '',
  }))
}
function studentComboLabel(s) {
  return [
    s.studentId || s.studentCode || s.id,
    s.fullName || s.studentName,
    s.phone || s.studentPhone || 'no phone',
  ]
    .filter(Boolean)
    .join(' · ')
}
function studentComboOptions(students) {
  return (students || []).map((s) => ({
    value: s.id,
    label: s.fullName || studentComboLabel(s),
    avatar: initials(s.fullName),
    sub: [
      s.studentId || s.studentCode || s.id,
      s.phone || 'no phone',
      shortCourseLabel(s.latestCourse),
      s.latestIntake,
    ]
      .filter(Boolean)
      .join(' · '),
    search: `${s.fullName || ''} ${s.studentId || ''} ${s.phone || ''}`,
  }))
}
// Section label everywhere: time · component/course · batch · branch ·
// room · teacher (only the parts that exist, never repeated).
function sectionById(id) {
  return (state.sections || []).find((s) => s.id === num(id)) || null
}
function scheduleTimeLabel(sc) {
  if (!sc) return ''
  if (sc.startTime || sc.endTime) {
    return [fmtTime(sc.startTime), fmtTime(sc.endTime)].filter(Boolean).join(' – ')
  }
  const slot = state.slots.find((item) => item.id === num(sc.timeSlotId))
  return slotLabel(slot) || String(sc.timeSlotName || sc.timeSlot || '').trim()
}
function timeLabelForSection(sec) {
  if (!sec) return ''
  if (sec.classTimeLabel || sec.timeLabel) return sec.classTimeLabel || sec.timeLabel
  return [...new Set((sec.schedules || []).map(scheduleTimeLabel).filter(Boolean))].join(', ')
}
// Minutes after midnight of a section's earliest class time (for sorting
// time-first lists); sections with no time sort last.
function sectionTimeSortKey(sec) {
  let best = 24 * 60 + 1
  const labelMatch = String(sec?.classTimeLabel || sec?.timeLabel || '').match(
    /(\d{1,2}):(\d{2})\s*([AaPp][Mm])?/,
  )
  if (labelMatch) {
    let hh = num(labelMatch[1])
    const suf = (labelMatch[3] || '').toUpperCase()
    if (suf === 'PM' && hh < 12) hh += 12
    if (suf === 'AM' && hh === 12) hh = 0
    best = Math.min(best, hh * 60 + num(labelMatch[2]))
  }
  for (const sc of sec?.schedules || []) {
    const raw = String(sc.startTime || sc.timeSlot || '')
    const m = raw.match(/(\d{1,2}):(\d{2})\s*([AaPp][Mm])?/)
    if (!m) continue
    let hour = num(m[1])
    const suffix = (m[3] || '').toUpperCase()
    if (suffix === 'PM' && hour < 12) hour += 12
    if (suffix === 'AM' && hour === 12) hour = 0
    best = Math.min(best, hour * 60 + num(m[2]))
  }
  return best
}
// The one label used for a section everywhere it is picked or listed:
// time · component/course · batch · branch (· room · teacher).
// Built from parts, never from the legacy section name, so two sections
// that only differ by an old "Afternoon"/"Evening" name stop looking
// identical -- their real times tell them apart.
function sectionDisplayParts(sec) {
  if (!sec) return { time: '', component: '', course: '', batch: '', branch: '', room: '', teacher: '' }
  const firstSchedule = (sec.schedules || [])[0] || {}
  return {
    time: timeLabelForSection(sec),
    component: sec.moduleName || '',
    course: shortCourseLabel(sec.courseName),
    batch: sec.intakeName || '',
    branch: sec.branchName || branchNameById(sec.branchId),
    room: sec.roomName || firstSchedule.roomName || firstSchedule.room || '',
    teacher: sec.instructorName || firstSchedule.instructorName || firstSchedule.instructor || '',
  }
}
function sectionDisplayLabel(sec, includeRoomTeacher = false) {
  if (!sec) return ''
  const p = sectionDisplayParts(sec)
  const parts = [p.time || sec.sectionName || 'No time set', p.component || p.course, p.batch, p.branch]
  if (includeRoomTeacher) parts.push(p.room, p.teacher)
  const seen = new Set()
  const label = parts
    .filter((part) => {
      const key = String(part || '')
        .trim()
        .toLowerCase()
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
    .join(' · ')
  return label || sec.sectionName || 'Section'
}

function sectionComboOption(sec) {
  const count = sec.studentCount ?? sec.enrolledCount
  return {
    value: sec.id ?? sec.sectionId,
    label: sectionDisplayLabel(sec),
    sub: [
      count !== undefined && count !== null ? `${num(count)} students` : '',
      sec.sectionName,
      sec.maxCapacity ? `${num(sec.enrolledCount)}/${num(sec.maxCapacity)} seats` : '',
    ]
      .filter(Boolean)
      .join(' · '),
    search: [
      sec.sectionName,
      sec.courseName,
      sec.moduleName,
      sec.intakeName,
      sec.branchName,
      sec.roomName,
      sec.instructorName,
      timeLabelForSection(sec),
    ]
      .filter(Boolean)
      .join(' '),
  }
}
// Does this enrollment/student actually have a class time? Legacy rows
// carry the literal label "Unassigned", which must not count as a time.
function enrollmentHasTime(e) {
  if (!e) return false
  if (e.primarySectionId || e.timeSlotId) return true
  if ((e.schedules || []).length) return true
  if (String(e.classTimeLabel || '').trim()) return true
  const label = String(e.primarySectionLabel || e.sectionName || '').trim()
  return !!label && !/unassigned/i.test(label)
}
function studentHasTime(s, e) {
  if (enrollmentHasTime(e)) return true
  if (!s) return false
  if (s.primarySectionId) return true
  if (String(s.classTimeLabel || '').trim()) return true
  const label = String(s.primarySectionLabel || '').trim()
  return !!label && !/unassigned/i.test(label)
}
function noTimeBadge() {
  return badge('No time assigned', 'amber')
}
function enrollmentSectionLabel(e) {
  if (!e) return ''
  const known = e.primarySectionId ? sectionById(e.primarySectionId) : null
  if (known) return sectionDisplayLabel(known)
  const label = String(e.primarySectionLabel || e.sectionName || '').trim()
  return /unassigned/i.test(label) ? '' : label
}
function enrollmentTimeLabel(e) {
  if (!e) return ''
  return e.classTimeLabel || timeLabelForSection(sectionById(e.primarySectionId)) || ''
}
function enrollmentComboOptions(list) {
  return (list || []).map((e) => {
    const student = (state.students || []).find((s) => s.id === e.studentId)
    const name = e.studentName || student?.fullName || ''
    return {
      value: e.id,
      label: name,
      avatar: initials(name),
      sub: [
        e.studentCode || student?.studentId,
        e.studentPhone || student?.phone || 'no phone',
        shortCourseLabel(e.courseName),
        e.moduleName,
        e.intakeName,
        num(e.dueNowAmount) > 0
          ? `due now ${money(e.dueNowAmount)}`
          : e.allStagesPaid
            ? 'all stages paid'
            : 'up to date',
      ]
        .filter(Boolean)
        .join(' · '),
      search: `${name} ${e.studentCode || ''} ${e.studentPhone || ''} ${e.courseName || ''} ${e.intakeName || ''} ${e.branchName || ''}`,
    }
  })
}
// Payment stage (Diploma: $15 per component + certificate stage). Prefers
// backend stage fields; falls back to walking the fee structure with the
// amount paid so far. Returns null when nothing is known.
function isDiplomaCourse(name) {
  return /diploma/i.test(String(name || ''))
}
