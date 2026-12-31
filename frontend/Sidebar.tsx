import {
  Award,
  BookOpen,
  Building,
  Building2,
  CalendarClock,
  CalendarRange,
  ChartColumn,
  ChevronRight,
  ChevronsUpDown,
  ClipboardCheck,
  FileCheck2,
  GraduationCap,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Presentation,
  Settings,
  ShieldCheck,
  User,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react'
import { ActionMenu } from './actions'
import { logout } from './login'
import { navigate, toggleMobileSidebar, toggleSidebarCollapse } from './navigation'

type Link = [view: string, label: string, icon: LucideIcon]

const mainLinks: Link[] = [
  ['dashboard', 'Dashboard', LayoutDashboard],
  ['students', 'Students', GraduationCap],
]

const groups: { id: string; label: string; links: Link[] }[] = [
  {
    id: 'academics',
    label: 'Academics',
    links: [
      ['classes', 'Class Sections', Presentation],
      ['timetable', 'Timetable', CalendarClock],
      ['attendance', 'Attendance', ClipboardCheck],
      ['courses', 'Courses & Curricula', BookOpen],
      ['intakes', 'Intakes / Cohorts', CalendarRange],
      ['exams', 'Exams & Grading', FileCheck2],
      ['certificates', 'Certificates', Award],
    ],
  },
  {
    id: 'finance',
    label: 'Finance',
    links: [
      ['payments', 'Payments Ledger', Wallet],
      ['reports', 'Reports & Analytics', ChartColumn],
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    links: [
      ['branches', 'Branches', Building],
      ['rooms', 'Rooms & Faculty', Building2],
      ['users', 'Users & Roles', ShieldCheck],
      ['settings', 'Settings', Settings],
    ],
  },
]

function SidebarLink({ link: [view, label, Icon] }: { link: Link }) {
  return (
    <a id={`nav-${view}`} href={`/${view}`} className="nav-link" aria-label={label} title={label}>
      <Icon aria-hidden="true" />
      <span className="sidebar-text">{label}</span>
    </a>
  )
}

export function Sidebar() {
  return (
    <aside id="sidebar" className="flex flex-col flex-shrink-0 z-40 overflow-hidden">
      <div className="workspace-brand">
        <div className="sidebar-brand-full workspace-brand-lockup">
          <img src="/images/tanaad-logo.jpg" alt="" />
          <span>
            <strong>Tanaad College</strong>
            <small>Staff workspace</small>
          </span>
        </div>
        <button
          type="button"
          className="sidebar-brand-mini sidebar-icon-button"
          onClick={toggleSidebarCollapse}
          title="Expand sidebar"
          aria-label="Expand sidebar"
        >
          <PanelLeftOpen size={17} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="sidebar-brand-full sidebar-icon-button sidebar-collapse-control"
          onClick={toggleSidebarCollapse}
          title="Collapse sidebar"
          aria-label="Collapse sidebar"
        >
          <PanelLeftClose size={17} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="sidebar-icon-button sidebar-close-control"
          onClick={() => toggleMobileSidebar(false)}
          aria-label="Close navigation"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <nav
        id="workspace-navigation"
        className="flex-1 overflow-y-auto custom-scrollbar"
        aria-label="Staff navigation"
      >
        <div className="sidebar-main-links">
          {mainLinks.map((link) => (
            <SidebarLink key={link[0]} link={link} />
          ))}
        </div>
        {groups.map(({ id, label, links }) => (
          <div className="sidebar-nav-group" key={id}>
            <button
              type="button"
              className="sidebar-group-toggle"
              aria-expanded={id === 'academics'}
              aria-controls={`sidebar-group-${id}`}
              onClick={(event) => {
                const button = event.currentTarget
                button.setAttribute('aria-expanded', String(button.getAttribute('aria-expanded') !== 'true'))
              }}
            >
              <span>{label}</span>
              <ChevronRight size={14} aria-hidden="true" />
            </button>
            <div className="sidebar-group-links" id={`sidebar-group-${id}`}>
              {links.map((link) => (
                <SidebarLink key={link[0]} link={link} />
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="sidebar-account">
        <ActionMenu
          trigger={
            <button type="button" className="sidebar-account-trigger" aria-label="Account menu">
              <span className="sidebar-account-icon">
                <User size={17} aria-hidden="true" />
              </span>
              <span className="sidebar-text sidebar-account-label">
                <strong id="sidebar-user-name">Account</strong>
                <small id="sidebar-user-role" />
              </span>
              <ChevronsUpDown className="sidebar-text sidebar-account-chevron" size={15} aria-hidden="true" />
            </button>
          }
          items={[
            { label: 'Settings', icon: 'fa-gear', onClick: () => navigate('settings') },
            { label: 'Sign out', icon: 'fa-right-from-bracket', onClick: logout },
          ]}
        />
      </div>
    </aside>
  )
}
