import { requestCloseModal, openModal, modalShell, closeModal } from './dialogs'
import { fkValidateForm } from './validation'
import { mount } from './runtime'
import { showToast } from './notifications'

import { confirmDialog } from './components'
import { field, textareaInput } from './fields'
export { confirmAction, formButtons, submitForm, reasonPrompt }

function formButtons(submitLabel) {
  return (
    <div className="fk-form-foot fk-span-2">
      <button
        type="button"
        onClick={() => {
          requestCloseModal()
        }}
        className="btn btn-secondary"
      >
        Cancel
      </button>
      <button type="submit" className="btn btn-primary">
        {submitLabel}
      </button>
    </div>
  )
}
async function submitForm(event, handler) {
  event.preventDefault()
  const form = event.target
  form.noValidate = true
  if (!fkValidateForm(form)) return
  const submit = form.querySelector('[type="submit"]')
  const originalLabel = submit?.textContent
  if (submit) {
    submit.disabled = true
    submit.setAttribute('aria-busy', 'true')
    mount(
      submit,
      <>
        <span className="fk-spinner" aria-hidden="true"></span> Saving…
      </>,
    )
  }
  try {
    await handler(new FormData(form), form)
  } catch (err) {
    showToast(err.message, 'error')
  } finally {
    if (submit && document.body.contains(submit)) {
      submit.disabled = false
      submit.removeAttribute('aria-busy')
      mount(submit, originalLabel)
    }
  }
}
function confirmAction(title, message, confirmLabel = 'Confirm', opts: Record<string, any> = {}) {
  return confirmDialog(title, message, confirmLabel, opts.cancelLabel)
}
function reasonPrompt(title, label) {
  return new Promise((resolve) => {
    openModal(
      modalShell(
        title,
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            if (!fkValidateForm(event.target)) return
            const reason = new FormData(event.target as HTMLFormElement).get('reason').toString().trim()
            closeModal()
            resolve(reason || null)
          }}
          id="reason-form"
        >
          {field(label, textareaInput('reason', '', { required: true, maxLength: 2000 }))}
          {formButtons('Confirm')}
        </form>,
      ),
      'sm',
    )
  })
}
