import { useState, useRef, useId, useLayoutEffect, Fragment } from 'react'
import { selectInput, inputCls } from './fields'

type Choice = {
  value: string | number
  label: string
  sub?: string
  search?: string
  avatar?: string
  group?: string
  allowDuplicateLabel?: boolean
}
type Config = {
  placeholder?: string
  ariaLabel?: string
  required?: boolean
  disabled?: boolean
  forceCombo?: boolean
  onChange?: (event: { currentTarget: HTMLInputElement | HTMLSelectElement }) => void
}
function dedupeComboOptions(options: Choice[]) {
  const seenValues = new Set(),
    seenLabels = new Set(),
    out = []
  for (const o of options || []) {
    const value = o?.value ?? ''
    const label = String(o?.label ?? '')
    if (!label) continue
    const valueKey = String(value),
      labelKey = label.toLowerCase()
    if (seenValues.has(valueKey)) continue
    if (seenLabels.has(labelKey) && !o.allowDuplicateLabel) continue
    seenValues.add(valueKey)
    seenLabels.add(labelKey)
    out.push({
      value,
      label,
      sub: o.sub || '',
      search: o.search || '',
      avatar: o.avatar || '',
      group: o.group || '',
    })
  }
  return out
}
export function comboInput(
  name: string,
  options: Choice[],
  selected: string | number = '',
  opts: Config = {},
) {
  const normalized = dedupeComboOptions(options)
  // Searchable combobox only for lists with more than 12 options;
  // shorter lists use the plain Select with the same look.
  if (!opts.forceCombo && normalized.length <= 12) {
    const attrs = { required: opts.required, disabled: opts.disabled, onChange: opts.onChange }
    return selectInput(name, normalized, selected, attrs, {
      placeholder: opts.placeholder || 'Select…',
      ariaLabel: opts.ariaLabel,
      required: !!opts.required,
    })
  }
  return <Combo name={name} options={normalized} selected={selected} config={opts} />
}

function Combo({
  name,
  options,
  selected,
  config,
}: {
  name: string
  options: Choice[]
  selected: string | number
  config: Config
}) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const carrier = useRef<HTMLInputElement>(null)
  const [choice, setChoice] = useState(options.find((o) => String(o.value) === String(selected)))
  const [term, setTerm] = useState<string | null>(null)
  const [index, setIndex] = useState(0)
  const [up, setUp] = useState(false)
  const open = term !== null
  const words = (term ?? '').trim().toLowerCase().split(/\s+/)
  const matches = options.filter((o) =>
    words.every((w) => [o.label, o.sub, o.search].join(' ').toLowerCase().includes(w)),
  )
  function show() {
    const rect = input.current.getBoundingClientRect()
    setUp(rect.bottom + 270 > window.innerHeight && rect.top > 270)
    setTerm('')
    setIndex(Math.max(0, options.indexOf(choice)))
  }
  function choose(option?: Choice) {
    setChoice(option)
    setTerm(null)
    const hidden = carrier.current
    hidden.value = String(option?.value ?? '')
    hidden.dispatchEvent(new Event('change', { bubbles: true }))
    config.onChange?.({ currentTarget: hidden })
  }
  useLayoutEffect(() => {
    if (open) document.getElementById(id + '-' + index)?.scrollIntoView({ block: 'nearest' })
  }, [open, index, term, id])
  return (
    <div className="combo fk-combo" data-required={config.required}>
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-label={config.ariaLabel}
        className={'combo-text ' + inputCls}
        disabled={config.disabled}
        autoComplete="off"
        spellCheck={false}
        aria-controls={id}
        aria-expanded={open}
        aria-autocomplete="list"
        aria-activedescendant={open && matches[index] ? id + '-' + index : undefined}
        placeholder={config.placeholder || 'Select…'}
        value={term ?? choice?.label ?? ''}
        onFocus={show}
        onClick={() => {
          if (!open) show()
        }}
        onBlur={() => setTerm(null)}
        onChange={(event) => {
          setTerm(event.target.value)
          setIndex(0)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) {
            event.stopPropagation()
            event.preventDefault()
            setTerm(null)
          }
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault()
            if (!open) show()
            else if (matches.length)
              setIndex((index + matches.length + (event.key === 'ArrowDown' ? 1 : -1)) % matches.length)
          }
          if (event.key === 'Enter' && open) {
            event.preventDefault()
            if (matches[index]) choose(matches[index])
          }
        }}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label="Clear selection"
        disabled={config.disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => choose()}
        className={'combo-clear fk-clear ' + (choice?.value ? 'has-value' : '')}
      >
        <i className="fa-solid fa-xmark" />
      </button>
      <button
        type="button"
        tabIndex={-1}
        aria-label="Toggle options"
        disabled={config.disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (open) setTerm(null)
          else {
            input.current.focus()
            show()
          }
        }}
        className="combo-chevron fk-chevron-btn"
      >
        <i className="fa-solid fa-chevron-down" />
      </button>
      <input ref={carrier} type="hidden" name={name} value={choice?.value ?? ''} className="combo-value" />
      {open && (
        <div
          id={id}
          role="listbox"
          style={{ [up ? 'bottom' : 'top']: 'calc(100% + 4px)' }}
          className="combo-list absolute left-0 right-0 z-50 max-h-64 overflow-y-auto custom-scrollbar bg-white border border-slate-200 rounded-xl shadow-xl py-1"
        >
          {matches.map((o, i) => (
            <Fragment key={o.value}>
              {o.group && matches[i - 1]?.group !== o.group && <div className="combo-group">{o.group}</div>}
              <div
                id={id + '-' + i}
                role="option"
                aria-selected={o === choice}
                className={'combo-option ' + (i === index ? 'combo-active' : '')}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setIndex(i)}
                onClick={() => choose(o)}
              >
                {o.avatar && (
                  <span className="avatar" aria-hidden>
                    {o.avatar}
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block font-semibold">{o.label}</span>
                  {o.sub && <span className="block text-xs">{o.sub}</span>}
                </span>
              </div>
            </Fragment>
          ))}
          {!matches.length && <div className="px-3 py-2.5 text-sm">No matches</div>}
        </div>
      )}
    </div>
  )
}
