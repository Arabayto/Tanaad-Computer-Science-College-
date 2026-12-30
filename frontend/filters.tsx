import { currentView } from './navigation'
import { useState, type ReactNode } from 'react'

export { syncBottomNav }

function syncBottomNav(view = currentView()) {
  const main = ['dashboard', 'students', 'payments', 'attendance']
  document.querySelectorAll('.bottom-nav-item').forEach((item) => {
    const target = (item as HTMLElement).dataset.bottomView
    if (target !== 'more') {
      const side = document.getElementById('nav-' + target)
      ;(item as HTMLElement).style.display = side && side.style.display === 'none' ? 'none' : ''
    }
    const active = target === view || (target === 'more' && !main.includes(view))
    item.classList.toggle('bn-active', active)
    if (active && target !== 'more') item.setAttribute('aria-current', 'page')
    else item.removeAttribute('aria-current')
  })
}
const expanded = new Set<string>()
export function Filters({ name, active, children }: { name: string; active: number; children: ReactNode }) {
  const [open, setOpen] = useState(expanded.has(name))
  return (
    <>
      <button
        type="button"
        className="filters-toggle"
        aria-expanded={open}
        aria-controls={'filters-' + name}
        onClick={() => {
          if (open) expanded.delete(name)
          else expanded.add(name)
          setOpen(!open)
        }}
      >
        <i className="fa-solid fa-filter" aria-hidden="true" /> Filters
        {active > 0 && <span className="filters-count">{active}</span>}
      </button>
      <div id={'filters-' + name} className={'mobile-filters' + (open ? ' open' : '')}>
        {children}
      </div>
    </>
  )
}
