import '@fortawesome/fontawesome-free/css/fontawesome.min.css'
import { createRoot } from 'react-dom/client'
import * as Alert from '@radix-ui/react-alert-dialog'
import {
  Trash2,
  Pencil,
  ArrowLeftRight,
  CircleAlert,
  GraduationCap,
  BookOpen,
  CalendarDays,
  Wallet,
  Scale,
  Users,
} from 'lucide-react'
import './design.css'

type Student = {
  id: number
  name: string
  initials: string
  identity: string
  phone: string
  course: string
  schedule: string
  branch: string
  noTime: boolean
  paid: string
  progress: number
  stage: string
  due: string
  overdue: boolean
  status: string
  payment: string
  enrollment?: number
  selected: boolean
}
type Actions = {
  view(id: number): void
  edit(id: number): void
  transfer(id: number): void
  remove?: (id: number) => void
  select(id: number, checked: boolean): void
}

function Status({ text }: { text: string }) {
  const tone = /^(Paid|Active)$/.test(text)
    ? 'positive'
    : /^(Unpaid|Overdue|Inactive)$/.test(text)
      ? 'negative'
      : /^(Suspended|Partial)$/.test(text)
        ? 'pending'
        : ''
  return <span className={'tag ' + tone}>{text || '—'}</span>
}

function StudentRow({ s, actions }: { s: Student; actions: Actions }) {
  return (
    <article className="directory-row" onClick={() => actions.view(s.id)}>
      <div className="identity">
        <label onClick={(event) => event.stopPropagation()}>
          <input
            type="checkbox"
            data-enrollment-check="1"
            data-enrollment={s.enrollment}
            disabled={!s.enrollment}
            defaultChecked={s.selected}
            aria-label={'Select ' + s.name}
            onChange={(event) => s.enrollment && actions.select(s.enrollment, event.target.checked)}
          />
        </label>
        <span className="portrait" aria-hidden>
          {s.initials}
        </span>
        <div>
          <button
            onClick={(event) => {
              event.stopPropagation()
              actions.view(s.id)
            }}
          >
            {s.name}
          </button>
          <small>{s.identity}</small>
          <small>{s.phone}</small>
        </div>
      </div>
      <div className="program">
        <strong>{s.course}</strong>
        <small>{s.schedule}</small>
        <small>{s.branch}</small>
        {s.noTime && <span className="tag pending">No time assigned</span>}
      </div>
      <div className="fees">
        <strong>{s.paid} paid</strong>
        {s.stage && (
          <>
            <progress max="100" value={s.progress} aria-label="Stages paid" />
            <small>{s.stage}</small>
          </>
        )}
        <small className={s.overdue ? 'due' : ''}>{s.due}</small>
      </div>
      <div className="statuses">
        <Status text={s.status} />
        <Status text={s.payment} />
      </div>
      <div className="directory-tools" onClick={(event) => event.stopPropagation()}>
        <button title="Edit student" onClick={() => actions.edit(s.id)}>
          <Pencil />
        </button>
        <button title="Transfer branch" onClick={() => actions.transfer(s.id)}>
          <ArrowLeftRight />
        </button>
        {actions.remove && (
          <button title="Delete student" onClick={() => actions.remove?.(s.id)}>
            <Trash2 />
          </button>
        )}
      </div>
    </article>
  )
}

export function studentDirectory(rows: Student[], actions: Actions) {
  return (
    <div id="directory">
      <section aria-label="Student directory" className="directory">
        <div className="directory-head">
          <span>Student & contact</span>
          <span>Course & branch</span>
          <span>Fees</span>
          <span>Status / payment</span>
          <span>Actions</span>
        </div>
        {rows.map((s) => (
          <StudentRow key={s.id} s={s} actions={actions} />
        ))}
      </section>
    </div>
  )
}

const icons = [GraduationCap, Users, Wallet, Scale, BookOpen, CalendarDays]
export function dashboardOverview(metrics: [string, string, string | number, string][], active: number) {
  const total = Number(metrics[0][2])
  const share = total > 0 ? Math.round((active * 100) / total) : 0
  return (
    <div id="overview">
      <section className="metrics" aria-label="College overview">
        {metrics.map(([, label, value, hint], index) => {
          const Icon = icons[index]
          return (
            <article key={label}>
              <span>
                <Icon size={21} />
              </span>
              <div>
                <h3>{label}</h3>
                <strong>{value}</strong>
                <small>{hint}</small>
              </div>
              {index === 0 && total > 0 && (
                <div className="active-share" aria-label={share + '% active'}>
                  <svg viewBox="0 0 40 40" aria-hidden="true">
                    <circle cx="20" cy="20" r="17" stroke="#fff" />
                    <circle
                      cx="20"
                      cy="20"
                      r="17"
                      stroke="currentColor"
                      pathLength="100"
                      strokeDasharray={share + ' 100'}
                      transform="rotate(-90 20 20)"
                    />
                  </svg>
                  {share}%
                </div>
              )}
            </article>
          )
        })}
      </section>
    </div>
  )
}

export function confirmDialog(title: string, message: string, label: string, cancel = 'Cancel') {
  const danger = /delete|discard|void|revoke|remove/i.test(label + ' ' + title)
  const Icon = /delete|remove/i.test(title + ' ' + label) ? Trash2 : CircleAlert
  const previous = document.activeElement
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  return new Promise<boolean>((resolve) => {
    let approved = false
    root.render(
      <Alert.Root
        defaultOpen
        onOpenChange={(open) => {
          if (!open)
            queueMicrotask(() => {
              root.unmount()
              host.remove()
              if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
              resolve(approved)
            })
        }}
      >
        <Alert.Portal>
          <Alert.Overlay className="confirm-shade" />
          <Alert.Content className={'confirm-panel' + (danger ? ' destructive' : '')}>
            <span>
              <Icon size={22} />
            </span>
            <Alert.Title>{title}</Alert.Title>
            <Alert.Description>{message}</Alert.Description>
            <footer>
              <Alert.Cancel className="btn btn-secondary">{cancel}</Alert.Cancel>
              <Alert.Action
                className={'btn ' + (danger ? 'btn-destructive' : 'btn-primary')}
                onClick={() => {
                  approved = true
                }}
              >
                {label}
              </Alert.Action>
            </footer>
          </Alert.Content>
        </Alert.Portal>
      </Alert.Root>,
    )
  })
}
