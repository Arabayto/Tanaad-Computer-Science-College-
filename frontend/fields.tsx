import { num } from './format'
export {
  field,
  textInput,
  inputCls,
  selectInput,
  textareaInput,
  checkboxInput,
  numberInput,
  paymentMethodTiles,
  hiddenInput,
  formSection,
  segmentedInput,
  fileInput,
  optionTiles,
  switchInput,
}

type ControlOptions = {
  ariaLabel?: string
  clear?: boolean
  cls?: string
  description?: string
  disabled?: boolean
  disabledReason?: string
  falseValue?: string
  id?: string
  label?: string
  onChange?: React.FormEventHandler<HTMLInputElement>
  placeholder?: string
  prefilled?: boolean
  prefix?: string
  required?: boolean
  span2?: boolean
  stepper?: boolean
  suffix?: string
  trueValue?: string
  type?: React.HTMLInputTypeAttribute
}
type InputAttrs = React.InputHTMLAttributes<HTMLInputElement> & {
  [key: `data-${string}`]: string | boolean | number
}
function field(label: string, inputContent: React.ReactNode, hint = '', opts: ControlOptions = {}) {
  const required = opts.required || /\*\s*$/.test(label)
  const clean = String(label)
    .replace(/\s*\*\s*$/, '')
    .replace(/\s*\(optional\)\s*/i, '')
    .trim()

  return (
    <div className={`fk-field${opts.span2 ? ' fk-span-2' : ''}`} data-label={clean}>
      <label className="fk-label">
        {clean}
        {required ? (
          <span className="fk-required" aria-hidden="true">
            *
          </span>
        ) : (
          ''
        )}
        {opts.prefilled ? <span className="fk-prefilled">Prefilled</span> : ''}
      </label>
      {inputContent}
      {hint ? <span className="fk-hint">{hint}</span> : ''}
      <span className="fk-error" role="alert">
        <i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i>{' '}
        <span className="fk-error-text"></span>
      </span>
    </div>
  )
}
function formSection(title) {
  return <h4 className="fk-form-section">{title}</h4>
}
const inputCls = 'fk-control'
function affixWrap(controlContent, opts: ControlOptions = {}) {
  if (!opts.prefix && !opts.suffix && !opts.stepper) return controlContent
  return (
    <span className="fk-affix">
      {opts.prefix ? <span className="fk-prefix">{opts.prefix}</span> : ''}
      {controlContent}
      {opts.suffix ? <span className="fk-suffix">{opts.suffix}</span> : ''}
      {opts.stepper ? (
        <span className="fk-step">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Increase"
            onClick={(event) => {
              fkStep(event.currentTarget, 1)
            }}
          >
            ▲
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Decrease"
            onClick={(event) => {
              fkStep(event.currentTarget, -1)
            }}
          >
            ▼
          </button>
        </span>
      ) : (
        ''
      )}
    </span>
  )
}
function fkStep(button, direction) {
  const input = button.closest('.fk-affix')?.querySelector('input')
  if (!input || input.disabled) return
  const step = num(input.step) || 1
  let value = (num(input.value) || 0) + direction * step
  if (input.min !== '' && value < num(input.min)) value = num(input.min)
  if (input.max !== '' && value > num(input.max)) value = num(input.max)
  input.value = Math.round(value * 100) / 100
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}
function textInput(name, value: string | number = '', attrs: InputAttrs = {}, opts: ControlOptions = {}) {
  const type = opts.type || 'text'
  return affixWrap(
    <input
      name={name}
      type={type}
      defaultValue={value}
      className={`${inputCls}${opts.cls ? ' ' + opts.cls : ''}`}
      {...(opts.id ? { id: opts.id } : {})}
      {...(opts.ariaLabel ? { 'aria-label': opts.ariaLabel } : {})}
      {...attrs}
    />,
    opts,
  )
}
function numberInput(name, value: string | number = '', attrs: InputAttrs = {}, opts: ControlOptions = {}) {
  return affixWrap(
    <input
      name={name}
      type="number"
      inputMode="decimal"
      defaultValue={value}
      className={inputCls}
      {...attrs}
    />,
    opts,
  )
}
function textareaInput(
  name,
  value: string | number = '',
  attrs: React.TextareaHTMLAttributes<HTMLTextAreaElement> = {},
) {
  return <textarea name={name} rows={3} className={inputCls} {...attrs} defaultValue={value}></textarea>
}
function hiddenInput(name, value: string | number = '', attrs: InputAttrs = {}) {
  return <input type="hidden" name={name} defaultValue={value} {...attrs} />
}
function fileInput(name, attrs: InputAttrs = {}, opts: ControlOptions = {}) {
  return (
    <input
      type="file"
      name={name}
      className={`${inputCls} fk-file`}
      {...(opts.ariaLabel ? { 'aria-label': opts.ariaLabel } : {})}
      {...attrs}
    />
  )
}
function checkboxInput(attrs: InputAttrs = {}, checked = false) {
  return (
    <input
      type="checkbox"
      className="fk-checkbox"
      {...(checked ? { defaultChecked: true } : {})}
      {...attrs}
    />
  )
}
function selectInput(
  name,
  options,
  selected: string | number = '',
  attrs: React.SelectHTMLAttributes<HTMLSelectElement> = {},
  opts: ControlOptions = {},
) {
  const normalized = (options || []).map((o) =>
    typeof o === 'object'
      ? { value: o.value, label: o.label, disabled: !!o.disabled, group: o.group || '' }
      : { value: o, label: o, disabled: false, group: '' },
  )
  const hasEmpty = normalized.some((o) => String(o.value) === '')
  const all =
    opts.placeholder && !hasEmpty
      ? [{ value: '', label: opts.placeholder, disabled: !!opts.required }, ...normalized]
      : normalized
  const groups = new Map()
  for (const option of all) {
    if (!groups.has(option.group)) groups.set(option.group, [])
    groups.get(option.group).push(option)
  }
  const optsContent = Array.from(groups, ([group, items]) => {
    const choices = items.map((option) => (
      <option value={option.value} disabled={option.disabled}>
        {option.label}
      </option>
    ))
    return group ? <optgroup label={group}>{choices}</optgroup> : choices
  })
  const hasValue = String(selected ?? '') !== ''
  return (
    <span className="fk-select-wrap" style={{ display: 'block' }}>
      <select
        defaultValue={selected}
        name={name}
        className={inputCls}
        {...(opts.ariaLabel ? { 'aria-label': opts.ariaLabel } : {})}
        {...attrs}
      >
        {optsContent}
      </select>
      {hasValue && opts.clear !== false ? (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Clear selection"
          className="fk-clear has-value"
          onClick={(event) => {
            fkClearSelect(event.currentTarget)
          }}
        >
          <i className="fa-solid fa-xmark" aria-hidden="true"></i>
        </button>
      ) : (
        ''
      )}
      <i className="fa-solid fa-chevron-down fk-chevron" aria-hidden="true"></i>
    </span>
  )
}
function fkClearSelect(button) {
  const select = button.closest('.fk-select-wrap')?.querySelector('select')
  if (!select || select.disabled) return
  select.value = ''
  button.classList.remove('has-value')
  select.dispatchEvent(new Event('change', { bubbles: true }))
  select.focus()
}
function segmentedInput(
  name,
  options,
  selected: string | number = '',
  attrs: InputAttrs = {},
  opts: ControlOptions = {},
) {
  const normalized = (options || []).map((o) => (typeof o === 'object' ? o : { value: o, label: o }))
  return (
    <span className="fk-seg-wrap" style={{ display: 'block' }}>
      <input type="hidden" name={name} defaultValue={selected ?? ''} {...attrs} />
      <span
        className="fk-seg"
        role="radiogroup"
        {...(opts.ariaLabel ? { 'aria-label': opts.ariaLabel } : {})}
      >
        {normalized.map((o) => (
          <button
            type="button"
            role="radio"
            data-value={o.value}
            aria-checked={String(o.value) === String(selected ?? '')}
            tabIndex={Number(String(o.value) === String(selected ?? '') ? '0' : '-1')}
            {...(opts.disabled ? { disabled: true } : {})}
            onClick={(event) => {
              fkSegPick(event.currentTarget)
            }}
          >
            <i className="fa-solid fa-check fk-seg-check" aria-hidden="true"></i>
            {o.label}
          </button>
        ))}
      </span>
    </span>
  )
}
function fkSegPick(button) {
  const wrap = button.closest('.fk-seg-wrap')
  const hidden = wrap?.querySelector('input[type="hidden"]')
  if (!hidden || button.disabled) return
  hidden.value = button.dataset.value
  wrap.querySelectorAll('.fk-seg button').forEach((b) => {
    const active = b === button
    b.setAttribute('aria-checked', String(active))
    b.tabIndex = active ? 0 : -1
  })
  hidden.dispatchEvent(new Event('input', { bubbles: true }))
}
function switchInput(name, checked = false, opts: ControlOptions = {}) {
  const trueValue = opts.trueValue ?? 'true',
    falseValue = opts.falseValue ?? 'false'
  return (
    <span className="fk-switch-wrap" style={{ display: 'block' }}>
      <input
        type="hidden"
        name={name}
        defaultValue={checked ? trueValue : falseValue}
        {...(opts.onChange ? { onInput: opts.onChange } : {})}
      />
      <span className="fk-switch-row">
        <button
          type="button"
          role="switch"
          aria-checked={!!checked}
          aria-label={opts.label || name}
          className="fk-switch"
          data-true={trueValue}
          data-false={falseValue}
          {...(opts.disabled ? { disabled: true } : {})}
          onClick={(event) => {
            fkSwitchToggle(event.currentTarget)
          }}
        ></button>
        {opts.label ? (
          <span className="fk-switch-text">
            {opts.label}
            {opts.description ? <span className="fk-switch-desc">{opts.description}</span> : ''}
          </span>
        ) : (
          ''
        )}
      </span>
      {opts.disabledReason ? (
        <span className="fk-hint fk-switch-reason">{opts.disabledReason}</span>
      ) : (
        <span className="fk-hint fk-switch-reason" style={{ display: 'none' }}></span>
      )}
    </span>
  )
}
function fkSwitchToggle(button) {
  if (button.disabled) return
  const hidden = button.closest('.fk-switch-wrap')?.querySelector('input[type="hidden"]')
  const next = button.getAttribute('aria-checked') !== 'true'
  button.setAttribute('aria-checked', String(next))
  if (hidden) {
    hidden.value = next ? button.dataset.true : button.dataset.false
    hidden.dispatchEvent(new Event('input', { bubbles: true }))
  }
}
// OptionTiles: 4-6 options with distinct identity (payment method,
// schedule type, role, section status). Grid 3 cols >=640px, 2 below;
// selected tile carries a corner check badge, never color alone.
function optionTiles(
  name,
  options,
  selected: string | number = '',
  attrs: InputAttrs = {},
  opts: ControlOptions = {},
) {
  const normalized = (options || []).map((o) => (typeof o === 'object' ? o : { value: o, label: o }))
  return (
    <span className="fk-tiles-wrap" style={{ display: 'block' }}>
      <input type="hidden" name={name} defaultValue={selected ?? ''} {...attrs} />
      <span
        className="fk-tiles"
        role="radiogroup"
        {...(opts.ariaLabel ? { 'aria-label': opts.ariaLabel } : {})}
      >
        {normalized.map((o) => (
          <button
            type="button"
            role="radio"
            data-value={o.value}
            aria-checked={String(o.value) === String(selected ?? '')}
            tabIndex={Number(String(o.value) === String(selected ?? '') ? '0' : '-1')}
            className="fk-tile"
            {...(opts.disabled ? { disabled: true } : {})}
            onClick={(event) => {
              fkTilePick(event.currentTarget)
            }}
          >
            <span className="fk-tile-check" aria-hidden="true">
              <i className="fa-solid fa-check"></i>
            </span>
            {o.icon ? <i className={`fa-solid ${o.icon} fk-tile-icon`} aria-hidden="true"></i> : ''}
            <span className="fk-tile-text">
              <span className="fk-tile-label">{o.label}</span>
              {o.description ? <span className="fk-tile-desc">{o.description}</span> : ''}
            </span>
          </button>
        ))}
      </span>
    </span>
  )
}
function fkTilePick(button) {
  const wrap = button.closest('.fk-tiles-wrap')
  const hidden = wrap?.querySelector('input[type="hidden"]')
  if (!hidden || button.disabled) return
  hidden.value = button.dataset.value
  wrap.querySelectorAll('.fk-tile').forEach((b) => {
    const active = b === button
    b.setAttribute('aria-checked', String(active))
    b.tabIndex = active ? 0 : -1
  })
  hidden.dispatchEvent(new Event('input', { bubbles: true }))
}
// Back-compat alias: schedule-type cards are OptionTiles now.

function paymentMethodIcon(method) {
  const key = String(method || '')
    .trim()
    .toLowerCase()
  if (key === 'cash') return 'fa-money-bill-wave'
  if (key === 'zaad' || key === 'e-dahab' || key === 'edahab') return 'fa-mobile-screen'
  if (key === 'bank transfer' || key === 'bank') return 'fa-landmark'
  if (key === 'card') return 'fa-credit-card'
  return 'fa-wallet'
}
// Payment method tiles are built from the existing method list passed in,
// never a hardcoded copy, so adding a method just adds a tile.
function paymentMethodTiles(name, methods, selected: string | number = 'Cash', attrs: InputAttrs = {}) {
  return optionTiles(
    name,
    (methods || []).map((m) => {
      const value = typeof m === 'object' ? m.value : m
      const label = typeof m === 'object' ? m.label : m
      return { value, label, icon: paymentMethodIcon(label) }
    }),
    selected,
    attrs,
    { ariaLabel: 'Payment method' },
  )
}
