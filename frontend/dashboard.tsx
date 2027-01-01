import {
  ArrowRight,
  CalendarClock,
  Ellipsis,
  GraduationCap,
  Layers,
  Wallet,
  Clock3,
  ReceiptText,
} from 'lucide-react'
import { state } from './store'
import { num, money, fmtDate, statusBadge, initials, shortCourseLabel } from './format'
import { CollectionsChart } from './CollectionsChart'
import { ActionMenu, primaryBtn, btn } from './actions'
import { openStudentForm, deleteStudent } from './registration'
import { openPaymentForm, showReceiptModal } from './payments'
import { navigate } from './navigation'
import { tableWrap } from './tables'
import { viewStudent, openTransferBranch } from './profiles'
import { isManager } from './session'

export function renderDashboard() {
  const dashboard = state.dashboard || {}
  const stats = dashboard.stats || {}
  const intake = stats.currentIntake || dashboard.currentIntake
  const classes = dashboard.todaysClasses || []
  const recentPayments = dashboard.recentPayments || []
  const recentStudents = dashboard.recentRegistrations || []
  const staffCanDelete = isManager()
  const metrics = [
    {
      Icon: GraduationCap,
      label: 'Total students',
      value: num(dashboard.totalStudents),
      detail: `${num(dashboard.activeStudents)} active students`,
    },
    {
      Icon: Layers,
      label: 'Active enrollments',
      value: num(dashboard.activeEnrollments),
      detail: `${num(stats.newRegistrationsThisMonth)} new students this month`,
    },
    {
      Icon: Wallet,
      label: 'Collected this month',
      value: money(dashboard.monthlyRevenue),
      detail: `${money(stats.todaysPayments)} collected today`,
    },
    {
      Icon: Clock3,
      label: 'Fees due now',
      value: money(dashboard.dueNowAmount ?? stats.dueNowAmount),
      detail: 'Unpaid stages already due',
    },
  ]

  return (
    <div className="staff-dashboard">
      <section className="dashboard-intro" aria-labelledby="dashboard-overview">
        <div>
          <h2 id="dashboard-overview">College overview</h2>
          <p>{intake ? `Registration open · ${intake.name}` : 'No intake currently open for registration'}</p>
        </div>
        <div className="dashboard-quick-actions">
          {btn('Record payment', () => openPaymentForm(), 'secondary', 'fa-plus')}
          {primaryBtn('Register student', () => openStudentForm(), 'fa-user-plus')}
        </div>
      </section>

      <section className="metrics dashboard-metrics" aria-label="Key figures">
        {metrics.map(({ Icon, label, value, detail }) => (
          <article key={label}>
            <div className="dashboard-metric-head">
              <h3>{label}</h3>
              <span>
                <Icon size={18} aria-hidden="true" />
              </span>
            </div>
            <strong>{typeof value === 'number' ? value.toLocaleString('en-US') : value}</strong>
            <small>{detail}</small>
          </article>
        ))}
      </section>

      <CollectionsChart history={dashboard.collectionsHistory || []} />

      <section className="card dashboard-registrations" aria-labelledby="dashboard-registrations">
        <div className="dashboard-panel-heading">
          <div>
            <h2 id="dashboard-registrations">Recent registrations</h2>
          </div>
          <button
            className="btn btn-secondary btn-sm dashboard-panel-link"
            type="button"
            onClick={() => navigate('students')}
          >
            All students <ArrowRight size={15} aria-hidden="true" />
          </button>
        </div>
        {recentStudents.length ? (
          tableWrap(
            ['Student', 'Phone', 'Registered', 'Status', 'Actions'],
            recentStudents.map((student) => (
              <tr key={student.id}>
                <td>
                  <div className="dashboard-student-identity">
                    <span className="dashboard-student-avatar" aria-hidden="true">
                      {initials(student.fullName)}
                    </span>
                    <div>
                      <button
                        className="dashboard-student-name"
                        type="button"
                        onClick={() => viewStudent(num(student.id))}
                      >
                        {student.fullName}
                      </button>
                      <span>{student.studentId}</span>
                    </div>
                  </div>
                </td>
                <td>{student.phone || '—'}</td>
                <td>{fmtDate(student.registrationDate)}</td>
                <td>{statusBadge(student.status)}</td>
                <td>
                  <ActionMenu
                    trigger={
                      <button
                        type="button"
                        className="row-action-btn"
                        aria-label={`Actions for ${student.fullName}`}
                      >
                        <Ellipsis size={18} aria-hidden="true" />
                      </button>
                    }
                    items={[
                      { label: 'Edit', icon: 'fa-pen', onClick: () => openStudentForm(num(student.id)) },
                      {
                        label: 'Transfer branch',
                        icon: 'fa-arrow-right-arrow-left',
                        onClick: () => openTransferBranch(num(student.id)),
                      },
                      ...(staffCanDelete
                        ? [
                            {
                              label: 'Delete',
                              icon: 'fa-trash',
                              danger: true,
                              onClick: () => deleteStudent(num(student.id)),
                            },
                          ]
                        : []),
                    ]}
                  />
                </td>
              </tr>
            )),
          )
        ) : (
          <p className="dashboard-empty">No students registered yet.</p>
        )}
      </section>

      <div className="dashboard-support">
        <section className="card">
          <div className="dashboard-panel-heading">
            <div>
              <h2>Today’s classes</h2>
              <p>
                {num(stats.activeCourses)} active courses · {num(stats.upcomingExams)} upcoming exams
              </p>
            </div>
            <button
              className="btn btn-secondary btn-sm dashboard-panel-link"
              type="button"
              onClick={() => navigate('timetable')}
            >
              Timetable <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
          {classes.length ? (
            <ul className="dashboard-activity">
              {classes.map((meeting) => (
                <li key={meeting.id}>
                  <span className="dashboard-activity-icon">
                    <CalendarClock size={17} aria-hidden="true" />
                  </span>
                  <div>
                    <strong>{meeting.moduleName || shortCourseLabel(meeting.courseName)}</strong>
                    <small>
                      {[meeting.timeSlot, meeting.room, meeting.instructor].filter(Boolean).join(' · ')}
                    </small>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="dashboard-empty">No classes scheduled for today.</p>
          )}
        </section>

        <section className="card">
          <div className="dashboard-panel-heading">
            <div>
              <h2>Recent payments</h2>
            </div>
            <button
              className="btn btn-secondary btn-sm dashboard-panel-link"
              type="button"
              onClick={() => navigate('payments')}
            >
              Ledger <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
          {recentPayments.length ? (
            <ul className="dashboard-activity">
              {recentPayments.map((payment) => (
                <li key={payment.id}>
                  <span className="dashboard-activity-icon">
                    <ReceiptText size={17} aria-hidden="true" />
                  </span>
                  <div>
                    <strong>{payment.studentName}</strong>
                    <small>
                      {[
                        shortCourseLabel(payment.courseName),
                        payment.paymentMethod,
                        fmtDate(payment.paymentDate),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </div>
                  <div className="dashboard-payment-amount">
                    <strong>{money(payment.amount)}</strong>
                    <button type="button" onClick={() => showReceiptModal(payment.receiptNumber)}>
                      {payment.receiptNumber}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="dashboard-empty">No payments recorded yet.</p>
          )}
        </section>
      </div>
    </div>
  )
}
