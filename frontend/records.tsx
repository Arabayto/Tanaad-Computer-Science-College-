import { Ellipsis, type LucideIcon } from 'lucide-react'
import { useRef, type ComponentProps, type ReactNode } from 'react'
import { ActionMenu } from './actions'
import { initials } from './format'

export function FeatureHead({
  title,
  description,
  children,
}: {
  title: string
  description?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="feature-head">
      <div>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {children && <div className="feature-actions">{children}</div>}
    </div>
  )
}

export function FeatureStats({
  items,
  label,
}: {
  items: { label: string; value: ReactNode; Icon: LucideIcon }[]
  label: string
}) {
  return (
    <div className="feature-stats" role="group" aria-label={label}>
      {items.map(({ label, value, Icon }) => (
        <div key={label} className="feature-stat">
          <span className="record-avatar">
            <Icon size={16} aria-hidden="true" />
          </span>
          <div>
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        </div>
      ))}
    </div>
  )
}

export function RecordIdentity({
  name,
  detail,
  action,
}: {
  name: string
  detail?: ReactNode
  action?: () => void
}) {
  return (
    <div className="record-identity">
      <span className="record-avatar" aria-hidden="true">
        {initials(name)}
      </span>
      <div>
        {action ? (
          <button type="button" className="record-title" onClick={action}>
            {name}
          </button>
        ) : (
          <strong>{name}</strong>
        )}
        {detail && <small className="record-detail">{detail}</small>}
      </div>
    </div>
  )
}

export function RecordActions({
  label,
  items,
}: {
  label: string
  items: ComponentProps<typeof ActionMenu>['items']
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  if (!items.length) return null
  return (
    <ActionMenu
      trigger={
        <button
          type="button"
          className="row-action-btn record-menu-button"
          title={label}
          aria-label={label}
          ref={trigger}
        >
          <Ellipsis size={18} aria-hidden="true" />
        </button>
      }
      items={items.map((item) => ({
        ...item,
        onClick: () => {
          trigger.current?.focus({ preventScroll: true })
          item.onClick()
        },
      }))}
    />
  )
}
