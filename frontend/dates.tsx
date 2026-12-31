import { dateInputValue, fmtDate, num } from './format'
import { inputCls } from './fields'
import { mount } from './runtime'

export { dateInput, timeInput }

function calendarDateValue(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function calendarDateLabel(iso: string) {
  return fmtDate(iso + 'T12:00:00')
}

// DatePicker: shows "16 Dec 2026", stores the same ISO value as before.
function dateInput(
  name,
  value: string | number = '',
  attrs: Record<string, any> = {},
  opts: Record<string, any> = {},
) {
  const iso = dateInputValue(value)
  const { required, disabled, ...cleanAttrs } = attrs
  return (
    <span className="fk-date" style={{ display: 'block' }}>
      <input
        type="hidden"
        name={name}
        defaultValue={iso}
        className="fk-date-value"
        {...(required ? { 'data-fk-required': '1' } : {})}
        {...cleanAttrs}
        onInput={cleanAttrs.onChange || cleanAttrs.onInput}
        {...(opts.onChange ? { onInput: opts.onChange } : {})}
      />
      <input
        type="text"
        readOnly
        defaultValue={iso ? calendarDateLabel(iso) : ''}
        placeholder={opts.placeholder || 'Select date'}
        className={`${inputCls} fk-date-text`}
        aria-label={opts.ariaLabel || 'Date'}
        aria-haspopup="dialog"
        {...(disabled ? { disabled: true } : {})}
        onClick={(event) => {
          fkDateToggle(event.currentTarget)
        }}
        onKeyDown={(event) => {
          fkDateKey(event, event.currentTarget)
        }}
      />
      {iso && !required && !disabled ? (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Clear date"
          className="fk-clear has-value"
          onClick={(event) => {
            fkDateClear(event.currentTarget)
          }}
        >
          <i className="fa-solid fa-xmark" aria-hidden="true"></i>
        </button>
      ) : (
        ''
      )}
      <i className="fa-regular fa-calendar fk-chevron" aria-hidden="true"></i>
      <span className="fk-date-pop hidden" role="dialog" aria-label="Choose date"></span>
    </span>
  )
}
function fkDateKey(event, input) {
  if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
    event.preventDefault()
    fkDateToggle(input)
  }
}
function fkDateToggle(input) {
  const root = input.closest('.fk-date')
  const pop = root?.querySelector('.fk-date-pop')
  if (!pop || input.disabled) return
  const wasHidden = pop.classList.contains('hidden')
  document.querySelectorAll('.fk-date-pop').forEach((p) => p.classList.add('hidden'))
  if (!wasHidden) return
  const iso = root.querySelector('.fk-date-value').value
  const base = iso ? new Date(iso + 'T12:00:00') : new Date()
  pop.dataset.year = base.getFullYear()
  pop.dataset.month = base.getMonth()
  fkRenderDatePop(root)
  pop.classList.remove('hidden')
  const rect = root.getBoundingClientRect()
  pop.style.top = rect.bottom + 340 > window.innerHeight && rect.top > 340 ? 'auto' : ''
  pop.style.bottom = rect.bottom + 340 > window.innerHeight && rect.top > 340 ? 'calc(100% + 4px)' : ''
}
function fkRenderDatePop(root) {
  const pop = root.querySelector('.fk-date-pop')
  const year = num(pop.dataset.year),
    month = num(pop.dataset.month)
  const selected = root.querySelector('.fk-date-value').value
  const now = new Date()
  const today = calendarDateValue(now.getFullYear(), now.getMonth(), now.getDate())
  const first = new Date(year, month, 1)
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const offset = (first.getDay() + 1) % 7 // week starts Saturday
  const title = first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
  let cells = ['Sa', 'Su', 'Mo', 'Tu', 'We', 'Th', 'Fr'].map((d) => <span className="fk-date-dow">{d}</span>)
  cells.push(...Array.from({ length: offset }, () => <span></span>))
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = calendarDateValue(year, month, day)
    cells.push(
      <button
        type="button"
        className={`fk-date-day${iso === today ? ' fk-today' : ''}`}
        aria-selected={iso === selected}
        aria-label={calendarDateLabel(iso)}
        onClick={(event) => {
          fkDatePick(event.currentTarget, iso)
        }}
      >
        {day}
      </button>,
    )
  }
  mount(
    pop,
    <>
      <span className="fk-date-head">
        <button
          type="button"
          className="fk-date-nav"
          aria-label="Previous month"
          onClick={(event) => {
            fkDateNav(event.currentTarget, -1)
          }}
        >
          <i className="fa-solid fa-chevron-left"></i>
        </button>
        <strong>{title}</strong>
        <button
          type="button"
          className="fk-date-nav"
          aria-label="Next month"
          onClick={(event) => {
            fkDateNav(event.currentTarget, 1)
          }}
        >
          <i className="fa-solid fa-chevron-right"></i>
        </button>
      </span>
      <span className="fk-date-grid">{cells}</span>
      <span className="fk-date-foot">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={(event) => {
            fkDatePick(event.currentTarget, today)
          }}
        >
          Today
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={(event) => {
            fkDateClear(event.currentTarget)
          }}
        >
          Clear
        </button>
      </span>
    </>,
  )
}
function fkDateNav(button: HTMLButtonElement, delta: number) {
  const root = button.closest('.fk-date')
  const pop = root?.querySelector<HTMLElement>('.fk-date-pop')
  if (!pop) return
  const label = button.getAttribute('aria-label')
  const nextMonth = new Date(num(pop.dataset.year), num(pop.dataset.month) + delta, 1)
  pop.dataset.year = String(nextMonth.getFullYear())
  pop.dataset.month = String(nextMonth.getMonth())
  fkRenderDatePop(root)
  pop.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)?.focus({ preventScroll: true })
}
function fkDatePick(button, iso) {
  const root = button.closest('.fk-date')
  const hidden = root.querySelector('.fk-date-value')
  const text = root.querySelector('.fk-date-text')
  hidden.value = iso
  text.value = calendarDateLabel(iso)
  root.querySelector('.fk-date-pop').classList.add('hidden')
  hidden.dispatchEvent(new Event('input', { bubbles: true }))
  text.focus()
}
function fkDateClear(button) {
  const root = button.closest('.fk-date')
  const hidden = root.querySelector('.fk-date-value')
  const text = root.querySelector('.fk-date-text')
  hidden.value = ''
  text.value = ''
  root.querySelector('.fk-date-pop')?.classList.add('hidden')
  button.classList?.remove('has-value')
  hidden.dispatchEvent(new Event('input', { bubbles: true }))
  text.focus()
}
// Month picker (payments monthly tracking): shows "Dec 2026", stores YYYY-MM.
function timeInput(name, value: string | number = '', attrs: Record<string, any> = {}) {
  return <input name={name} type="time" defaultValue={value} className={inputCls} {...attrs} />
}
document.addEventListener('click', (event) => {
  // Month navigation can replace the clicked button before the event reaches document.
  const insideCalendar = event
    .composedPath()
    .some((node) => node instanceof Element && node.matches('.fk-date'))
  if (!insideCalendar) {
    document.querySelectorAll('.fk-date-pop').forEach((p) => p.classList.add('hidden'))
  }
})
// Segmented / option-tile arrow-key navigation (radiogroups).
document.addEventListener('keydown', (event) => {
  const button = (event.target as HTMLElement).closest?.('.fk-seg button, .fk-tile')
  if (!button || !['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key)) return
  event.preventDefault()
  const group = [...button.parentElement.querySelectorAll('button')]
  const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1
  const next = group[(group.indexOf(button as HTMLButtonElement) + delta + group.length) % group.length]
  next.focus()
  next.click()
})
