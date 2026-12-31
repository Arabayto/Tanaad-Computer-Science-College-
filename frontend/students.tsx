import { Filters } from './filters'
import { state, ui } from './store'
import { todayInput, num, titleCase, money, plural, skeletonRows, errorState, emptyState } from './format'
import { refreshStudents, onStudentSearch, serverPager, goStudentPage } from './pagination'
import {
  studentHasTime,
  enrollmentTimeLabel,
  courseComponentFilterLabel,
  courseComponentFilterOptions,
  monthFilterOptions,
  batchComboOptions,
  timeSlotComboOptions,
} from './options'
import { stageInfo, stageText } from './fees'
import { branchNameById, formatFeeMonth, isManager } from './session'
import { filterControl, searchBox, btn, primaryBtn, filterChips } from './actions'
import { comboInput } from './combobox'
import { setIntakeScope, renderCurrentView } from './navigation'
import { canBulkUpload, openBulkUpload } from './importStudents'
import { openStudentForm, deleteStudent } from './registration'
import { checkboxInput, field } from './fields'
import {
  selectAllEnrollments,
  refreshBulkSections,
  bulkSectionOptions,
  bulkMoveEnrollments,
  toggleEnrollmentCheck,
} from './batch'
import { bulkAssignTime, selectNoTimeEnrollments } from './enrollments'
import { studentDirectory } from './components'
import { FeatureHead } from './records'
import { ChevronDown, ListChecks } from 'lucide-react'
import { viewStudent, openTransferBranch } from './profiles'
export { renderStudents, renderCurrentViewKeepFocus }

function primaryEnrollmentForStudent(student) {
  const list = (state.enrollments || []).filter((e) => e.studentId === student.id)
  return list.find((e) => e.status === 'Active') || list[0] || null
}
function setStudentMonthStatus(value) {
  ui.studentMonthStatus = value
  if (value && !ui.studentMonth) ui.studentMonth = todayInput().slice(0, 7)
  refreshStudents()
}
function directoryStudent(s) {
  const e = primaryEnrollmentForStudent(s)
  const courseName = s.latestCourse || e?.courseName || ''
  const moduleName = s.moduleName || e?.moduleName || ''
  const hasTime = studentHasTime(s, e)
  const timeSection = hasTime ? s.classTimeLabel || enrollmentTimeLabel(e) : ''
  const info = stageInfo(e || s, e?.courseId, e ? e.totalPaid : s.totalFeesPaid)
  const paid = num(e ? e.totalPaid : s.totalFeesPaid)
  const pct = info?.totalStages ? Math.round((num(info.paidStages) / num(info.totalStages)) * 100) : 0
  const dueNow = num(e?.dueNowAmount ?? s.dueNowAmount)
  return {
    id: s.id,
    name: titleCase(s.fullName),
    identity: [s.studentId, s.gender].filter(Boolean).join(' · '),
    phone: s.phone || '—',
    course: [titleCase(courseName), moduleName].filter(Boolean).join(' · ') || '—',
    schedule: [titleCase(s.latestIntake || e?.intakeName), timeSection].filter(Boolean).join(' · '),
    branch: titleCase(s.branchName || branchNameById(s.branchId) || '—'),
    noTime: !!e && !hasTime,
    paid: money(paid),
    progress: pct,
    stage: info && (info.label || info.due !== null) ? stageText(info) : '',
    due: dueNow > 0 ? money(dueNow) + ' due now' : e?.allStagesPaid ? 'All stages paid' : 'Up to date',
    overdue: dueNow > 0,
    status: s.status,
    payment: s.paymentStatus,
    enrollment: e?.id,
    selected: !!(e && ui.enrollmentChecked[e.id]),
  }
}

function renderStudents() {
  const intakeName = (state.intakes || []).find((i) => String(i.id) === String(ui.studentIntake))?.name || ''
  const courseNameFilter = courseComponentFilterLabel(ui.studentCourse)
  // Rows are the current server page, already filtered server-side
  // (search/status/course/component/intake/branch/payment status/
  // fee month). Bulk select-all covers this page only.
  const rows = state.studentPage.data || []
  ui.visibleEnrollmentIds = rows.map((s) => primaryEnrollmentForStudent(s)?.id).filter(Boolean)
  ui.visibleNoTimeEnrollmentIds = rows
    .filter((s) => {
      const e = primaryEnrollmentForStudent(s)
      return e && !studentHasTime(s, e)
    })
    .map((s) => primaryEnrollmentForStudent(s).id)
  const filterSelect = (label, value, options, onChange) =>
    filterControl('filter' + label.replace(/\s/g, ''), label, value, options, onChange)
  return (
    <div className="feature-workspace students-workspace">
      <FeatureHead title="Student directory">
        {canBulkUpload() && btn('Bulk upload', () => openBulkUpload(), 'secondary', 'fa-file-arrow-up')}
        {primaryBtn('Register student', () => openStudentForm(), 'fa-user-plus')}
      </FeatureHead>
      <div className="card record-panel">
        <div className="toolbar directory-toolbar record-toolbar">
          {searchBox(
            ui.studentSearch,
            (event) => {
              onStudentSearch(event.currentTarget)
            },
            'Search name, ID or phone…',
          )}
          <Filters
            name="students"
            active={
              [
                ui.studentStatus,
                ui.studentCourse,
                ui.studentMonth,
                ui.studentMonthStatus,
                ui.studentIntake,
                ui.studentPayment,
                ui.studentBranch,
              ].filter(Boolean).length
            }
          >
            {filterSelect(
              'Status',
              ui.studentStatus,
              [['', 'Status'], ...['Active', 'Inactive', 'Suspended', 'Completed'].map((x) => [x, x])],
              (event) => {
                ui.studentStatus = event.currentTarget.value
                refreshStudents()
              },
            )}
            <div className="fk-toolbar-control" style={{ minWidth: '220px' }}>
              {comboInput(
                'studentCourseFilter',
                courseComponentFilterOptions('All courses & components'),
                ui.studentCourse,
                {
                  placeholder: 'Course / component',
                  forceCombo: true,
                  onChange: (event) => {
                    ui.studentCourse = event.currentTarget.value
                    refreshStudents()
                  },
                },
              )}
            </div>
            <div className="fk-toolbar-control">
              {comboInput('studentMonthFilter', monthFilterOptions('All months'), ui.studentMonth, {
                placeholder: 'Month',
                onChange: (event) => {
                  ui.studentMonth = event.currentTarget.value
                  refreshStudents()
                },
              })}
            </div>
            {filterSelect(
              'Month status',
              ui.studentMonthStatus,
              [
                ['', 'Paid / missing'],
                ['paid', 'Paid that month'],
                ['missing', 'Missing that month'],
              ],
              (event) => {
                setStudentMonthStatus(event.currentTarget.value)
              },
            )}
            {filterSelect(
              'Intake',
              ui.studentIntake,
              [['', 'Intake'], ...state.intakes.map((i) => [i.id, titleCase(i.name)])],
              (event) => {
                setIntakeScope(event.currentTarget.value)
              },
            )}
            {filterSelect(
              'Payment status',
              ui.studentPayment,
              [['', 'Payment'], ...['Paid', 'Partial', 'Unpaid', 'Overdue'].map((x) => [x, x])],
              (event) => {
                ui.studentPayment = event.currentTarget.value
                refreshStudents()
              },
            )}
            {filterSelect(
              'Branch',
              ui.studentBranch,
              [['', 'Branch'], ...(state.branches || []).map((b) => [b.id, titleCase(b.name)])],
              (event) => {
                ui.studentBranch = event.currentTarget.value
                refreshStudents()
              },
            )}
          </Filters>
          <span className="text-sm" style={{ color: 'var(--text-2)' }}>
            {plural(state.studentPage.total, 'student')}
            {state.studentPage.loading || !state.studentPage.loaded ? ' · Loading…' : ''}
          </span>
        </div>
        {filterChips([
          {
            label: 'Status',
            value: ui.studentStatus,
            clear: () => {
              ui.studentStatus = ''
              refreshStudents()
            },
          },
          {
            label: 'Course',
            value: courseNameFilter,
            clear: () => {
              ui.studentCourse = ''
              refreshStudents()
            },
          },
          {
            label: 'Month',
            value: ui.studentMonth
              ? formatFeeMonth(ui.studentMonth) + (ui.studentMonthStatus ? ' · ' + ui.studentMonthStatus : '')
              : '',
            clear: () => {
              ui.studentMonth = ''
              ui.studentMonthStatus = ''
              refreshStudents()
            },
          },
          {
            label: 'Intake',
            value: intakeName,
            clear: () => {
              setIntakeScope('')
            },
          },
          {
            label: 'Payment',
            value: ui.studentPayment,
            clear: () => {
              ui.studentPayment = ''
              refreshStudents()
            },
          },
          {
            label: 'Branch',
            value: branchNameById(ui.studentBranch),
            clear: () => {
              ui.studentBranch = ''
              refreshStudents()
            },
          },
        ])}
        <details className="student-selection">
          <summary>
            <ListChecks size={17} aria-hidden="true" />
            Bulk actions
            <span id="selection-summary">{Object.keys(ui.enrollmentChecked).length} selected</span>
            <ChevronDown size={16} aria-hidden="true" className="student-selection-chevron" />
          </summary>
          <div className="flex flex-wrap items-end gap-3 mt-4">
            <label className="flex items-center gap-2 text-sm font-semibold" style={{ minHeight: '40px' }}>
              {checkboxInput({
                onChange: (event) => {
                  selectAllEnrollments(event.currentTarget.checked)
                },
                'aria-label': 'Select all students',
              })}
              Select all{' '}
              <span id="bulk-count" style={{ color: 'var(--text-3)' }}>
                {Object.keys(ui.enrollmentChecked).length} selected
              </span>
            </label>
            <div className="flex-1" style={{ minWidth: '200px' }}>
              {field(
                'Move selected to batch',
                comboInput('bulkTargetIntake', batchComboOptions(state.intakes), ui.bulkTargetIntake, {
                  placeholder: 'Select target batch',
                  onChange: (event) => {
                    refreshBulkSections(event.currentTarget)
                  },
                }),
              )}
            </div>
            <div className="flex-1" style={{ minWidth: '220px' }}>
              {field(
                'Target section',
                <span id="bulk-section-wrap">
                  {bulkSectionOptions(ui.bulkTargetIntake, ui.bulkTargetSection)}
                </span>,
              )}
            </div>
            {btn(
              'Move selected',
              () => {
                bulkMoveEnrollments()
              },
              'secondary',
              'fa-arrow-right-arrow-left',
            )}
          </div>
          <div className="flex flex-wrap items-end gap-3 mt-4">
            <div className="flex-1" style={{ minWidth: '200px' }}>
              {field(
                'Assign class time to selected',
                comboInput('bulkAssignTimeSlotId', timeSlotComboOptions(), ui.bulkAssignTimeSlotId, {
                  placeholder: 'Select class time',
                  onChange: (event) => {
                    ui.bulkAssignTimeSlotId = event.currentTarget.value
                  },
                }),
              )}
            </div>
            {btn(
              'Assign time',
              () => {
                bulkAssignTime()
              },
              'secondary',
              'fa-clock',
            )}
            {ui.visibleNoTimeEnrollmentIds.length
              ? btn(
                  `Select ${ui.visibleNoTimeEnrollmentIds.length} with no time`,
                  () => {
                    selectNoTimeEnrollments()
                  },
                  'secondary',
                )
              : ''}
          </div>
          <p className="text-xs mt-3" style={{ color: 'var(--text-3)' }}>
            Payment history, stage balances and unpaid months move with each student. Students with no time
            assigned do not appear in Attendance.
          </p>
        </details>
        {!state.studentPage.loaded && !rows.length
          ? skeletonRows(5)
          : state.studentPage.error && !rows.length
            ? errorState(state.studentPage.error, () => {
                state.studentPage.loaded = false
                renderCurrentView()
              })
            : rows.length
              ? studentDirectory(rows.map(directoryStudent), {
                  view: viewStudent,
                  edit: openStudentForm,
                  transfer: openTransferBranch,
                  remove: isManager() ? deleteStudent : undefined,
                  select: toggleEnrollmentCheck,
                })
              : emptyState(
                  'fa-graduation-cap',
                  'No students found',
                  'Register the first student or clear the filters.',
                  <div className="mt-4">
                    {primaryBtn(
                      'Register student',
                      () => {
                        openStudentForm()
                      },
                      'fa-user-plus',
                    )}
                  </div>,
                )}
        {serverPager(state.studentPage, 'student', goStudentPage)}
      </div>
    </div>
  )
}
function renderCurrentViewKeepFocus(input) {
  const pos = input.selectionStart
  const placeholder = input.placeholder
  renderCurrentView()
  const inputs = [...document.querySelectorAll('#main-view input')]
  const next = inputs.find((i) => (i as HTMLInputElement).placeholder === placeholder) || inputs[0]
  if (next) {
    ;(next as HTMLElement).focus({ preventScroll: true })
    try {
      ;(next as HTMLInputElement).setSelectionRange(pos, pos)
    } catch {
      /* non-text input */
    }
  }
}
