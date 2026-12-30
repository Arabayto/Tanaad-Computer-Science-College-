import { Filters } from './filters'
import { num, badge, fmtDate, titleCase, plural, emptyState, initials } from './format'
import { state, ui, reload } from './store'
import { currentUser, apiJson, isManager } from './session'
import { mount } from './runtime'
import { renderCurrentView } from './navigation'
import { showToast } from './notifications'
import { confirmAction } from './forms'
import { numberInput } from './fields'
import { btn, rowActions, pageHeader, searchBox, filterControl } from './actions'
import { enrollmentTimeLabel, enrollmentSectionLabel } from './options'
import { renderCurrentViewKeepFocus } from './students'
export { renderExams }

// Exams & Grading is STUDENT-first (Mubarik 2026-12-19): no Create exam,
// no Edit exam, no exam cards. Two sections — Diploma in ICT and Basic
// Computer Application. Every student already has his full exam list
// (Diploma 6: A+ Month 1+2 combined, Multimedia, Web Design & Web
// Development combined, Networking, Database, Programming; Basic 6:
// Windows 11, MS Word, MS Excel, Access & PowerPoint, Publisher &
// Outlook, Ethics & Internet). Entering a mark find-or-creates the exam
// record behind the scenes; existing results show in the student list.
function examComponentGroups(course) {
  const modules = [...(course?.modules || [])]
    .filter((m) => m.examRequired && m.isActive !== false)
    .sort((a, b) => num(a.sequenceOrder) - num(b.sequenceOrder) || num(a.id) - num(b.id))
  const isDiploma = /diploma/i.test(course?.name || '') || course?.code === 'DIP-ICT'
  const pairs = isDiploma
    ? [
        { label: 'A+', names: ['A+ Month 1', 'A+ Month 2'] },
        { label: 'Web Design & Web Development', names: ['Web Design', 'Web Development (JavaScript)'] },
      ]
    : []
  const used = new Set()
  const groups: any[] = []
  for (const pair of pairs) {
    const found = pair.names
      .map((name) => modules.find((m) => m.name.toLowerCase() === name.toLowerCase()))
      .filter(Boolean)
    if (found.length === pair.names.length) {
      found.forEach((m) => used.add(m.id))
      groups.push({
        label: pair.label,
        modules: found,
        sub: found.map((m) => m.name).join(' + ') + ' · one exam',
      })
    }
  }
  for (const m of modules) {
    if (!used.has(m.id)) groups.push({ label: m.name, modules: [m], sub: '' })
  }
  return groups
    .sort((a, b) => num(a.modules[0].sequenceOrder) - num(b.modules[0].sequenceOrder))
    .map((g) => ({ ...g, key: g.modules.map((m) => m.id).join(','), moduleIds: g.modules.map((m) => m.id) }))
}
function examTabCourse(tab) {
  const courses = (state.courses || []).filter((c) => c.isActive !== false)
  return tab === 'basic'
    ? courses.find((c) => /basic computer/i.test(c.name || ''))
    : courses.find((c) => /diploma/i.test(c.name || '') || c.code === 'DIP-ICT')
}
function canEnterMarks() {
  const role = currentUser().role
  return role === 'Manager' || role === 'Cashier'
}
// Map a saved result to its component group via its exam record.
function resultGroupKey(result, groups) {
  const exam = (state.exams || []).find((e) => num(e.id) === num(result.examId))
  const ids = (
    exam?.componentModuleIds?.length ? exam.componentModuleIds : exam?.moduleId ? [exam.moduleId] : []
  ).map(num)
  const byIds = groups.find((g) => ids.length && ids.every((id) => g.moduleIds.includes(id)))
  if (byIds) return byIds.key
  const label = String(exam?.moduleName || result.moduleName || '')
    .trim()
    .toLowerCase()
  return groups.find((g) => g.label.toLowerCase() === label)?.key || ''
}
function studentTranscript(enrollment, course) {
  const groups = examComponentGroups(course)
  const mine = (state.examResults || []).filter((r) => num(r.enrollmentId) === num(enrollment.id))
  const rows = groups.map((group) => {
    const matches = mine
      .filter((r) => resultGroupKey(r, groups) === group.key)
      .sort((a, b) => String(b.gradedAt || '').localeCompare(String(a.gradedAt || '')))
    return { group, result: matches[0] || null }
  })
  const done = rows.filter((r) => r.result && !r.result.isAbsent)
  const absent = rows.filter((r) => r.result?.isAbsent).length
  const average = done.length
    ? done.reduce((sum, r) => sum + num(r.result.percentage), 0) / done.length
    : null
  return { rows, doneCount: done.length, absentCount: absent, total: rows.length, average }
}
// Unsaved inline marks survive search/filter re-renders.
const examMarkDrafts = new Map()
function markDraftKey(enrollmentId, groupKey) {
  return `${enrollmentId}:${groupKey}`
}
function rememberMarkDraft(row) {
  examMarkDrafts.set(markDraftKey(row.dataset.enrollmentId, row.dataset.groupKey), {
    marks: row.querySelector('[data-mark-input]').value,
    isAbsent: row.querySelector('[data-absent-toggle]')?.getAttribute('aria-pressed') === 'true',
  })
}
function examGradePreview(marks, isAbsent, maxMarks = 100, passMarks = 50) {
  if (isAbsent) return badge('Absent', 'danger')
  if (marks === '' || marks === null || marks === undefined)
    return (
      <span className="text-xs" style={{ color: 'var(--text-3)' }}>
        Not marked
      </span>
    )
  if (num(marks) < 0 || num(marks) > num(maxMarks))
    return badge(`Enter a mark from 0 to ${maxMarks}`, 'warning')

  const rawPercentage = num(maxMarks) > 0 ? (num(marks) / num(maxMarks)) * 100 : 0
  const pct = Math.round((rawPercentage + Number.EPSILON * rawPercentage) * 100) / 100
  const scales = state.gradeScales || []
  const scale = [...scales]
    .sort((a, b) => num(b.minPercentage) - num(a.minPercentage))
    .find((g) => pct >= num(g.minPercentage) && pct <= num(g.maxPercentage))
  if (scales.length && !scale) return badge(`No grade scale covers ${pct}%`, 'warning')
  const grade =
    scale?.grade ||
    (pct >= 90 ? 'A+' : pct >= 80 ? 'A' : pct >= 70 ? 'B' : pct >= 60 ? 'C' : pct >= 50 ? 'D' : 'F')
  const pass = num(marks) >= num(passMarks)
  return (
    <>
      <strong>{grade}</strong>{' '}
      <span className="text-xs" style={{ color: 'var(--text-3)' }}>
        {pct}%
      </span>{' '}
      {badge(pass ? 'Passed' : 'Failed', pass ? 'success' : 'danger')}
    </>
  )
}
function updateTranscriptRow(row) {
  rememberMarkDraft(row)
  const input = row.querySelector('[data-mark-input]')
  const absent = row.querySelector('[data-absent-toggle]')?.getAttribute('aria-pressed') === 'true'
  row.classList.toggle('is-absent', absent)
  input.disabled = absent
  mount(
    row.querySelector('[data-grade-preview]'),
    examGradePreview(
      absent ? '' : input.value,
      absent,
      num(row.dataset.maxMarks) || 100,
      num(row.dataset.passMarks ?? 50),
    ),
  )
}
function toggleTranscriptAbsent(button) {
  button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'))
  updateTranscriptRow(button.closest('.transcript-row'))
}
function toggleExamStudent(enrollmentId) {
  ui.examExpanded[enrollmentId] = !ui.examExpanded[enrollmentId]
  renderCurrentView()
}
async function saveStudentMark(button) {
  const row = button.closest('.transcript-row')
  const enrollmentId = num(row.dataset.enrollmentId)
  const groupKey = row.dataset.groupKey
  const absent = row.querySelector('[data-absent-toggle]')?.getAttribute('aria-pressed') === 'true'
  const value = row.querySelector('[data-mark-input]').value
  if (!absent && value === '') {
    showToast('Enter a mark or tap Absent first.', 'error')
    return
  }
  const maxMarks = num(row.dataset.maxMarks) || 100
  if (!absent && (num(value) < 0 || num(value) > maxMarks)) {
    showToast(`Marks must be between 0 and ${maxMarks}.`, 'error')
    return
  }
  button.disabled = true
  try {
    await apiJson('/api/exams/student-mark', 'POST', {
      enrollmentId,
      componentModuleIds: groupKey
        .split(',')
        .map(num)
        .filter((v) => v > 0),
      marksObtained: absent ? 0 : num(value),
      isAbsent: absent,
      remarks: '',
    })
    examMarkDrafts.delete(markDraftKey(enrollmentId, groupKey))
    ui.examExpanded[enrollmentId] = true
    showToast(absent ? 'Marked absent.' : 'Mark saved and graded.', 'success')
    await reload(['exams', 'examResults', 'dashboard'])
    renderCurrentView()
  } catch (err) {
    button.disabled = false
    showToast(err.message, 'error')
  }
}
async function clearStudentMark(examId, resultId, enrollmentId) {
  if (!(await confirmAction('Clear Mark', 'Clear this mark? The exam goes back to Not yet.', 'Clear'))) return
  try {
    await apiJson(`/api/exams/${examId}/results/${resultId}`, 'DELETE')
    ui.examExpanded[enrollmentId] = true
    showToast('Mark cleared.', 'success')
    await reload(['exams', 'examResults', 'dashboard'])
    renderCurrentView()
  } catch (err) {
    showToast(err.message, 'error')
  }
}
function transcriptContent(enrollment, course) {
  const t = studentTranscript(enrollment, course)
  const enter = canEnterMarks()
  return (
    <div className="transcript">
      <div className="transcript-head" aria-hidden="true">
        <span>Exam</span>
        <span>Status</span>
        <span>Mark</span>
        <span>Grade</span>
        <span></span>
      </div>
      {t.rows.map(({ group, result }) => {
        const exam = result ? (state.exams || []).find((e) => num(e.id) === num(result.examId)) : null
        const maxMarks = num(exam?.maxMarks ?? result?.maxMarks) || 100
        const passMarks = num(exam?.passMarks ?? 50)
        const draft = examMarkDrafts.get(markDraftKey(enrollment.id, group.key))
        const absent = draft ? draft.isAbsent : !!result?.isAbsent
        const marksValue = draft ? draft.marks : result && !result.isAbsent ? num(result.marksObtained) : ''
        const status = absent
          ? badge('Absent', 'danger')
          : result
            ? badge('Done', 'success')
            : badge('Not yet', 'slate')
        return (
          <div
            className={`transcript-row${absent ? ' is-absent' : ''}`}
            data-enrollment-id={enrollment.id}
            data-group-key={group.key}
            data-max-marks={maxMarks}
            data-pass-marks={passMarks}
          >
            <span className="transcript-exam">
              <span className="font-semibold">{group.label}</span>
              {group.sub ? (
                <span className="block text-xs" style={{ color: 'var(--text-3)' }}>
                  {group.sub}
                </span>
              ) : (
                ''
              )}
              {result && exam ? (
                <span className="block text-xs" style={{ color: 'var(--text-3)' }}>
                  {fmtDate(exam.examDate)}
                </span>
              ) : (
                ''
              )}
            </span>
            <span className="transcript-status">{status}</span>
            {enter ? (
              <span className="transcript-entry">
                <span className="marks-input">
                  {numberInput(
                    `mark-${enrollment.id}-${group.key}`,
                    draft ? draft.marks : marksValue,
                    {
                      'data-mark-input': true,
                      min: '0',
                      max: maxMarks,
                      step: '0.01',
                      placeholder: 'Mark',
                      'aria-label': `Mark for ${group.label}`,
                      ...(absent ? { disabled: true } : {}),
                      onInput: (event) => {
                        updateTranscriptRow(event.currentTarget.closest('.transcript-row'))
                      },
                    },
                    { suffix: `/ ${maxMarks}` },
                  )}
                </span>
                <button
                  type="button"
                  className="absent-toggle"
                  data-absent-toggle
                  aria-pressed={absent}
                  onClick={(event) => {
                    toggleTranscriptAbsent(event.currentTarget)
                  }}
                >
                  Absent
                </button>
              </span>
            ) : (
              <span className="font-semibold nowrap">
                {result && !result.isAbsent ? `${num(result.marksObtained)} / ${maxMarks}` : '—'}
              </span>
            )}
            <span className="marks-grade" data-grade-preview>
              {result && !draft ? (
                <>
                  <strong>{result.grade}</strong>{' '}
                  <span className="text-xs" style={{ color: 'var(--text-3)' }}>
                    {num(result.percentage)}%
                  </span>{' '}
                  {result.isAbsent
                    ? ''
                    : badge(result.isPass ? 'Passed' : 'Failed', result.isPass ? 'success' : 'danger')}
                </>
              ) : (
                examGradePreview(absent ? '' : marksValue, absent, maxMarks, passMarks)
              )}
            </span>
            <span className="transcript-actions">
              {enter
                ? btn(
                    result ? 'Save' : 'Enter mark',
                    (event) => {
                      saveStudentMark(event.currentTarget)
                    },
                    result ? 'secondary' : 'dark',
                  )
                : ''}
              {result && isManager()
                ? rowActions([
                    {
                      label: 'Clear mark',
                      icon: 'fa-trash',
                      danger: true,
                      onClick: () => {
                        clearStudentMark(result.examId, result.resultId ?? result.id, enrollment.id)
                      },
                    },
                  ])
                : ''}
            </span>
          </div>
        )
      })}
    </div>
  )
}
function renderExams() {
  const tab = ui.examTab === 'basic' ? 'basic' : 'diploma'
  const course = examTabCourse(tab)
  const term = ui.examSearch.toLowerCase()
  const enrollments = course
    ? (state.enrollments || []).filter(
        (en) => num(en.courseId) === num(course.id) && ['Active', 'Completed'].includes(en.status),
      )
    : []
  const timeOptions = [
    ...new Set(
      enrollments.map((en) => enrollmentTimeLabel(en) || enrollmentSectionLabel(en) || '').filter(Boolean),
    ),
  ].sort()
  const rows = enrollments
    .filter((en) => {
      const student = (state.students || []).find((s) => s.id === en.studentId)
      const time = enrollmentTimeLabel(en) || enrollmentSectionLabel(en) || ''
      return (
        (!ui.examBatch || String(en.intakeId) === String(ui.examBatch)) &&
        (!ui.examTime || time === ui.examTime) &&
        (!term ||
          [
            en.studentName,
            student?.fullName,
            en.studentCode,
            student?.studentId,
            en.studentPhone,
            student?.phone,
            en.intakeName,
            en.branchName,
            time,
          ]
            .join(' ')
            .toLowerCase()
            .includes(term))
      )
    })
    .sort((a, b) => String(a.studentName || '').localeCompare(String(b.studentName || '')))
  const tabBtn = (key, label) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === key}
      className={`exam-tab${tab === key ? ' is-active' : ''}`}
      onClick={() => {
        ui.examTab = key
        renderCurrentView()
      }}
    >
      {label}
    </button>
  )
  return (
    <>
      {pageHeader('Exams & Grading', 'Every student has his exam list — open a student and enter his marks')}
      {
        <>
          <div className="exam-tabs" role="tablist" aria-label="Course">
            {tabBtn('diploma', 'Diploma in ICT')}
            {tabBtn('basic', 'Basic Computer Application')}
          </div>
          <div className="toolbar">
            {searchBox(
              ui.examSearch,
              (event) => {
                ui.examSearch = event.currentTarget.value
                renderCurrentViewKeepFocus(event.currentTarget)
              },
              'Search name, ID or phone…',
            )}
            <Filters name="exams" active={[ui.examBatch, ui.examTime].filter(Boolean).length}>
              {filterControl(
                'examBatch',
                'Batch',
                ui.examBatch,
                [['', 'All batches'], ...(state.intakes || []).map((i) => [i.id, titleCase(i.name)])],
                (event) => {
                  ui.examBatch = event.currentTarget.value
                  renderCurrentView()
                },
              )}
              {timeOptions.length
                ? filterControl(
                    'examTime',
                    'Class time',
                    ui.examTime,
                    [['', 'All class times'], ...timeOptions.map((t) => [t, t])],
                    (event) => {
                      ui.examTime = event.currentTarget.value
                      renderCurrentView()
                    },
                  )
                : ''}
            </Filters>
            <span className="text-sm" style={{ color: 'var(--text-2)' }}>
              {rows.length} of {plural(enrollments.length, 'student')}
            </span>
          </div>
          {!course ? (
            emptyState(
              'fa-file-check',
              'Course not found',
              'This course is not set up yet, so there are no student exams to show.',
            )
          ) : rows.length ? (
            <div className="exam-students">
              {rows.map((en) => {
                const student = (state.students || []).find((s) => s.id === en.studentId)
                const name = en.studentName || student?.fullName || 'Student'
                const t = studentTranscript(en, course)
                const open = !!ui.examExpanded[en.id]
                const meta = [
                  en.studentCode || student?.studentId,
                  en.intakeName,
                  enrollmentTimeLabel(en) || enrollmentSectionLabel(en),
                  en.branchName || student?.branchName,
                ]
                  .filter(Boolean)
                  .join(' · ')
                const pct = t.total ? Math.round((t.doneCount / t.total) * 100) : 0
                return (
                  <section className="card exam-student">
                    <button
                      type="button"
                      className="exam-student-head"
                      aria-expanded={open}
                      onClick={() => {
                        toggleExamStudent(en.id)
                      }}
                    >
                      <span className="avatar" aria-hidden="true">
                        {initials(name)}
                      </span>
                      <span className="exam-student-who">
                        <span className="exam-student-name-line">
                          <span className="font-semibold exam-student-name">{titleCase(name)}</span>
                          <span className="exam-done-badge">
                            {t.doneCount}/{t.total} done
                          </span>
                        </span>
                        <span className="exam-student-meta text-xs" style={{ color: 'var(--text-3)' }}>
                          {meta}
                        </span>
                      </span>
                      <span className="exam-progress" aria-label={`${t.doneCount} of ${t.total} exams done`}>
                        {t.absentCount ? (
                          <span className="block text-xs" style={{ color: 'var(--danger)' }}>
                            {t.absentCount} absent
                          </span>
                        ) : (
                          ''
                        )}
                        <span className="progress block">
                          <span
                            style={{
                              display: 'block',
                              height: '100%',
                              width: `${pct}%`,
                              background: 'var(--brand)',
                            }}
                          ></span>
                        </span>
                      </span>
                      <span className="exam-average nowrap">
                        {t.average === null ? (
                          <span style={{ color: 'var(--text-3)' }}>No marks yet</span>
                        ) : (
                          <>
                            <strong>{t.average.toFixed(0)}%</strong>{' '}
                            <span className="text-xs" style={{ color: 'var(--text-3)' }}>
                              average
                            </span>
                          </>
                        )}
                      </span>
                      <i
                        className={`exam-chevron fa-solid fa-chevron-${open ? 'up' : 'down'}`}
                        aria-hidden="true"
                      ></i>
                    </button>
                    {open ? transcriptContent(en, course) : ''}
                  </section>
                )
              })}
            </div>
          ) : (
            emptyState(
              'fa-graduation-cap',
              'No students here yet',
              `No ${tab === 'basic' ? 'Basic Computer Application' : 'Diploma in ICT'} students match. Register students in this course and their exam lists appear here automatically.`,
            )
          )}
        </>
      }
    </>
  )
}
