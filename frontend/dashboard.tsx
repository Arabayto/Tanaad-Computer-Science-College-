import { state } from './store'
import { num, money, fmtDate, statusBadge } from './format'
import { dashboardOverview } from './components'
import { primaryBtn, btn, rowActions } from './actions'
import { openStudentForm, deleteStudent } from './registration'
import { openPaymentForm, showReceiptModal } from './payments'
import { navigate } from './navigation'
import { tableWrap } from './tables'
import { viewStudent, openTransferBranch } from './profiles'
import { isManager } from './session'
export { renderDashboard }

function dashboardMetrics() {
  const d = state.dashboard || {}
  const stats = d.stats || {}
  const kpis: [string, string, string | number, string][] = [
    ['fa-graduation-cap', 'Total Students', num(d.totalStudents), `${num(d.activeStudents)} active`],
    [
      'fa-user-check',
      'Students in Courses',
      num(d.activeEnrollments),
      `${num(stats.newRegistrationsThisMonth)} new this month`,
    ],
    ['fa-wallet', 'Collected This Month', money(d.monthlyRevenue), `${money(stats.todaysPayments)} today`],
    [
      'fa-scale-balanced',
      'Due Now',
      money(d.dueNowAmount ?? stats.dueNowAmount),
      'Unpaid stages already due',
    ],
    [
      'fa-book-open',
      'Active Courses',
      num(stats.activeCourses),
      `${num(stats.upcomingExams)} exams coming up`,
    ],
    [
      'fa-calendar-check',
      'Current Intake',
      stats.currentIntake?.name || d.currentIntake?.name || '—',
      'Registration open',
    ],
  ]
  return kpis
}
function renderDashboard() {
  const d = state.dashboard || {}
  const classes = d.todaysClasses || []
  const recentPayments = d.recentPayments || []
  const recentStudents = d.recentRegistrations || []
  return (
    <>
      {dashboardOverview(dashboardMetrics(), num(d.activeStudents))}
      <div className="flex flex-wrap gap-2 mb-6">
        {primaryBtn(
          'Register student',
          () => {
            openStudentForm()
          },
          'fa-user-plus',
        )}
        {btn(
          'Record payment',
          () => {
            openPaymentForm()
          },
          'secondary',
          'fa-dollar-sign',
        )}
        {btn(
          'Live timetable',
          () => {
            navigate('timetable')
          },
          'secondary',
          'fa-calendar-clock',
        )}
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <section className="card">
          <h4 className="font-semibold text-slate-900 mb-4">Today’s Classes</h4>
          {classes.length ? (
            <div className="space-y-3">
              {classes.map((c) => (
                <div className="flex gap-3 items-start border border-slate-100 rounded-xl p-3">
                  <div
                    className="text-center rounded-lg px-2.5 py-2 text-xs font-semibold"
                    style={{ background: 'var(--brand-50)', color: 'var(--brand-700)' }}
                  >
                    {c.timeSlot || ''}
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 truncate">
                      {c.courseName} {c.moduleName ? '· ' + c.moduleName : ''}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {c.sectionName} · {c.room} · {c.instructor}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500">No classes scheduled for today.</p>
          )}
        </section>
        <section className="card">
          <div className="flex items-center justify-between mb-4">
            <h4 className="font-semibold text-slate-900">Recent Payments</h4>
            {btn('Ledger', () => {
              navigate('payments')
            })}
          </div>
          {recentPayments.length ? (
            <div className="space-y-3">
              {recentPayments.map((p) => (
                <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 truncate">{p.studentName}</p>
                    <p className="text-xs text-slate-500 truncate">
                      {p.courseName} · {p.paymentMethod} · {fmtDate(p.paymentDate)}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="font-semibold text-emerald-700">{money(p.amount)}</p>
                    <button
                      className="text-xs font-bold text-slate-500 hover:text-slate-900"
                      onClick={() => {
                        showReceiptModal(p.receiptNumber)
                      }}
                    >
                      {p.receiptNumber}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500">No payments recorded yet.</p>
          )}
        </section>
        <section className="bg-white rounded-2xl border border-slate-200 p-5 xl:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h4 className="font-semibold text-slate-900">Recent Registrations</h4>
            {btn('All Students', () => {
              navigate('students')
            })}
          </div>
          {recentStudents.length ? (
            tableWrap(
              ['Student', 'Phone', 'Registered', 'Status', ''],
              recentStudents.map((s) => (
                <tr>
                  <td className="px-4 py-3">
                    <span className="font-bold text-slate-900">{s.fullName}</span>
                    <span className="block text-xs text-slate-400 font-mono">{s.studentId}</span>
                  </td>
                  <td className="px-4 py-3">{s.phone || '—'}</td>
                  <td className="px-4 py-3">{fmtDate(s.registrationDate)}</td>
                  <td className="px-4 py-3">{statusBadge(s.status)}</td>
                  <td className="px-4 py-3 text-right">
                    {s.id
                      ? rowActions(
                          [
                            {
                              label: 'View profile',
                              icon: 'fa-eye',
                              onClick: () => {
                                viewStudent(num(s.id))
                              },
                            },
                            {
                              label: 'Edit',
                              icon: 'fa-pen',
                              onClick: () => {
                                openStudentForm(num(s.id))
                              },
                            },
                            {
                              label: 'Transfer branch',
                              icon: 'fa-arrow-right-arrow-left',
                              onClick: () => {
                                openTransferBranch(num(s.id))
                              },
                            },
                            isManager()
                              ? {
                                  label: 'Delete',
                                  icon: 'fa-trash',
                                  danger: true,
                                  onClick: () => {
                                    deleteStudent(num(s.id))
                                  },
                                }
                              : null,
                          ],
                          { disabled: { delete: 'Delete — Manager only' } },
                        )
                      : ''}
                  </td>
                </tr>
              )),
            )
          ) : (
            <p className="text-sm text-slate-500">No students registered yet.</p>
          )}
        </section>
      </div>
    </>
  )
}
