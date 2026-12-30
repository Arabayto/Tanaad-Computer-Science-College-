import { num } from './format'
export { fkValidateForm }

function fkFieldOf(el) {
  return el?.closest?.('.fk-field')
}
function fkLabelOf(el) {
  return fkFieldOf(el)?.dataset?.label || el?.getAttribute?.('aria-label') || el?.name || 'This field'
}
function fkSetError(el, message) {
  const wrap = fkFieldOf(el)
  if (!wrap) return
  wrap.classList.add('fk-invalid')
  const text = wrap.querySelector('.fk-error-text')
  if (text) text.textContent = message
  const visible = wrap.querySelector('.fk-control, .fk-seg button, .fk-switch, .fk-tile')
  visible?.setAttribute('aria-invalid', 'true')
}
function fkClearError(el) {
  const wrap = fkFieldOf(el)
  if (!wrap) return
  wrap.classList.remove('fk-invalid')
  wrap.querySelectorAll('[aria-invalid]').forEach((x) => x.removeAttribute('aria-invalid'))
}
function fkValidateControl(el) {
  if (!el || el.disabled) return true
  const label = fkLabelOf(el)
  // Hidden carriers (combobox value, date value, segmented/switch/radio).
  if (el.type === 'hidden') {
    const combo = el.closest('.combo')
    if (combo && combo.getAttribute('data-required') === 'true' && !el.value) {
      fkSetError(combo.querySelector('.combo-text'), `${label} is required.`)
      return false
    }
    if (el.dataset.fkRequired && !el.value) {
      fkSetError(el.closest('.fk-date')?.querySelector('.fk-date-text') || el, `${label} is required.`)
      return false
    }
    fkClearError(el)
    return true
  }
  if (el.classList?.contains('combo-text')) return true // hidden carrier validates
  if (el.checkValidity && !el.checkValidity()) {
    const v = el.validity
    let message = `${label} is not valid.`
    if (v.valueMissing) message = `${label} is required.`
    else if (v.typeMismatch)
      message = `Enter a valid ${el.type === 'email' ? 'email address' : label.toLowerCase()}.`
    else if (v.rangeUnderflow) message = `${label} must be at least ${el.min}.`
    else if (v.rangeOverflow) message = `${label} must be at most ${el.max}.`
    else if (v.tooShort) message = `${label} must be at least ${el.minLength} characters.`
    else if (v.tooLong) message = `${label} must be at most ${el.maxLength} characters.`
    else if (v.stepMismatch) message = `${label} must be in steps of ${el.step}.`
    fkSetError(el, message)
    return false
  }
  fkClearError(el)
  return true
}
function fkValidateForm(form) {
  form.dataset.submitted = '1'
  let firstBad = null
  const controls = [...form.querySelectorAll('input, select, textarea')]
  for (const el of controls) {
    if (!fkValidateControl(el) && !firstBad) {
      const wrap = fkFieldOf(el)
      firstBad =
        wrap?.querySelector('.fk-control:not([type="hidden"]), .fk-seg button, .fk-switch, .fk-tile') || el
    }
  }
  // Cross-field rules that already exist in the submit handlers.
  const cross = (aName, bName, test, message) => {
    const a = form.querySelector(`[name="${aName}"]`)
    const b = form.querySelector(`[name="${bName}"]`)
    if (a && b && a.value !== '' && b.value !== '' && test(num(a.value), num(b.value))) {
      fkSetError(b, message)
      if (!firstBad) firstBad = b
    }
  }
  cross('maxMarks', 'passMarks', (max, pass) => pass > max, 'Pass marks cannot be more than max marks.')
  cross('maxPercentage', 'minPercentage', (max, min) => min > max, 'Min % cannot be more than max %.')
  const start = form.querySelector('[name="startTime"]')
  const end = form.querySelector('[name="endTime"]')
  if (start && end && start.value && end.value && end.value <= start.value) {
    fkSetError(end, 'End time must be after start time.')
    if (!firstBad) firstBad = end
  }
  if (firstBad) {
    firstBad.scrollIntoView({ block: 'center', behavior: 'smooth' })
    firstBad.focus()
    return false
  }
  return true
}
document.addEventListener('focusout', (event) => {
  const el = event.target
  if (
    !(el as HTMLElement)?.matches?.('input, select, textarea') ||
    (el as HTMLInputElement).type === 'hidden'
  )
    return
  const form = (el as HTMLElement).closest('form')
  if (form && (form.dataset.submitted || (el as HTMLElement).dataset.touched)) fkValidateControl(el)
})
document.addEventListener('input', (event) => {
  const el = event.target
  if ((el as HTMLElement)?.matches?.('input, select, textarea')) {
    ;(el as HTMLElement).dataset.touched = '1'
    if (fkFieldOf(el)?.classList.contains('fk-invalid')) fkValidateControl(el)
  }
})
document.addEventListener('change', (event) => {
  const el = event.target
  if ((el as HTMLElement)?.tagName === 'SELECT') {
    const clear = (el as HTMLElement).closest('.fk-select-wrap')?.querySelector('.fk-clear')
    if (clear) clear.classList.toggle('has-value', (el as HTMLInputElement).value !== '')
  }
  if ((el as HTMLElement)?.matches?.('input, select, textarea')) {
    ;(el as HTMLElement).dataset.touched = '1'
    if (fkFieldOf(el)?.classList.contains('fk-invalid')) fkValidateControl(el)
  }
})
