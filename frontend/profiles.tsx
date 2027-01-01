import { openModal, modalShell, closeModal } from './dialogs'
import { api, branchNameById, formatFeeMonth, branchOptions, apiJson } from './session'
import { showToast } from './notifications'
import {
  enrollmentHasTime,
  enrollmentTimeLabel,
  enrollmentSectionLabel,
  noTimeBadge,
  timeSlotComboOptions,
} from './options'
import { EnrollmentFeeMonths } from './feeMonths'
import { num, money, statusBadge, fmtDate, shortCourseLabel } from './format'
import { btn, rowActions } from './actions'
import { openEnrollmentForm, assignTimeToEnrollment } from './enrollments'
import { openPaymentForm, showReceiptModal } from './payments'
import { openStudentForm } from './registration'
import { tableWrap } from './tables'
import { ui, state, reload } from './store'
import { comboInput } from './combobox'
import { ensureStudentCached } from './pagination'
import { field, selectInput, textareaInput } from './fields'
import { formButtons, submitForm } from './forms'
import { renderCurrentView } from './navigation'
export { viewStudent, openTransferBranch }

async function viewStudent(studentId, showFees = false) {
  openModal(
    modalShell(
      'Student Profile',
      <p className="text-sm" style={{ color: 'var(--text-2)' }}>
        Loading profile…
      </p>,
    ),
    'lg',
  )
  let profile
  try {
    profile = await api(`/api/students/${studentId}/profile`)
  } catch (err) {
    showToast(err.message, 'error')
    closeModal()
    return
  }
  const s = profile.student || {}
  const enrollments = profile.enrollments || []
  const payments = enrollments.flatMap((e) =>
    (e.payments || []).map((p) => ({ ...p, courseName: p.courseName || e.courseName })),
  )
  const exams = profile.examResults || []
  const certificates = profile.certificates || []

  openModal(
    modalShell(
      `${s.fullName || 'Student'} · ${s.studentId || ''}`,
      <>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm mb-6">
          <p>
            <span className="font-bold text-slate-500">Student status:</span> {statusBadge(s.status)}
          </p>
          {[
            ['Gender', s.gender],
            ['Phone', s.phone],
            ['City', s.city],
            ['Registered', fmtDate(s.registrationDate)],
            ['Current branch', s.branchName || branchNameById(s.branchId)],
            ...(s.originalBranchName && s.originalBranchName !== s.branchName
              ? [['Original branch', s.originalBranchName]]
              : []),
          ].map(([label, value]) => (
            <p>
              <span className="font-bold text-slate-500">{label}:</span> {value || '—'}
            </p>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 mb-6">
          {btn(
            'Add course',
            () => {
              openEnrollmentForm({ studentId: s.id })
            },
            'secondary',
            'fa-user-check',
          )}
          {btn(
            'Record Payment',
            () => {
              openPaymentForm({ studentId: s.id })
            },
            'dark',
            'fa-dollar-sign',
          )}
          {btn('Edit Student', () => {
            openStudentForm(s.id)
          })}
          {btn(
            'Transfer Branch',
            () => {
              openTransferBranch(s.id)
            },
            'amber',
            'fa-arrow-right-arrow-left',
          )}
        </div>
        <section className="profile-fee-months" aria-labelledby="profile-fee-months-heading">
          <h3 id="profile-fee-months-heading" tabIndex={-1}>
            Monthly fees
          </h3>
          <p className="record-detail">
            Payments can cover a selected month or the oldest balance. Upcoming fees are excluded from due
            now.
          </p>
          {enrollments.length ? (
            enrollments.map((enrollment) => (
              <section className="profile-fee-course" key={enrollment.id}>
                <h4>
                  {shortCourseLabel(enrollment.courseName)} {statusBadge(enrollment.status)}
                </h4>
                {enrollment.intakeName && <p className="record-detail">{enrollment.intakeName}</p>}
                <EnrollmentFeeMonths months={enrollment.monthlyLedger?.months || []} />
                {num(enrollment.monthlyLedger?.unappliedCredit) > 0 && (
                  <p className="record-detail">
                    Unapplied credit: {money(enrollment.monthlyLedger.unappliedCredit)}. Review this
                    enrollment’s receipts.
                  </p>
                )}
              </section>
            ))
          ) : (
            <p className="record-detail">No course enrollments yet.</p>
          )}
        </section>
        <h4 className="font-semibold text-slate-900 mb-3">Course &amp; Time / Study Details</h4>
        {enrollments.length ? (
          tableWrap(
            ['Course / Component', 'Batch', 'Time / Section', 'Status', ''],
            enrollments.map((e) => {
              const hasTime = enrollmentHasTime(e)
              const timeSection = hasTime
                ? [enrollmentTimeLabel(e), e.moduleName].filter(Boolean).join(' · ') ||
                  enrollmentSectionLabel(e)
                : ''
              return (
                <tr>
                  <td className="px-4 py-3 font-bold">
                    {shortCourseLabel(e.courseName)}
                    <span className="block text-xs text-slate-400 font-normal">
                      {e.moduleName || e.categoryName || ''}
                    </span>
                  </td>
                  <td className="px-4 py-3">{e.intakeName}</td>
                  <td className="px-4 py-3">
                    {hasTime ? timeSection || '—' : noTimeBadge()}
                    {(e.schedules || []).map((sc) => (
                      <span className="block text-xs text-slate-400">
                        {sc.dayOfWeek} {sc.timeSlot} · {sc.room}
                      </span>
                    ))}
                  </td>
                  <td className="px-4 py-3">{statusBadge(e.status)}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5 justify-end">
                      {rowActions([
                        !e.allStagesPaid
                          ? {
                              label: 'Pay',
                              icon: 'fa-dollar-sign',
                              onClick: () => {
                                openPaymentForm({ enrollmentId: e.id })
                              },
                            }
                          : null,
                        {
                          label: 'Edit',
                          icon: 'fa-pen',
                          onClick: () => {
                            openEnrollmentForm({ enrollmentId: e.id })
                          },
                        },
                      ])}
                    </div>
                  </td>
                </tr>
              )
            }),
          )
        ) : (
          <p className="text-sm text-slate-500 mb-4">No course yet. Use Enroll in Course above.</p>
        )}
        {enrollments
          .filter((e) => e.status === 'Active')
          .map((e) => {
            const currentSlotId = (e.schedules || [])[0]?.timeSlotId || ''
            if (ui.profileAssignTime[e.id] === undefined && currentSlotId) {
              ui.profileAssignTime[e.id] = currentSlotId
            }
            const slots = timeSlotComboOptions()
            return (
              <div
                className={`border ${enrollmentHasTime(e) ? 'border-slate-200' : 'border-amber-300 bg-amber-50/60'} rounded-2xl p-4 mb-4`}
              >
                <div className="flex flex-wrap items-end gap-3">
                  <div className="flex-1 min-w-[220px]">
                    <p className="text-sm font-semibold text-slate-900 mb-1">
                      Assign class time
                      <span className="font-semibold text-slate-500">
                        ·{' '}
                        {[shortCourseLabel(e.courseName), e.moduleName, e.intakeName]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500 mb-2">
                      {enrollmentHasTime(e) ? (
                        <>
                          Current time:{' '}
                          <strong className="text-slate-800">
                            {enrollmentTimeLabel(e) || enrollmentSectionLabel(e)}
                          </strong>
                          . Pick a different time to move the student.
                        </>
                      ) : (
                        <>
                          This student has <strong className="text-amber-800">no time assigned</strong>, so
                          they are not in a class section or in Attendance yet. Pick their class time:
                        </>
                      )}
                    </p>
                    {slots.length ? (
                      comboInput(`assignTime${e.id}`, slots, ui.profileAssignTime[e.id] || '', {
                        placeholder: 'Select class time',
                        onChange: (event) => {
                          ui.profileAssignTime[e.id] = event.currentTarget.value
                        },
                      })
                    ) : (
                      <p className="text-sm text-slate-500">
                        No time slots yet — add them in Rooms &amp; Faculty.
                      </p>
                    )}
                  </div>
                  {slots.length ? (
                    <button
                      type="button"
                      onClick={() => {
                        assignTimeToEnrollment(e.id, s.id, e.moduleId ? num(e.moduleId) : 0)
                      }}
                      className="btn btn-primary"
                    >
                      <i className="fa-solid fa-clock"></i> Assign time
                    </button>
                  ) : (
                    ''
                  )}
                </div>
              </div>
            )
          })}
        <h4 className="font-semibold text-slate-900 mt-6 mb-3">Payment receipts</h4>
        {payments.length ? (
          tableWrap(
            ['Receipt', 'Course', 'Fee month tag', 'Received', 'Method', 'Amount', ''],
            payments.map((p) => (
              <tr className={p.isVoided ? 'opacity-50 line-through' : ''}>
                <td className="px-4 py-3 font-mono text-xs">{p.receiptNumber}</td>
                <td className="px-4 py-3">{p.courseName}</td>
                <td className="px-4 py-3">
                  {formatFeeMonth(p.feeMonth)}
                  {p.applyToFeeMonth ? ' · Applied' : ''}
                </td>
                <td className="px-4 py-3">{fmtDate(p.paymentDate)}</td>
                <td className="px-4 py-3">
                  {p.paymentMethod}
                  {p.isVoided ? statusBadge('Voided') : ''}
                </td>
                <td className="px-4 py-3 font-bold">{money(p.amount)}</td>
                <td className="px-4 py-3 text-right">
                  {rowActions([
                    {
                      label: 'Receipt',
                      icon: 'fa-eye',
                      onClick: () => {
                        showReceiptModal(p.receiptNumber)
                      },
                    },
                  ])}
                </td>
              </tr>
            )),
          )
        ) : (
          <p className="text-sm text-slate-500 mb-4">No payments yet.</p>
        )}
        <h4 className="font-semibold text-slate-900 mt-6 mb-3">Exam Results</h4>
        {exams.length ? (
          tableWrap(
            ['Exam', 'Course', 'Component', 'Marks', 'Percentage', 'Grade', 'Result'],
            exams.map((r) => (
              <tr>
                <td className="px-4 py-3 font-bold">{r.examTitle}</td>
                <td className="px-4 py-3">{r.courseName || '—'}</td>
                <td className="px-4 py-3">{r.moduleName || '—'}</td>
                <td className="px-4 py-3">
                  {r.isAbsent ? 'Absent' : `${num(r.marksObtained)} / ${num(r.maxMarks)}`}
                </td>
                <td className="px-4 py-3">{r.isAbsent ? '—' : `${num(r.percentage).toFixed(2)}%`}</td>
                <td className="px-4 py-3 font-semibold">{r.isAbsent ? 'Absent' : r.grade}</td>
                <td className="px-4 py-3">
                  {statusBadge(r.isAbsent ? 'Absent' : r.isPass ? 'Passed' : 'Failed')}
                </td>
              </tr>
            )),
          )
        ) : (
          <p className="text-sm text-slate-500 mb-4">No exam results yet.</p>
        )}
        <h4 className="font-semibold text-slate-900 mt-6 mb-3">Certificates</h4>
        {certificates.length ? (
          tableWrap(
            ['Number', 'Course', 'Issued', 'Classification', 'Status'],
            certificates.map((c) => (
              <tr>
                <td className="px-4 py-3 font-mono text-xs">{c.certificateNumber}</td>
                <td className="px-4 py-3">{c.courseName}</td>
                <td className="px-4 py-3">{fmtDate(c.issueDate)}</td>
                <td className="px-4 py-3">{c.classification}</td>
                <td className="px-4 py-3">{statusBadge(c.isRevoked ? 'Revoked' : 'Active')}</td>
              </tr>
            )),
          )
        ) : (
          <p className="text-sm text-slate-500">No certificates yet.</p>
        )}
      </>,
    ),
    true,
  )
  if (showFees) document.getElementById('profile-fee-months-heading')?.focus()
}

function openTransferBranch(studentId) {
  if (!(state.students || []).some((x) => x.id === studentId)) {
    ensureStudentCached(studentId)
      .then((student) => {
        if (student) openTransferBranch(studentId)
      })
      .catch((err) => showToast(err.message, 'error'))
    return
  }
  const s = state.students.find((x) => x.id === studentId)
  const targets = branchOptions(null).filter((o) => num(o.value) !== num(s.branchId))
  openModal(
    modalShell(
      'Transfer Branch',
      <form
        noValidate
        onSubmit={(event) =>
          submitForm(event, async (fd) => {
            await apiJson(`/api/students/${studentId}/transfer-branch`, 'POST', {
              toBranchId: num(fd.get('toBranchId')),
              notes: fd.get('notes').trim(),
            })
            closeModal()
            showToast('Student transferred. History, balances and unpaid stages preserved.', 'success')
            await reload(['students', 'enrollments', 'payments', 'dashboard'])
            renderCurrentView()
          })
        }
        id="transfer-form"
        style={{ display: 'grid', rowGap: '20px' }}
      >
        <p className="text-sm" style={{ color: 'var(--text-2)' }}>
          Move <strong>{s.fullName || 'this student'}</strong>
          {s.branchName ? (
            <>
              {' '}
              from <strong>{s.branchName}</strong>
            </>
          ) : (
            ''
          )}{' '}
          to another branch. Course, time, payment history, balances and unpaid stages are preserved.
        </p>
        {field(
          'Target branch *',
          selectInput(
            'toBranchId',
            targets,
            '',
            { required: true },
            { placeholder: 'Select branch', required: true },
          ),
        )}
        {field('Notes', textareaInput('notes', '', { maxLength: 2000 }))}
        {formButtons('Transfer Student')}
      </form>,
    ),
    'sm',
  )
}
