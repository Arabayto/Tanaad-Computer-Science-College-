import { useEffect } from 'react'
import { pageHeader, btn } from './actions'
import { ui, state } from './store'
import { renderCurrentView, currentView } from './navigation'
import { tableWrap } from './tables'
import { num, money, emptyState, statusBadge, fmtDate } from './format'
import { api } from './session'
import { showToast } from './notifications'
export { renderReports }

function renderReports() {
  useEffect(() => {
    void loadReports(false)
  }, [])
  const tabs = [
    ['revenue-course', 'Revenue by Course'],
    ['revenue-intake', 'Revenue by Intake'],
    ['balances', 'Due Now by Student'],
    ['exams', 'Exam Performance'],
    ['rooms', 'Room Utilization'],
    ['instructors', 'Instructor Schedules'],
  ]
  const header = (
    <>
      {pageHeader(
        'Reports & Analytics',
        'Live figures from students, payments, exams and schedules',
        btn(
          'Refresh reports',
          () => {
            loadReports(true)
          },
          'secondary',
          'fa-rotate',
        ),
      )}
      {
        <div className="tabs tabs-wrap" role="tablist" aria-label="Report type">
          {tabs.map(([key, label]) => (
            <button
              role="tab"
              aria-selected={ui.reportTab === key}
              onClick={() => {
                ui.reportTab = key
                renderCurrentView()
              }}
              className="tab"
            >
              {label}
            </button>
          ))}
        </div>
      }
    </>
  )
  if (!state.reports) {
    return (
      <>
        {header}
        {<p className="text-sm text-slate-500">Loading reports…</p>}
      </>
    )
  }
  const r = state.reports
  let body: React.ReactNode = ''
  if (ui.reportTab === 'revenue-course') {
    body = (r.revenueByCourse || []).length
      ? tableWrap(
          ['Course', 'Category', 'Students', 'Collected', 'Due now'],
          r.revenueByCourse.map((c) => (
            <tr>
              <td className="px-4 py-3 font-bold">{c.name}</td>
              <td className="px-4 py-3">{c.category}</td>
              <td className="px-4 py-3">{num(c.enrollmentsCount)}</td>
              <td className="px-4 py-3 font-bold text-emerald-700">{money(c.totalCollected)}</td>
              <td className="px-4 py-3 font-bold">{money(c.dueNowAmount)}</td>
            </tr>
          )),
        )
      : emptyState('fa-chart-column', 'No course revenue yet', 'Enroll students to see revenue here.')
  } else if (ui.reportTab === 'revenue-intake') {
    body = (r.revenueByIntake || []).length
      ? tableWrap(
          ['Intake', 'Students', 'Collected', 'Due now'],
          r.revenueByIntake.map((i) => (
            <tr>
              <td className="px-4 py-3 font-bold">
                {i.name}
                <span className="block text-xs text-slate-400 font-mono font-normal">{i.code}</span>
              </td>
              <td className="px-4 py-3">{num(i.studentsCount)}</td>
              <td className="px-4 py-3 font-bold text-emerald-700">{money(i.totalCollected)}</td>
              <td className="px-4 py-3 font-bold">{money(i.dueNowAmount)}</td>
            </tr>
          )),
        )
      : emptyState('fa-chart-column', 'No intake revenue yet', 'Enroll students to see revenue here.')
  } else if (ui.reportTab === 'balances') {
    body = (r.studentBalances || []).length
      ? tableWrap(
          ['Student', 'Course', 'Intake', 'Paid so far', 'Due now', 'Stages paid', 'Status'],
          r.studentBalances.map((b) => (
            <tr>
              <td className="px-4 py-3">
                <span className="font-bold">{b.studentName}</span>
                <span className="block text-xs text-slate-400 font-mono">{b.studentCode}</span>
              </td>
              <td className="px-4 py-3">{b.courseName}</td>
              <td className="px-4 py-3">{b.intakeName}</td>
              <td className="px-4 py-3">{money(b.totalPaid)}</td>
              <td className="px-4 py-3 font-semibold text-rose-600">{money(b.dueNowAmount)}</td>
              <td className="px-4 py-3">
                {num(b.paidStages)} / {num(b.totalStages)}
              </td>
              <td className="px-4 py-3">
                {statusBadge(b.status)} {statusBadge(b.paymentStatus)}
              </td>
            </tr>
          )),
        )
      : emptyState('fa-scale-balanced', 'Nothing due now', 'Every student is up to date on due stages.')
  } else if (ui.reportTab === 'exams') {
    body = (r.examPerformance || []).length
      ? tableWrap(
          ['Exam', 'Course', 'Candidates', 'Passed', 'Failed', 'Average %', 'Pass Rate'],
          r.examPerformance.map((e) => (
            <tr>
              <td className="px-4 py-3 font-bold">
                {e.title}
                <span className="block text-xs text-slate-400 font-normal">{fmtDate(e.examDate)}</span>
              </td>
              <td className="px-4 py-3">{e.courseName}</td>
              <td className="px-4 py-3">{num(e.candidates)}</td>
              <td className="px-4 py-3 text-emerald-700 font-bold">{num(e.passed)}</td>
              <td className="px-4 py-3 text-rose-600 font-bold">{num(e.failed)}</td>
              <td className="px-4 py-3">{num(e.averagePercentage).toFixed(1)}%</td>
              <td className="px-4 py-3 font-bold">{num(e.passRate).toFixed(1)}%</td>
            </tr>
          )),
        )
      : emptyState('fa-file-check', 'No exam performance yet', 'Record marks to see performance here.')
  } else if (ui.reportTab === 'rooms') {
    body = (r.roomUtilization || []).length
      ? tableWrap(
          ['Room', 'Capacity', 'Status', 'Weekly Hours', 'Classes'],
          r.roomUtilization.map((room) => (
            <tr>
              <td className="px-4 py-3 font-bold">{room.name}</td>
              <td className="px-4 py-3">{num(room.capacity)}</td>
              <td className="px-4 py-3">{statusBadge(room.status)}</td>
              <td className="px-4 py-3 font-bold">{num(room.weeklyHours).toFixed(1)}</td>
              <td className="px-4 py-3 text-xs">
                {(room.scheduledClasses || [])
                  .map((c) => `${c.dayOfWeek} ${c.time} · ${c.courseName || c.course || ''}`)
                  .map((line) => <div>{line}</div>) || '—'}
              </td>
            </tr>
          )),
        )
      : emptyState('fa-building', 'No rooms yet', 'Add rooms to see utilization.')
  } else {
    body = (r.instructorSchedules || []).length
      ? tableWrap(
          ['Instructor', 'Specialization', 'Weekly Hours', 'Classes'],
          r.instructorSchedules.map((i) => (
            <tr>
              <td className="px-4 py-3 font-bold">{i.name}</td>
              <td className="px-4 py-3">{i.specialization || ''}</td>
              <td className="px-4 py-3 font-bold">{num(i.weeklyTeachingHours).toFixed(1)}</td>
              <td className="px-4 py-3 text-xs">
                {(i.classes || [])
                  .map((c) => `${c.dayOfWeek} ${c.time} · ${c.course} (${c.section}) · ${c.room}`)
                  .map((line) => <div>{line}</div>) || '—'}
              </td>
            </tr>
          )),
        )
      : emptyState('fa-chalkboard-user', 'No instructors yet', 'Add instructors to see schedules.')
  }
  return (
    <>
      {header}
      {body}
    </>
  )
}
let reportsLoading = false
async function loadReports(force) {
  if (reportsLoading) return
  if (state.reports && !force) return
  reportsLoading = true
  try {
    const [
      revenueByCourse,
      revenueByIntake,
      studentBalances,
      examPerformance,
      roomUtilization,
      instructorSchedules,
    ] = await Promise.all([
      api('/api/reports/revenue-by-course'),
      api('/api/reports/revenue-by-intake'),
      api('/api/reports/student-balances'),
      api('/api/reports/exam-performance'),
      api('/api/reports/room-utilization'),
      api('/api/reports/instructor-schedules'),
    ])
    state.reports = {
      revenueByCourse,
      revenueByIntake,
      studentBalances,
      examPerformance,
      roomUtilization,
      instructorSchedules,
    }
  } catch (err) {
    showToast(err.message, 'error')
    state.reports = {}
  } finally {
    reportsLoading = false
    if (currentView() === 'reports') renderCurrentView()
  }
}
