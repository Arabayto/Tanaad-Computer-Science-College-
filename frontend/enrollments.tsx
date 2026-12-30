import { ui, reload, state } from './store'
import { updateBulkCount } from './batch'
import { showToast } from './notifications'
import { num, todayInput } from './format'
import { apiJson } from './session'
import { renderCurrentView } from './navigation'
import { viewStudent } from './profiles'
import {
  refreshCourseModules,
  refreshFirstPayment,
  refreshStudentSectionInfo,
  moduleField,
  studentTimeField,
  firstPaymentFields,
  refreshFirstPaymentSummary,
  recordFirstPayment,
} from './registration'
import { ensureStudentCached } from './pagination'
import { openModal, modalShell, closeModal } from './dialogs'
import { formSection, field, optionTiles, numberInput } from './fields'
import { comboInput } from './combobox'
import { studentComboOptions, courseComboOptions, batchComboOptions } from './options'
import { dateInput } from './dates'
import { formButtons, submitForm } from './forms'
export { bulkAssignTime, selectNoTimeEnrollments, openEnrollmentForm, assignTimeToEnrollment }

// Backend: POST /api/enrollments/{id}/assign-time { timeSlotId, moduleId? }
//          POST /api/enrollments/bulk-assign-time { enrollmentIds, timeSlotId }
// Assigning a time puts the student into the matching class section
// (course + component + batch + branch + time), which is what makes
// them appear in Class Sections and Attendance.
function selectNoTimeEnrollments() {
  ;(ui.visibleNoTimeEnrollmentIds || []).forEach((id) => {
    ui.enrollmentChecked[id] = true
  })
  document.querySelectorAll('[data-enrollment-check]').forEach((cb) => {
    if (ui.enrollmentChecked[(cb as HTMLElement).dataset.enrollment]) (cb as HTMLInputElement).checked = true
  })
  updateBulkCount()
  showToast(
    `${(ui.visibleNoTimeEnrollmentIds || []).length} student(s) with no time selected. Now pick a time and press Assign time.`,
    'info',
  )
}
async function assignTimeRequest(enrollmentId, timeSlotId, moduleId) {
  const body: { timeSlotId: number; moduleId?: number } = { timeSlotId: num(timeSlotId) }
  if (moduleId) body.moduleId = num(moduleId)
  return apiJson(`/api/enrollments/${num(enrollmentId)}/assign-time`, 'POST', body)
}
async function assignTimeToEnrollment(enrollmentId, studentId, moduleId) {
  const timeSlotId = ui.profileAssignTime[enrollmentId]
  if (!timeSlotId) {
    showToast('Pick a class time first — type to search, then choose one.', 'error')
    return
  }
  try {
    const result = await assignTimeRequest(enrollmentId, timeSlotId, moduleId)
    showToast(result?.message || 'Class time assigned. The student is now in that class section.', 'success')
    await reload(['enrollments', 'students', 'sections', 'dashboard'])
    renderCurrentView()
    if (studentId) await viewStudent(studentId) // refresh the open profile
  } catch (err) {
    showToast(err.message, 'error')
  }
}
async function bulkAssignTime() {
  const enrollmentIds = Object.keys(ui.enrollmentChecked).map(num).filter(Boolean)
  if (!enrollmentIds.length) {
    showToast('Tick at least one student first.', 'error')
    return
  }
  if (!ui.bulkAssignTimeSlotId) {
    showToast('Pick a class time first — type to search, then choose one.', 'error')
    return
  }
  const timeSlotId = num(ui.bulkAssignTimeSlotId)
  try {
    let message = ''
    try {
      const result = await apiJson('/api/enrollments/bulk-assign-time', 'POST', { enrollmentIds, timeSlotId })
      message = result?.message || ''
    } catch (err) {
      // Older backend without the bulk endpoint: assign one by one.
      if (err.status !== 404 && !/404|not found/i.test(err.message || '')) throw err
      const failures: any[] = []
      for (const id of enrollmentIds) {
        const enrollment = (state.enrollments || []).find((e) => e.id === id)
        try {
          await assignTimeRequest(id, timeSlotId, enrollment?.moduleId)
        } catch (oneErr) {
          failures.push(oneErr.message)
        }
      }
      if (failures.length === enrollmentIds.length) throw new Error(failures[0])
      message = failures.length
        ? `Time assigned to ${enrollmentIds.length - failures.length} of ${enrollmentIds.length} student(s). ${failures.length} failed: ${failures[0]}`
        : ''
    }
    ui.enrollmentChecked = {}
    await reload(['enrollments', 'students', 'sections', 'dashboard'])
    renderCurrentView()
    showToast(
      message ||
        `Class time assigned to ${enrollmentIds.length} student(s). They now appear in that class section and in Attendance.`,
      'success',
    )
  } catch (err) {
    showToast(err.message, 'error')
  }
}

function refreshEnrollmentCourse(form) {
  refreshCourseModules(form, 'enrollment-module-wrap')
  refreshFirstPayment(form)
  refreshStudentSectionInfo(form)
}
function openEnrollmentForm(preset: Record<string, any> = {}) {
  const existing = preset.enrollmentId ? state.enrollments.find((e) => e.id === preset.enrollmentId) : null
  const studentId = existing?.studentId || preset.studentId || ''
  if (studentId && !(state.students || []).some((x) => x.id === num(studentId))) {
    ensureStudentCached(studentId)
      .then((student) => {
        if (student) openEnrollmentForm(preset)
      })
      .catch((err) => showToast(err.message, 'error'))
    return
  }
  const courseId = existing?.courseId || preset.courseId || ''
  const intakeId = existing?.intakeId || preset.intakeId || ''
  const course = state.courses.find((c) => c.id === num(courseId))
  const students = state.students.filter((s) => s.status === 'Active' || s.id === num(studentId))
  openModal(
    modalShell(
      existing ? 'Edit Study Details' : 'Enroll in Course',
      <form
        noValidate
        onSubmit={(event) =>
          submitForm(event, async (fd) => {
            const student = state.students.find((s) => s.id === num(fd.get('studentId')))
            const startDate = fd.get('startDate') || todayInput()
            const timeSlotId = fd.get('timeSlotId') ? num(fd.get('timeSlotId')) : null
            const body = {
              studentId: num(fd.get('studentId')),
              courseId: num(fd.get('courseId')),
              intakeId: num(fd.get('intakeId')),
              moduleId: fd.get('moduleId') ? num(fd.get('moduleId')) : null,
              timeSlotId,
              branchId: student?.branchId ?? existing?.branchId ?? null,
              // With a time chosen the backend finds or creates the matching section;
              // without one, keep any section already assigned when editing.
              primarySectionId: timeSlotId ? null : (existing?.primarySectionId ?? null),
              scheduleType: fd.get('scheduleType'),
              status: existing?.status || 'Active',
              startDate,
              expectedEndDate: existing?.expectedEndDate || startDate,
              // No tuition/certificate sent: backend derives stage fees.
              discount: num(fd.get('discount')),
            }
            if (existing) {
              await apiJson(`/api/enrollments/${existing.id}`, 'PUT', body)
              closeModal()
              showToast('Study details updated.', 'success')
            } else {
              const enrolled = await apiJson('/api/enrollments', 'POST', body)
              const enrollmentId = enrolled?.enrollmentId ?? enrolled?.enrollment?.id ?? enrolled?.id
              try {
                await recordFirstPayment(body.studentId, enrollmentId, fd)
                closeModal()
                showToast('Student enrolled.', 'success')
              } catch (payErr) {
                closeModal()
                showToast(`Enrollment created, but first payment failed: ${payErr.message}`, 'error')
              }
            }
            await reload(['enrollments', 'students', 'sections', 'dashboard', 'payments'])
            renderCurrentView()
          })
        }
        id="enrollment-form"
        className="fk-form-grid"
      >
        {formSection('Student')}
        <div className="fk-span-2">
          {field(
            'Student *',
            comboInput('studentId', studentComboOptions(students), studentId, {
              placeholder: 'Select student',
              required: true,
              forceCombo: true,
            }),
            '',
            { prefilled: !!preset.studentId },
          )}
        </div>
        {formSection('Course & time')}
        {field(
          'Course *',
          comboInput(
            'courseId',
            courseComboOptions(
              state.courses.filter((c) => c.isActive || c.id === num(courseId)),
              true,
            ),
            courseId,
            {
              placeholder: 'Select course',
              required: true,
              onChange: (event) => {
                refreshEnrollmentCourse(event.currentTarget.form)
              },
            },
          ),
          '',
          { prefilled: !!preset.courseId },
        )}
        <div id="enrollment-module-wrap" className="contents">
          {moduleField(courseId, existing?.moduleId || '', (event) => {
            refreshStudentSectionInfo(event.currentTarget.form)
          })}
        </div>
        {field(
          'Batch *',
          comboInput('intakeId', batchComboOptions(state.intakes), intakeId, {
            placeholder: 'Select batch',
            required: true,
            onChange: (event) => {
              refreshStudentSectionInfo(event.currentTarget.form)
            },
          }),
          '',
          { prefilled: !!preset.intakeId },
        )}
        {studentTimeField(existing?.timeSlotId || '')}
        <div className="fk-span-2">
          {field(
            'Schedule type',
            optionTiles(
              'scheduleType',
              [
                { value: 'Normal', label: 'Normal', description: 'Sat–Wed', icon: 'fa-calendar-days' },
                { value: 'Weekend', label: 'Weekend', description: 'Thu–Fri', icon: 'fa-calendar-week' },
              ],
              existing?.scheduleType || (course?.defaultScheduleType === 'Weekend' ? 'Weekend' : 'Normal'),
              {},
              { ariaLabel: 'Schedule type' },
            ),
          )}
        </div>
        {field('Start date', dateInput('startDate', existing?.startDate || todayInput()))}
        {formSection('Payment')}
        {existing
          ? field(
              'Discount',
              numberInput('discount', existing?.discount ?? 0, { min: '0', step: '0.01' }, { prefix: '$' }),
            )
          : firstPaymentFields(courseId)}
        {formButtons(existing ? 'Save Changes' : 'Enroll Student')}
      </form>,
    ),
    'lg',
  )
  refreshStudentSectionInfo(document.getElementById('enrollment-form'))
  refreshFirstPaymentSummary(document.getElementById('enrollment-form'))
}
