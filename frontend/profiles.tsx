import { openModal, modalShell, closeModal } from './dialogs'
import { api, branchNameById, missingChips, formatFeeMonth, branchOptions, apiJson } from './session'
import { showToast } from './notifications'
import {
  enrollmentHasTime,
  enrollmentTimeLabel,
  enrollmentSectionLabel,
  noTimeBadge,
  timeSlotComboOptions,
} from './options'
import { stageInfo, stageText } from './fees'
import { num, money, statusBadge, fmtDate, badge } from './format'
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

async function viewStudent(studentId) {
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
  const fin = profile.financialSummary || {}
  const enrollments = profile.enrollments || []
  const payments = enrollments.flatMap((e) =>
    (e.payments || []).map((p) => ({ ...p, courseName: p.courseName || e.courseName })),
  )
  const exams = profile.examResults || []
  const certificates = profile.certificates || []

  const primary = enrollments.find((e) => e.status === 'Active') || enrollments[0] || null
  const primaryInfo = primary
    ? stageInfo(primary.monthlyLedger || primary, primary.courseId, primary.totalPaid) ||
      stageInfo(primary, primary.courseId, primary.totalPaid)
    : null
  // Diploma is paid stage by stage ($15 per component + certificate stage):
  // never show the whole-course total; show the current stage and its due.
  // Stage truth for every course: current stage, due now (unpaid
  // already-due stages), stages paid count, paid so far. No total.
  const summaryCards = [
    ['Current stage', primaryInfo?.label || primary?.moduleName || s.moduleName || '—'],
    ['Due now', num(fin.dueNowAmount) > 0 ? money(fin.dueNowAmount) : 'Up to date'],
    [
      'Stages paid',
      primaryInfo?.totalStages ? `${num(primaryInfo.paidStages)} / ${num(primaryInfo.totalStages)}` : '—',
    ],
    ['Paid so far', money(fin.totalPaid)],
  ]
  openModal(
    modalShell(
      `${s.fullName || 'Student'} · ${s.studentId || ''}`,
      <>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
          {summaryCards.map(([label, value]) => (
            <div className="bg-slate-50 rounded-2xl p-4">
              <p className="text-xs font-bold text-slate-500 uppercase">{label}</p>
              <p className="text-lg font-semibold text-slate-900">{value}</p>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm mb-6">
          <p>
            <span className="font-bold text-slate-500">Student status:</span> {statusBadge(s.status)}
          </p>
          <p>
            <span className="font-bold text-slate-500">Payment status:</span>{' '}
            {statusBadge(fin.status || s.paymentStatus || '—')}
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
        <h4 className="font-semibold text-slate-900 mb-3">Course &amp; Time / Study Details</h4>
        {enrollments.length ? (
          tableWrap(
            ['Course / Component', 'Batch', 'Time / Section', 'Payment Stage', 'Status', ''],
            enrollments.map((e) => {
              const info =
                stageInfo(e.monthlyLedger || e, e.courseId, e.totalPaid) ||
                stageInfo(e, e.courseId, e.totalPaid)
              const stageCell = info ? stageText(info) : '—'
              const hasTime = enrollmentHasTime(e)
              const timeSection = hasTime
                ? [enrollmentTimeLabel(e), e.moduleName].filter(Boolean).join(' · ') ||
                  enrollmentSectionLabel(e)
                : ''
              return (
                <tr>
                  <td className="px-4 py-3 font-bold">
                    {e.courseName}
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
                  <td className="px-4 py-3 font-semibold">{stageCell}</td>
                  <td className="px-4 py-3">
                    {statusBadge(e.status)} {statusBadge(e.paymentStatus)}
                  </td>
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
                        · {[e.courseName, e.moduleName, e.intakeName].filter(Boolean).join(' · ')}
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
        {enrollments.map((e) => {
          const ledger = e.monthlyLedger || {}
          const months = ledger.months || []
          if (!months.length && !(ledger.missingMonths || []).length) return ''
          const info = stageInfo(ledger, e.courseId, e.totalPaid)
          return (
            <div className="mt-4">
              <p className="text-sm font-bold text-slate-700 mb-2">
                {e.courseName}
                {e.intakeName ? ' · ' + e.intakeName : ''} — payment stages
                {info && (info.label || info.due !== null) ? (
                  <span className="font-normal text-slate-500">
                    · current stage <strong className="text-slate-800">{info.label || '—'}</strong>
                    {info.due !== null ? (
                      <>
                        , due <strong className="text-rose-600">{money(info.due)}</strong>
                      </>
                    ) : (
                      ''
                    )}
                    {info.totalStages
                      ? ` · ${num(info.paidStages)}/${num(info.totalStages)} stages paid`
                      : ''}
                  </span>
                ) : num(ledger.dueNowAmount) > 0 ? (
                  <span className="font-normal text-slate-500">
                    · due now <strong className="text-rose-600">{money(ledger.dueNowAmount)}</strong>
                  </span>
                ) : (
                  ''
                )}
              </p>
              {(ledger.missingMonths || []).length ? (
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-rose-700">Missing:</span>
                  {missingChips(ledger.missingMonths)}
                </div>
              ) : (
                ''
              )}
              {months.length
                ? tableWrap(
                    ['Stage', 'Stage fee', 'Paid', 'Stage balance', 'Status'],
                    months.map((m) => {
                      const stageLabel = m.label || m.monthLabel || formatFeeMonth(m.month)
                      const isCurrent =
                        m.isCurrentMonth ||
                        (ledger.currentStageLabel && stageLabel === ledger.currentStageLabel)
                      const missing =
                        /missing|unpaid|overdue/i.test(String(m.status || '')) ||
                        (num(m.balance) > 0 && !isCurrent && /partial/i.test(String(m.status || '')))
                      return (
                        <tr className={missing ? 'bg-rose-50' : isCurrent ? 'bg-amber-50' : ''}>
                          <td className="px-4 py-2.5 font-bold">
                            {stageLabel}
                            {m.isCertificate ? <> {badge('Certificate', 'amber')}</> : ''}
                            {m.monthLabel && m.label && m.monthLabel !== m.label ? (
                              <span className="block text-xs text-slate-400 font-normal">{m.monthLabel}</span>
                            ) : (
                              ''
                            )}
                            {isCurrent ? <> {badge('Current stage', 'amber')}</> : ''}
                          </td>
                          <td className="px-4 py-2.5">{money(m.expected)}</td>
                          <td className="px-4 py-2.5">{money(m.paid)}</td>
                          <td
                            className={`px-4 py-2.5 font-bold ${num(m.balance) > 0 ? 'text-rose-600' : 'text-emerald-700'}`}
                          >
                            {money(m.balance)}
                          </td>
                          <td className="px-4 py-2.5">
                            {statusBadge(m.status || (num(m.balance) > 0 ? 'Unpaid' : 'Paid'))}
                          </td>
                        </tr>
                      )
                    }),
                  )
                : ''}
            </div>
          )
        })}
        <h4 className="font-semibold text-slate-900 mt-6 mb-3">Payments</h4>
        {payments.length ? (
          tableWrap(
            ['Receipt', 'Course', 'Fee Month', 'Date', 'Method', 'Amount', ''],
            payments.map((p) => (
              <tr className={p.isVoided ? 'opacity-50 line-through' : ''}>
                <td className="px-4 py-3 font-mono text-xs">{p.receiptNumber}</td>
                <td className="px-4 py-3">{p.courseName}</td>
                <td className="px-4 py-3">{formatFeeMonth(p.feeMonth)}</td>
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
