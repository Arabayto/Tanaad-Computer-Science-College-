import {
  Award,
  BookOpen,
  Building,
  Building2,
  CalendarClock,
  CalendarRange,
  ChartColumn,
  ClipboardCheck,
  FileCheck2,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Presentation,
  Settings,
  ShieldCheck,
  User,
  Wallet,
} from 'lucide-react'
import { Outlet } from './runtime'
import { Notifications } from './notifications'
import { toggleMobileSidebar, toggleSidebarCollapse, navigate } from './navigation'
import { logout } from './login'
import { ActionMenu } from './actions'
import { openStudentForm } from './registration'
import { openPaymentForm, printReceipt, closeReceiptModal } from './payments'
export { Shell }

function Shell() {
  return (
    <>
      <Outlet name="login" />
      <div id="auth-boot" role="status" aria-label="Loading">
        <div className="auth-boot-card">
          <img src="/images/tanaad-logo.jpg" alt="Tanaad College" />
          <p>Loading…</p>
        </div>
      </div>

      <div id="app-shell" className="flex h-screen overflow-hidden">
        <div
          id="sidebar-backdrop"
          onClick={() => {
            toggleMobileSidebar()
          }}
          className="fixed inset-0 bg-slate-900/30 z-30 hidden lg:hidden"
        ></div>

        <aside id="sidebar" className="flex flex-col flex-shrink-0 z-40 overflow-hidden select-none">
          <div className="p-4 flex items-center justify-between border-b border-slate-100">
            <div className="sidebar-brand-full flex items-center gap-3 overflow-hidden">
              <img
                src="/images/tanaad-logo.jpg"
                alt="Tanaad College"
                className="w-9 h-9 rounded-full border border-emerald-400 shadow-sm object-cover flex-shrink-0"
              />
              <div className="overflow-hidden">
                <div className="text-sm font-bold truncate" style={{ color: 'var(--text)' }}>
                  TANAAD
                </div>
                <p className="text-xs uppercase truncate" style={{ color: 'var(--text-3)' }}>
                  Leading IT &amp; Tech
                </p>
              </div>
            </div>

            <div className="sidebar-brand-mini flex-col items-center justify-center w-full gap-2">
              <button
                onClick={() => {
                  toggleSidebarCollapse()
                }}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition"
              >
                <Menu className="w-5 h-5" />
              </button>
              <img
                src="/images/tanaad-logo.jpg"
                alt="Tanaad College"
                className="w-8 h-8 rounded-full border border-emerald-400 shadow-sm object-cover"
              />
            </div>

            <button
              onClick={() => {
                toggleSidebarCollapse()
              }}
              title="Toggle Sidebar"
              className="sidebar-brand-full w-8 h-8 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1 custom-scrollbar text-sm font-medium">
            <div className="sidebar-heading">Navigation</div>
            <div className="sidebar-divider h-px bg-slate-100 my-2 mx-1"></div>

            <a href="/dashboard" className="nav-link group relative" id="nav-dashboard">
              <LayoutDashboard className="w-5 h-5 flex-shrink-0 transition-colors" />
              <span className="sidebar-text whitespace-nowrap">Dashboard</span>
              <span className="sidebar-tooltip hidden absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-xl shadow-xl whitespace-nowrap z-50 pointer-events-none">
                Dashboard
              </span>
            </a>

            <a href="/students" className="nav-link group relative" id="nav-students">
              <GraduationCap className="w-5 h-5 flex-shrink-0 transition-colors" />
              <span className="sidebar-text whitespace-nowrap">Students</span>
              <span className="sidebar-tooltip hidden absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-xl shadow-xl whitespace-nowrap z-50 pointer-events-none">
                Students
              </span>
            </a>

            <div className="sidebar-heading">Academics</div>
            <div className="sidebar-divider h-px bg-slate-100 my-2 mx-1"></div>

            <a href="/classes" className="nav-link group relative" id="nav-classes">
              <Presentation className="w-5 h-5 flex-shrink-0 transition-colors" />
              <span className="sidebar-text whitespace-nowrap">Class Sections</span>
              <span className="sidebar-tooltip hidden absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-xl shadow-xl whitespace-nowrap z-50 pointer-events-none">
                Class Sections
              </span>
            </a>

            <a href="/timetable" className="nav-link group relative" id="nav-timetable">
              <CalendarClock className="w-5 h-5 flex-shrink-0 transition-colors" />
              <span className="sidebar-text whitespace-nowrap">Timetable</span>
              <span className="sidebar-tooltip hidden absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-xl shadow-xl whitespace-nowrap z-50 pointer-events-none">
                Timetable
              </span>
            </a>

            <a href="/attendance" className="nav-link group relative" id="nav-attendance">
              <ClipboardCheck className="w-5 h-5 flex-shrink-0 transition-colors" />
              <span className="sidebar-text whitespace-nowrap">Attendance</span>
              <span className="sidebar-tooltip hidden absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-xl shadow-xl whitespace-nowrap z-50 pointer-events-none">
                Attendance
              </span>
            </a>

            <a href="/courses" className="nav-link group relative" id="nav-courses">
              <BookOpen className="w-5 h-5 flex-shrink-0 transition-colors" />
              <span className="sidebar-text whitespace-nowrap">Courses & Curricula</span>
              <span className="sidebar-tooltip hidden absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-xl shadow-xl whitespace-nowrap z-50 pointer-events-none">
                Courses & Curricula
              </span>
            </a>

            <a href="/intakes" className="nav-link group relative" id="nav-intakes">
              <CalendarRange className="w-5 h-5 flex-shrink-0 transition-colors" />
              <span className="sidebar-text whitespace-nowrap">Intakes / Cohorts</span>
              <span className="sidebar-tooltip hidden absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-xl shadow-xl whitespace-nowrap z-50 pointer-events-none">
                Intakes / Cohorts
              </span>
            </a>

            <div className="sidebar-heading">Finance</div>
            <div className="sidebar-divider h-px bg-slate-100 my-2 mx-1"></div>

            <a href="/payments" className="nav-link group relative" id="nav-payments">
              <Wallet className="w-5 h-5 flex-shrink-0 transition-colors" />
              <span className="sidebar-text whitespace-nowrap">Payments Ledger</span>
              <span className="sidebar-tooltip hidden absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-xl shadow-xl whitespace-nowrap z-50 pointer-events-none">
                Payments Ledger
              </span>
            </a>

            <a href="/exams" className="nav-link group relative" id="nav-exams">
              <FileCheck2 className="w-5 h-5 flex-shrink-0 transition-colors" />
              <span className="sidebar-text whitespace-nowrap">Exams & Grading</span>
              <span className="sidebar-tooltip hidden absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-xl shadow-xl whitespace-nowrap z-50 pointer-events-none">
                Exams & Grading
              </span>
            </a>

            <a href="/certificates" className="nav-link group relative" id="nav-certificates">
              <Award className="w-5 h-5 flex-shrink-0 transition-colors" />
              <span className="sidebar-text whitespace-nowrap">Certificates</span>
              <span className="sidebar-tooltip hidden absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-xl shadow-xl whitespace-nowrap z-50 pointer-events-none">
                Certificates
              </span>
            </a>

            <div className="sidebar-heading">Manager</div>

            <a href="/branches" className="nav-link group relative" id="nav-branches">
              <Building className="w-5 h-5 flex-shrink-0 transition-colors" />
              <span className="sidebar-text whitespace-nowrap">Branches</span>
              <span className="sidebar-tooltip hidden absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-xl shadow-xl whitespace-nowrap z-50 pointer-events-none">
                Branches
              </span>
            </a>

            <a href="/rooms" className="nav-link group relative" id="nav-rooms">
              <Building2 className="w-5 h-5 flex-shrink-0 transition-colors" />
              <span className="sidebar-text whitespace-nowrap">Rooms & Faculty</span>
              <span className="sidebar-tooltip hidden absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-xl shadow-xl whitespace-nowrap z-50 pointer-events-none">
                Rooms & Faculty
              </span>
            </a>

            <a href="/reports" className="nav-link group relative" id="nav-reports">
              <ChartColumn className="w-5 h-5 flex-shrink-0 transition-colors" />
              <span className="sidebar-text whitespace-nowrap">Reports & Analytics</span>
              <span className="sidebar-tooltip hidden absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-xl shadow-xl whitespace-nowrap z-50 pointer-events-none">
                Reports & Analytics
              </span>
            </a>
            <a href="/users" className="nav-link group relative" id="nav-users">
              <ShieldCheck className="w-5 h-5 flex-shrink-0 transition-colors" />
              <span className="sidebar-text whitespace-nowrap">Users & Roles</span>
              <span className="sidebar-tooltip hidden absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-xl shadow-xl whitespace-nowrap z-50 pointer-events-none">
                Users & Roles
              </span>
            </a>

            <a href="/settings" className="nav-link group relative" id="nav-settings">
              <Settings className="w-5 h-5 flex-shrink-0 transition-colors" />
              <span className="sidebar-text whitespace-nowrap">Settings</span>
              <span className="sidebar-tooltip hidden absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-xl shadow-xl whitespace-nowrap z-50 pointer-events-none">
                Settings
              </span>
            </a>
          </nav>

          <div className="p-3 border-t border-slate-100 bg-white">
            <div className="sidebar-profile-full border border-slate-200/80 bg-slate-50/70 rounded-2xl p-2.5 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="relative flex-shrink-0">
                  <div className="w-8 h-8 rounded-full bg-slate-900 text-emerald-400 font-bold flex items-center justify-center text-xs shadow-xs">
                    <User className="w-4 h-4" />
                  </div>
                  <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white"></span>
                </div>
                <div className="min-w-0 overflow-hidden">
                  <span
                    id="sidebar-user-name"
                    className="block text-xs font-bold text-slate-900 truncate leading-tight"
                  >
                    Manager
                  </span>
                  <span
                    id="sidebar-user-role"
                    className="block text-xs text-slate-400 truncate leading-tight mt-0.5"
                  >
                    Manager
                  </span>
                </div>
              </div>
              <button
                onClick={() => {
                  logout()
                }}
                title="Sign Out"
                className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-white transition-all flex-shrink-0 shadow-xs"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>

            <div className="sidebar-profile-mini flex items-center justify-center">
              <button
                onClick={() => {
                  logout()
                }}
                title="Click to Sign Out"
                className="relative group w-10 h-10 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-center text-slate-600 hover:text-rose-600 hover:bg-rose-50 transition"
              >
                <div className="w-7 h-7 rounded-full bg-slate-900 text-emerald-400 font-bold flex items-center justify-center text-xs">
                  <User className="w-3.5 h-3.5" />
                </div>
                <span className="sidebar-tooltip hidden absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-xl shadow-xl whitespace-nowrap z-50 pointer-events-none">
                  Sign Out
                </span>
              </button>
            </div>
          </div>
        </aside>

        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <header className="topbar flex items-center justify-between gap-3 px-4 md:px-6 py-3 z-20">
            <div className="flex items-center gap-4 topbar-title-wrap">
              <button
                id="sidebar-toggle"
                onClick={() => {
                  toggleMobileSidebar()
                }}
                className="btn btn-ghost lg:hidden"
                aria-label="Open navigation"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="topbar-title-wrap">
                <h1 id="page-title">Dashboard</h1>
                <p id="page-subtitle">Tanaad College - Center of Leading IT & Technology</p>
              </div>
            </div>

            <div className="flex items-center gap-3 topbar-actions">
              <span
                id="intake-scope-wrap"
                className="flex items-center gap-2 text-sm"
                style={{ color: 'var(--text-2)' }}
              >
                <span className="font-semibold">Intake:</span>
                <span id="intake-scope-slot" style={{ minWidth: '180px' }}>
                  <Outlet name="intake-scope-slot" />
                </span>
              </span>
              <ActionMenu
                trigger={
                  <button
                    type="button"
                    id="quick-add-btn"
                    className="btn btn-secondary"
                    aria-label="Quick add"
                  >
                    <i className="fa-solid fa-plus" aria-hidden />
                    <span className="quick-add-text">Quick add</span>{' '}
                    <i className="fa-solid fa-chevron-down quick-add-chevron" aria-hidden />
                  </button>
                }
                items={[
                  { label: 'New student', icon: 'fa-user-plus', onClick: () => openStudentForm() },
                  { label: 'Record payment', icon: 'fa-dollar-sign', onClick: () => openPaymentForm() },
                ]}
              />
              <ActionMenu
                trigger={
                  <button type="button" id="user-menu-btn" className="btn btn-ghost" aria-label="User menu">
                    <span className="avatar" id="topbar-avatar">
                      A
                    </span>
                  </button>
                }
                items={[
                  { label: 'Settings', icon: 'fa-gear', onClick: () => navigate('settings') },
                  { label: 'Sign out', icon: 'fa-right-from-bracket', onClick: logout },
                ]}
              />
            </div>
          </header>

          <div
            id="toast-container"
            aria-live="polite"
            className="fixed top-4 right-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none"
          >
            <Notifications />
          </div>

          <main id="main-view" className="flex-1 overflow-y-auto custom-scrollbar">
            <Outlet name="main-view" />
          </main>
        </div>
      </div>

      <nav className="bottom-nav" aria-label="Primary">
        <button
          type="button"
          className="bottom-nav-item"
          data-bottom-view="dashboard"
          onClick={() => {
            navigate('dashboard')
          }}
        >
          <span className="bn-icon">
            <i className="fa-solid fa-table-cells-large" aria-hidden="true"></i>
          </span>
          <span>Dashboard</span>
        </button>
        <button
          type="button"
          className="bottom-nav-item"
          data-bottom-view="students"
          onClick={() => {
            navigate('students')
          }}
        >
          <span className="bn-icon">
            <i className="fa-solid fa-graduation-cap" aria-hidden="true"></i>
          </span>
          <span>Students</span>
        </button>
        <button
          type="button"
          className="bottom-nav-item"
          data-bottom-view="payments"
          onClick={() => {
            navigate('payments')
          }}
        >
          <span className="bn-icon">
            <i className="fa-solid fa-wallet" aria-hidden="true"></i>
          </span>
          <span>Payments</span>
        </button>
        <button
          type="button"
          className="bottom-nav-item"
          data-bottom-view="attendance"
          onClick={() => {
            navigate('attendance')
          }}
        >
          <span className="bn-icon">
            <i className="fa-solid fa-clipboard-check" aria-hidden="true"></i>
          </span>
          <span>Attendance</span>
        </button>
        <button
          type="button"
          className="bottom-nav-item"
          data-bottom-view="more"
          aria-haspopup="true"
          onClick={() => {
            toggleMobileSidebar(true)
          }}
        >
          <span className="bn-icon">
            <i className="fa-solid fa-bars" aria-hidden="true"></i>
          </span>
          <span>More</span>
        </button>
      </nav>

      <div
        id="modal-backdrop"
        className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-40 hidden flex items-center justify-center"
      >
        <div
          id="modal-container"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-title"
          className="fk-modal-md"
        >
          <Outlet name="modal-container" />
        </div>
      </div>

      <div
        id="receipt-modal"
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 bg-slate-900/70 z-50 hidden flex items-center justify-center p-4 overflow-y-auto"
      >
        <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 border border-slate-200 text-slate-900">
          <div className="text-center pb-4 border-b border-slate-200">
            <img
              src="/images/tanaad-logo.jpg"
              alt="Logo"
              className="w-16 h-16 rounded-full mx-auto mb-2 border border-emerald-500 shadow"
            />
            <h3 className="text-lg font-black text-slate-900 tracking-wide uppercase">TANAAD COLLEGE</h3>
            <p className="text-xs font-semibold text-emerald-700 tracking-wider">
              Center of Leading IT & Technology
            </p>
            <div className="mt-2 inline-block px-3 py-0.5 bg-slate-100 text-xs font-bold text-slate-700 rounded-full border border-slate-300 uppercase">
              Official Payment Receipt
            </div>
          </div>

          <div className="py-4 space-y-2 text-xs">
            <div className="flex justify-between py-1 border-b border-dashed border-slate-200">
              <span className="text-slate-500 font-medium">Receipt Number:</span>
              <span id="rcpt-num" className="font-mono font-bold text-slate-900">
                —
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-dashed border-slate-200">
              <span className="text-slate-500 font-medium">Payment Date:</span>
              <span id="rcpt-date" className="font-semibold text-slate-800">
                —
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-dashed border-slate-200">
              <span className="text-slate-500 font-medium">Student ID:</span>
              <span id="rcpt-student-id" className="font-mono font-bold text-emerald-700">
                —
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-dashed border-slate-200">
              <span className="text-slate-500 font-medium">Student Name:</span>
              <span id="rcpt-student-name" className="font-bold text-slate-900">
                —
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-dashed border-slate-200">
              <span className="text-slate-500 font-medium">Program / Course:</span>
              <span id="rcpt-course" className="font-semibold text-slate-800">
                —
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-dashed border-slate-200">
              <span className="text-slate-500 font-medium">Intake Cohort:</span>
              <span id="rcpt-intake" className="font-semibold text-slate-800">
                —
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-dashed border-slate-200">
              <span className="text-slate-500 font-medium">Payment Method:</span>
              <span id="rcpt-method" className="font-semibold text-slate-800">
                Cash
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-dashed border-slate-200">
              <span className="text-slate-500 font-medium">Paid So Far:</span>
              <span id="rcpt-paid-so-far" className="font-semibold text-slate-700">
                $0.00
              </span>
            </div>
            <div className="flex justify-between py-2 bg-emerald-50 px-3 rounded-lg border border-emerald-200 my-2">
              <span className="text-emerald-900 font-bold text-sm">AMOUNT PAID:</span>
              <span id="rcpt-amount" className="text-emerald-700 font-black text-base">
                $0.00
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-dashed border-slate-200">
              <span className="text-slate-500 font-medium">Due Now:</span>
              <span id="rcpt-due-now" className="font-bold text-rose-600 text-sm">
                $0.00
              </span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-slate-500 font-medium">Recorded By:</span>
              <span id="rcpt-recorded-by" className="font-semibold text-slate-800">
                Manager
              </span>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 text-center space-y-3">
            <p className="text-xs text-slate-400 italic">
              Thank you for studying at Tanaad College. This receipt is computer generated and valid without
              stamp.
            </p>
            <div className="flex gap-3 justify-center no-print">
              <button
                onClick={() => {
                  printReceipt()
                }}
                className="btn btn-primary"
              >
                <i className="fa-solid fa-print"></i> Print Receipt
              </button>
              <button
                onClick={() => {
                  closeReceiptModal()
                }}
                className="btn btn-secondary"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </div>

      <div id="print-area" aria-hidden="true">
        <Outlet name="print-area" />
      </div>
    </>
  )
}
