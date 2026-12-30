import { Fragment, useSyncExternalStore, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'

function channel() {
  let snapshot = { revision: 0, children: null as ReactNode }
  const listeners = new Set<() => void>()
  return {
    read: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    update(children: ReactNode) {
      snapshot = { revision: snapshot.revision + 1, children }
      listeners.forEach((listener) => listener())
    },
  }
}

const regions = {
  'main-view': channel(),
  'modal-container': channel(),
  'intake-scope-slot': channel(),
  'print-area': channel(),
  login: channel(),
}
type Region = keyof typeof regions
export function Outlet({ name }: { name: Region }) {
  const store = regions[name]
  const { children, revision } = useSyncExternalStore(store.subscribe, store.read)
  return <Fragment key={revision}>{children}</Fragment>
}

let fieldId = 0
function associateLabels(host: Element) {
  for (const label of host.querySelectorAll<HTMLLabelElement>('.fk-label:not([for])')) {
    const control = label.parentElement?.querySelector<HTMLElement>('.fk-control')
    if (control) label.htmlFor = control.id ||= 'control-' + ++fieldId
  }
}
export function display(region: Region, children: ReactNode) {
  flushSync(() => regions[region].update(children))
  associateLabels(document.getElementById(region) ?? document.body)
}

// A changing preview, calendar, or dependent field must not reset the rest of
// a partially completed form. Its host lives only as long as that form.
const widgets = new WeakMap<Element, Root>()
export function mount(host: Element, content: ReactNode) {
  if (Object.hasOwn(regions, host.id)) return display(host.id as Region, content)
  let root = widgets.get(host)
  if (!root) {
    root = createRoot(host)
    widgets.set(host, root)
  }
  flushSync(() => root.render(<Fragment key={++fieldId}>{content}</Fragment>))
  associateLabels(host)
}
