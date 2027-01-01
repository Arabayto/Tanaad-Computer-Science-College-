import { dateInput } from './dates'
import { state, reload } from './store'
import { num, money, todayInput } from './format'
import { mount } from './runtime'
import {
  field,
  numberInput,
  paymentMethodTiles,
  selectInput,
  hiddenInput,
  formSection,
  textInput,
  segmentedInput,
} from './fields'
import { apiJson, branchNameById, currentUser, isAllBranches, branchOptions } from './session'
import { comboInput } from './combobox'
import {
  moduleComboOptions,
  timeSlotComboOptions,
  slotLabel,
  courseComboOptions,
  batchComboOptions,
} from './options'
import { ensureStudentCached } from './pagination'
import { showToast } from './notifications'
import { openModal, modalShell, closeModal } from './dialogs'
import { formButtons, submitForm, confirmAction } from './forms'
import { renderCurrentView } from './navigation'
export {
  feeStructureFor,
  openStudentForm,
  deleteStudent,
  refreshCourseModules,
  refreshFirstPayment,
  refreshStudentSectionInfo,
  moduleField,
  studentTimeField,
  firstPaymentFields,
  refreshFirstPaymentSummary,
  recordFirstPayment,
}

// First payment = first fee-structure item (Basic: Month 1 = $10), else course fee.
const FIRST_PAYMENT_METHODS = ['Cash', 'Zaad', 'E-Dahab', 'Bank Transfer', 'Card']
function feeStructureFor(courseId) {
  return state.feeStructures.find((f) => f.courseId === num(courseId)) || null
}
function firstPaymentDefault(courseId) {
  const course = state.courses.find((c) => c.id === num(courseId))
  const items = [...(feeStructureFor(courseId)?.items || [])].sort(
    (a, b) => num(a.sequenceOrder) - num(b.sequenceOrder),
  )
  return items.length ? num(items[0].amount) : num(course?.defaultFee ?? 0)
}
function firstPaymentSummaryContent(form) {
  const courseId = form?.querySelector('[name="courseId"]')?.value
  if (!courseId) return 'Choose a course to see the first stage fee.'
  const fee = firstPaymentDefault(courseId)
  const discount = num(form.querySelector('[name="discount"]')?.value)
  const payment = num(form.querySelector('[name="firstPayment"]')?.value)
  return (
    <>
      {
        <>
          First stage <strong>{money(fee)}</strong> − Discount <strong>{money(discount)}</strong>
        </>
      }
      {
        <>
          {' '}
          − First payment <strong>{money(payment)}</strong> = First-stage balance{' '}
          <strong>{money(fee - discount - payment)}</strong>
        </>
      }
    </>
  )
}
function refreshFirstPaymentSummary(form) {
  const box = form?.querySelector('#first-payment-summary')
  if (box) mount(box, firstPaymentSummaryContent(form))
}
function firstPaymentFields(courseId) {
  return (
    <>
      {field(
        'First payment',
        numberInput(
          'firstPayment',
          courseId ? firstPaymentDefault(courseId) : '',
          {
            min: '0',
            step: '0.01',
            onInput: (event) => {
              refreshFirstPaymentSummary(event.currentTarget.form)
            },
          },
          { prefix: '$' },
        ),
      )}
      <div className="fk-span-2">
        {field('Method', paymentMethodTiles('paymentMethod', FIRST_PAYMENT_METHODS, 'Cash'))}
      </div>
      {field(
        'Discount',
        numberInput(
          'discount',
          0,
          {
            min: '0',
            step: '0.01',
            onInput: (event) => {
              refreshFirstPaymentSummary(event.currentTarget.form)
            },
          },
          { prefix: '$' },
        ),
      )}
      <div className="fk-summary fk-span-2" id="first-payment-summary">
        Choose a course to see the first stage fee.
      </div>
    </>
  )
}
async function recordFirstPayment(studentId, enrollmentId, fd) {
  const amount = num(fd.get('firstPayment'))
  if (!(amount > 0)) return
  await apiJson('/api/payments', 'POST', {
    studentId: num(studentId),
    enrollmentId: num(enrollmentId),
    amount,
    paymentMethod: fd.get('paymentMethod') || 'Cash',
    idempotencyKey: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random(),
  })
}
function refreshFirstPayment(form) {
  const input = form.querySelector('[name="firstPayment"]')
  if (input) input.value = firstPaymentDefault(form.querySelector('[name="courseId"]').value)
  refreshFirstPaymentSummary(form)
}
function moduleField(courseId, selectedModuleId: string | number = '', onChange: any = undefined) {
  const course = state.courses.find((c) => c.id === num(courseId))
  if (!courseId) {
    return field(
      'Component',
      selectInput('moduleId', [], '', { disabled: true }, { placeholder: 'Select component' }),
      'Choose a course first',
    )
  }
  if (!course?.modules?.length) return ''
  return field(
    'Component *',
    comboInput('moduleId', moduleComboOptions(course), selectedModuleId, {
      placeholder: 'Select component',
      required: true,
      onChange,
    }),
  )
}
function studentTimeField(
  selected: string | number = '',
  onChange: any = (event) => {
    refreshStudentSectionInfo(event.currentTarget.form)
  },
) {
  const options = timeSlotComboOptions()
  if (!options.length) {
    return field(
      'Class time',
      <>
        <p className="text-sm" style={{ color: 'var(--text-2)', padding: '10px 0' }}>
          No time slots yet — add them in Rooms &amp; Faculty.
        </p>
        {hiddenInput('timeSlotId', '')}
      </>,
    )
  }
  return (
    <div>
      {field(
        'Class time *',
        comboInput('timeSlotId', options, selected, {
          placeholder: 'Select class time',
          required: true,
          onChange,
        }),
      )}
      <div className="fk-info-row" id="student-section-info">
        <i className="fa-solid fa-circle-info" aria-hidden="true"></i>
        <span>Choose branch, course, batch and class time to see the class section.</span>
      </div>
    </div>
  )
}
function refreshStudentSectionInfo(form) {
  const box = form?.querySelector('#student-section-info span')
  if (!box) return
  const value = (name) => form.querySelector(`[name="${name}"]`)?.value || ''
  const branchId = value('branchId'),
    courseId = value('courseId'),
    intakeId = value('intakeId'),
    timeSlotId = value('timeSlotId'),
    moduleId = value('moduleId')
  const hasBranchField = !!form.querySelector('[name="branchId"]')
  if ((hasBranchField && !branchId) || !courseId || !intakeId || !timeSlotId) {
    box.textContent = 'Choose branch, course, batch and class time to see the class section.'
    return
  }
  const slot = (state.slots || []).find((t) => t.id === num(timeSlotId))
  const match = (state.sections || []).find(
    (sec) =>
      sec.courseId === num(courseId) &&
      sec.intakeId === num(intakeId) &&
      (!branchId || !sec.branchId || sec.branchId === num(branchId)) &&
      (!moduleId || !sec.moduleId || sec.moduleId === num(moduleId)) &&
      (sec.timeSlotId === num(timeSlotId) ||
        (sec.schedules || []).some((sc) => sc.timeSlotId === num(timeSlotId))),
  )
  if (!match) {
    box.textContent = 'A new section will be created for this course, batch, branch and time.'
    return
  }
  const enrolled = num(match.enrolledCount ?? match.studentCount)
  const parts = [
    `Class ${slotLabel(slot)}`,
    match.branchName || branchNameById(branchId),
    match.maxCapacity ? `${enrolled}/${num(match.maxCapacity)} seats` : `${enrolled} students`,
  ].filter(Boolean)
  box.textContent = parts.join(' - ')
}
function refreshCourseModules(form, wrapId) {
  const courseId = form.querySelector('[name="courseId"]').value
  const wrap = document.getElementById(wrapId)
  if (wrap)
    mount(
      wrap,
      moduleField(courseId, '', (event) => {
        refreshStudentSectionInfo(event.currentTarget.form)
      }),
    )
}
function refreshStudentCourse(form) {
  refreshCourseModules(form, 'student-module-wrap')
  refreshFirstPayment(form)
  refreshStudentSectionInfo(form)
}
function openStudentForm(studentId: number | null = null, preset: Record<string, any> = {}) {
  if (studentId && !(state.students || []).some((x) => x.id === studentId)) {
    ensureStudentCached(studentId)
      .then((student) => {
        if (student) openStudentForm(studentId, preset)
      })
      .catch((err) => showToast(err.message, 'error'))
    return
  }
  const s = studentId ? state.students.find((x) => x.id === studentId) : null
  const user = currentUser()
  const branchLocked = !!(user.branchId && !isAllBranches())
  const branchValue = s?.branchId ?? (branchLocked ? user.branchId : '')
  const courseId = preset.courseId || ''
  const sortedIntakes = [...state.intakes].sort(
    (a, b) => (b.registrationOpen ? 1 : 0) - (a.registrationOpen ? 1 : 0),
  )
  const intakeId = preset.intakeId || ''
  openModal(
    modalShell(
      s ? 'Edit Student' : 'Register Student',
      <form
        noValidate
        onSubmit={(event) =>
          submitForm(event, async (fd) => {
            const branchId = fd.get('branchId')
              ? num(fd.get('branchId'))
              : (s?.branchId ?? (currentUser().branchId ? num(currentUser().branchId) : null))
            if (!branchId) throw new Error('Branch is required.')
            const body = {
              fullName: fd.get('fullName').trim(),
              studentId: fd.get('studentId').trim() || null,
              gender: fd.get('gender'),
              status: s?.status || 'Active',
              phone: fd.get('phone').trim(),
              city: 'Hargeisa',
              photoUrl: s?.photoUrl || '',
              branchId,
            }
            if (s) {
              await apiJson(`/api/students/${s.id}`, 'PUT', body)
              closeModal()
              showToast('Student updated.', 'success')
              await reload(['students', 'dashboard'])
              renderCurrentView()
              return
            }
            const created = await apiJson('/api/students', 'POST', body)
            const newStudentId = created?.id ?? created?.student?.id
            const course = state.courses.find((c) => c.id === num(fd.get('courseId')))
            try {
              if (!newStudentId) throw new Error('Student was created but no student ID was returned.')
              const enrolled = await apiJson('/api/enrollments', 'POST', {
                studentId: num(newStudentId),
                courseId: num(fd.get('courseId')),
                intakeId: num(fd.get('intakeId')),
                moduleId: fd.get('moduleId') ? num(fd.get('moduleId')) : null,
                timeSlotId: fd.get('timeSlotId') ? num(fd.get('timeSlotId')) : null,
                branchId,
                primarySectionId: null, // backend finds or creates the section from course/component/batch/branch/time
                scheduleType: course?.defaultScheduleType === 'Weekend' ? 'Weekend' : 'Normal',
                startDate: fd.get('startDate'),
                expectedEndDate: fd.get('startDate'),
                // No tuition/certificate sent: backend derives the stage
                // schedule server-side (Diploma $15 stages, Basic months).
                discount: num(fd.get('discount')),
              })
              const enrollmentId = enrolled?.enrollmentId ?? enrolled?.enrollment?.id ?? enrolled?.id
              try {
                await recordFirstPayment(newStudentId, enrollmentId, fd)
              } catch (payErr) {
                closeModal()
                showToast(
                  `Student registered and enrolled, but first payment failed: ${payErr.message}`,
                  'error',
                )
                await reload(['students', 'enrollments', 'sections', 'dashboard', 'payments'])
                renderCurrentView()
                return
              }
              closeModal()
              showToast('Student registered and enrolled.', 'success')
            } catch (err) {
              closeModal()
              showToast(`Student registered, but enrollment failed: ${err.message}`, 'error')
            }
            await reload(['students', 'enrollments', 'sections', 'dashboard', 'payments'])
            renderCurrentView()
          })
        }
        id="student-form"
        className="fk-form-grid"
      >
        {formSection('Student')}
        {field(
          'Full name *',
          textInput('fullName', s?.fullName || '', {
            required: true,
            maxLength: 120,
            placeholder: 'Student full name',
          }),
        )}
        {field(
          'Student ID',
          textInput('studentId', s?.studentId || '', { maxLength: 30 }),
          'Auto-generated if blank',
        )}
        {field(
          'Gender',
          segmentedInput('gender', ['Male', 'Female'], s?.gender || 'Male', {}, { ariaLabel: 'Gender' }),
        )}
        {field(
          'Phone',
          textInput('phone', s?.phone || '', {
            maxLength: 30,
            inputMode: 'tel',
            placeholder: 'Phone number',
          }),
        )}
        {s ? (
          field(
            'Branch *',
            selectInput('branchId', branchOptions(null), branchValue, { required: true, disabled: true }),
            'Use Transfer Branch on the student profile to move branches.',
          )
        ) : (
          <>
            {formSection('Enrollment')}
            {field(
              'Branch *',
              selectInput(
                'branchId',
                branchOptions(null),
                branchValue,
                {
                  ...(branchLocked ? { required: true, disabled: true } : { required: true }),
                  onChange: (event) => {
                    refreshStudentSectionInfo(event.currentTarget.form)
                  },
                },
                { placeholder: 'Select branch', required: true },
              ),
              branchLocked ? 'Your branch.' : '',
              { prefilled: branchLocked },
            )}
            {field(
              'Course *',
              comboInput(
                'courseId',
                courseComboOptions(
                  state.courses.filter((c) => c.isActive),
                  true,
                ),
                courseId,
                {
                  placeholder: 'Select course',
                  required: true,
                  onChange: (event) => {
                    refreshStudentCourse(event.currentTarget.form)
                  },
                },
              ),
              '',
              { prefilled: !!preset.courseId },
            )}
            <div id="student-module-wrap" className="contents">
              {moduleField(courseId, '', (event) => {
                refreshStudentSectionInfo(event.currentTarget.form)
              })}
            </div>
            {field(
              'Batch *',
              comboInput('intakeId', batchComboOptions(sortedIntakes), intakeId, {
                placeholder: 'Select batch',
                required: true,
                onChange: (event) => {
                  refreshStudentSectionInfo(event.currentTarget.form)
                },
              }),
              '',
              { prefilled: !!preset.intakeId },
            )}
            {field(
              'Start date *',
              dateInput('startDate', todayInput(), { required: true }, { ariaLabel: 'Start date' }),
              'First day of study. This sets the first fee month.',
            )}
            {studentTimeField()}
            {formSection('Payment')}
            {firstPaymentFields(courseId)}
          </>
        )}
        {formButtons(s ? 'Save Changes' : 'Register & Enroll')}
      </form>,
    ),
    'lg',
  )
  if (!s) {
    const form = document.getElementById('student-form')
    refreshStudentSectionInfo(form)
    refreshFirstPaymentSummary(form)
  }
}

async function deleteStudent(studentId) {
  let s = state.students.find((x) => x.id === studentId)
  if (!s) {
    try {
      s = await ensureStudentCached(studentId)
    } catch (err) {
      showToast(err.message, 'error')
      return
    }
  }
  if (
    !(await confirmAction(
      'Delete student?',
      `This permanently deletes ${s?.fullName || 'this student'}. If they have enrollments, payments, results or certificates, set their status to Inactive instead.`,
      'Delete student',
    ))
  )
    return
  try {
    await apiJson(`/api/students/${studentId}`, 'DELETE')
    showToast('Student deleted.', 'success')
    await reload(['students', 'dashboard'])
    renderCurrentView()
  } catch (err) {
    showToast(err.message, 'error')
  }
}
