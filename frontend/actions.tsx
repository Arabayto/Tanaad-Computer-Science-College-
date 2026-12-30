import * as Menu from '@radix-ui/react-dropdown-menu'
import { Eye, Pencil, Trash2, Ellipsis } from 'lucide-react'
import { type ReactElement, useRef } from 'react'
import { textInput } from './fields'
import { comboInput } from './combobox'
export { btn, primaryBtn, rowActions, filterControl, searchBox, filterChips, pageHeader }

function btn(
  label: string,
  onClick: React.MouseEventHandler<HTMLButtonElement>,
  tone = 'secondary',
  icon = '',
) {
  const variants = {
    green: 'primary',
    primary: 'primary',
    slate: 'secondary',
    secondary: 'secondary',
    dark: 'secondary',
    amber: 'secondary',
    ghost: 'ghost',
    red: 'ghost',
    destructive: 'destructive',
  }
  const variant = variants[tone] || 'secondary'
  return (
    <button type="button" onClick={onClick} className={`btn btn-${variant} btn-sm`}>
      {icon ? <i aria-hidden="true" className={`fa-solid ${icon}`}></i> : ''}
      {label}
    </button>
  )
}
function primaryBtn(label: string, onClick: React.MouseEventHandler<HTMLButtonElement>, icon = '') {
  return (
    <button type="button" onClick={onClick} className="btn btn-primary">
      {icon ? <i aria-hidden="true" className={`fa-solid ${icon}`}></i> : ''}
      {label}
    </button>
  )
}

const ROW_ICONS = { view: <Eye />, edit: <Pencil />, delete: <Trash2 /> }
type Action = { label: string; icon?: string; danger?: boolean; onClick: () => void }

export function ActionMenu({ trigger, items }: { trigger: ReactElement; items: Action[] }) {
  const selected = useRef(false)
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>{trigger}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          className="row-menu-list menu-surface"
          align="end"
          sideOffset={5}
          collisionPadding={12}
          onCloseAutoFocus={(event) => {
            if (selected.current) event.preventDefault()
            selected.current = false
          }}
        >
          {items.map((item, i) => (
            <Menu.Item
              key={i}
              asChild
              onSelect={() => {
                selected.current = true
                item.onClick()
              }}
            >
              <button type="button" className={item.danger ? 'menu-danger' : ''}>
                {item.icon && <i className={'fa-solid ' + item.icon} aria-hidden />}
                {item.label}
              </button>
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}

function rowActions(
  items: (Action | false | null)[],
  opts: { disabled?: Partial<Record<keyof typeof ROW_ICONS, string>> } = {},
) {
  const all = items.filter((item): item is Action => !!item)
  const slot = (item: Action) => {
    const l = item.label.toLowerCase()
    if (/^(view|receipt|students)/.test(l)) return 'view'
    if (/^edit/.test(l)) return 'edit'
    if (/^(delete|revoke|void|clear)/.test(l)) return 'delete'
    return 'more'
  }
  const bySlot: Partial<Record<keyof typeof ROW_ICONS, Action>> = {},
    overflow: Action[] = []
  for (const item of all) {
    const k = slot(item)
    if (k !== 'more' && !bySlot[k]) bySlot[k] = item
    else overflow.push(item)
  }
  const defaults = { view: 'View', edit: 'Edit', delete: 'Delete' }
  const btns = (['view', 'edit', 'delete'] as const).map((k) => {
    const item = bySlot[k]
    if (!item) {
      const reason = (opts.disabled || {})[k] || `${defaults[k]} not available`
      return (
        <button
          type="button"
          className="row-action-btn row-action-disabled"
          disabled
          title={reason}
          aria-label={reason}
          data-tooltip={reason}
        >
          {ROW_ICONS[k]}
        </button>
      )
    }
    return (
      <button
        type="button"
        className={`row-action-btn${item.danger || k === 'delete' ? ' row-action-danger' : ''}`}
        title={item.label}
        aria-label={item.label}
        data-tooltip={item.label}
        onClick={(event) => {
          event.stopPropagation()
          item.onClick()
        }}
      >
        {ROW_ICONS[k]}
      </button>
    )
  })
  // Menu always present: overflow actions, or the labelled row actions when
  // there is nothing extra (same handlers, readable on touch).
  const menuItems = overflow.length ? overflow : all
  return (
    <span className="row-actions">
      {btns}
      {menuItems.length > 0 && (
        <ActionMenu
          items={menuItems}
          trigger={
            <button type="button" className="row-action-btn" title="More actions" aria-label="More actions">
              <Ellipsis />
            </button>
          }
        />
      )}
    </span>
  )
}
function filterChips(chips) {
  const active = chips.filter((c) => c.value)
  if (!active.length) return ''
  return (
    <div className="flex flex-wrap gap-2 mb-3">
      {active.map((c) => (
        <span className="filter-chip">
          {c.label}: {c.value}
          <button type="button" aria-label={`Clear ${c.label} filter`} onClick={c.clear}>
            ×
          </button>
        </span>
      ))}
    </div>
  )
}
function pageHeader(title, hint, actionsContent: React.ReactNode = '') {
  // Page title lives in the top bar (single H1); this is the toolbar row.
  return (
    <div className="toolbar" aria-label={`${title} actions`}>
      <p className="text-sm" style={{ color: 'var(--text-2)' }}>
        {hint}
      </p>
      <span className="spacer"></span>
      {actionsContent}
    </div>
  )
}
function searchBox(value, onInput, placeholder) {
  return (
    <div className="fk-search">
      <i className="fa-solid fa-magnifying-glass fk-search-icon" aria-hidden="true"></i>
      {textInput('search', value, { onInput: onInput, placeholder: placeholder }, { ariaLabel: placeholder })}
    </div>
  )
}
// Toolbar filter: plain Select up to 12 options, searchable Combobox above.
function filterControl(name, label, value, options, onChange) {
  const normalized = options.map(([v, l]) => ({ value: v, label: l }))
  return (
    <div className="fk-toolbar-control">
      {comboInput(name, normalized, value, { placeholder: label, onChange })}
    </div>
  )
}
