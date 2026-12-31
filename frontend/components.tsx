import '@fortawesome/fontawesome-free/css/fontawesome.min.css'
import { createRoot } from 'react-dom/client'
import * as Alert from '@radix-ui/react-alert-dialog'
import { Trash2, Pencil, CircleAlert } from 'lucide-react'
import { RecordIdentity, RecordActions } from './records'
import './design.css'

type Student = {
  id: number
  name: string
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
    <article className="directory-row">
      <div className="identity">
        {s.enrollment && (
          <label>
            <input
              type="checkbox"
              data-enrollment-check="1"
              data-enrollment={s.enrollment}
              defaultChecked={s.selected}
              aria-label={'Select ' + s.name}
              onChange={(event) => actions.select(s.enrollment, event.target.checked)}
            />
          </label>
        )}
        <RecordIdentity
          name={s.name}
          detail={
            <>
              {s.identity}
              <br />
              {s.phone}
            </>
          }
          action={() => actions.view(s.id)}
        />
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
      <div className="directory-tools">
        <button
          type="button"
          title="Edit student"
          aria-label={`Edit ${s.name}`}
          onClick={() => actions.edit(s.id)}
        >
          <Pencil aria-hidden="true" />
        </button>
        <RecordActions
          label={`Actions for ${s.name}`}
          items={[
            {
              label: 'Transfer branch',
              icon: 'fa-arrow-right-arrow-left',
              onClick: () => actions.transfer(s.id),
            },
            ...(actions.remove
              ? [
                  {
                    label: 'Delete student',
                    icon: 'fa-trash',
                    danger: true,
                    onClick: () => actions.remove(s.id),
                  },
                ]
              : []),
          ]}
        />
      </div>
    </article>
  )
}

export function studentDirectory(rows: Student[], actions: Actions) {
  return (
    <div id="directory">
      <section aria-label="Student directory" className="directory">
        <div className="directory-head">
          <span>Student</span>
          <span>Course & schedule</span>
          <span>Fees</span>
          <span>Status</span>
          <span>Actions</span>
        </div>
        {rows.map((s) => (
          <StudentRow key={s.id} s={s} actions={actions} />
        ))}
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
