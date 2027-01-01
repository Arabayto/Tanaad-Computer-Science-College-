import { Menu } from 'lucide-react'
import { Sidebar } from './Sidebar'
import { Outlet } from './runtime'
import { Notifications } from './notifications'
import { toggleMobileSidebar, navigate } from './navigation'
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

        <Sidebar />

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
            <div
              id="rcpt-fee-month-row"
              className="hidden flex justify-between py-1 border-b border-dashed border-slate-200"
            >
              <span className="text-slate-500 font-medium">Applied to</span>
              <span id="rcpt-fee-month" className="font-semibold text-slate-800">
                —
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
