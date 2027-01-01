import { mount } from './runtime'
import { bulkImporting } from './importStudents'
import { showToast } from './notifications'
import { confirmAction } from './forms'

import { closeReceiptModal } from './payments'
import { toggleMobileSidebar } from './navigation'
export { closeModal, requestCloseModal, openModal, modalShell, modalControlValues }

let modalReturnFocus = null
let modalSnapshot = ''
let modalTouched = false
function modalControlValues() {
  const container = document.getElementById('modal-container')
  if (!container) return ''
  return [...container.querySelectorAll('input, select:not([data-async-default]), textarea')]
    .map(
      (el) =>
        `${(el as HTMLInputElement).name || el.id || el.className}=${(el as HTMLInputElement).type === 'checkbox' ? (el as HTMLInputElement).checked : (el as HTMLInputElement).value}`,
    )
    .join('|')
}
function modalIsDirty() {
  const backdrop = document.getElementById('modal-backdrop')
  return (
    backdrop &&
    !backdrop.classList.contains('hidden') &&
    (modalTouched || modalControlValues() !== modalSnapshot)
  )
}
// Any real typing/selection inside the open form marks it dirty, even
// if a control later returns to its starting value.
document.addEventListener('input', (event) => {
  if ((event.target as HTMLElement).closest?.('#modal-container')) modalTouched = true
})
document.addEventListener('change', (event) => {
  if ((event.target as HTMLElement).closest?.('#modal-container')) modalTouched = true
})
function openModal(html: React.ReactNode, size: boolean | 'sm' | 'md' | 'lg' | 'xl' = false) {
  const backdrop = document.getElementById('modal-backdrop')
  const container = document.getElementById('modal-container')
  modalReturnFocus = document.activeElement
  const width = size === 'xl' ? 'xl' : size === true || size === 'lg' ? 'lg' : size === 'sm' ? 'sm' : 'md'
  container.className = `fk-modal-${width}`
  mount(container, html)
  container.querySelectorAll('form').forEach((form) => {
    form.noValidate = true
  })
  backdrop.classList.remove('hidden')
  backdrop.classList.add('flex')
  modalTouched = false
  modalSnapshot = modalControlValues()
  // Callers set defaults right after openModal returns; re-snapshot on
  // the next frame so those defaults are not mistaken for user edits.
  requestAnimationFrame(() => {
    if (!modalTouched && !backdrop.classList.contains('hidden')) {
      modalSnapshot = modalControlValues()
    }
  })
  const focusables = [
    ...container.querySelectorAll(
      '.fk-modal-body input:not([type="hidden"]):not([disabled]), .fk-modal-body select:not([disabled]), ' +
        '.fk-modal-body textarea:not([disabled]), .fk-modal-body .fk-seg button, .fk-modal-body .fk-switch:not([disabled]), ' +
        '.fk-modal-body .fk-tile',
    ),
  ].filter((el) => (el as HTMLElement).offsetParent !== null || el === document.activeElement)
  ;((focusables[0] || container.querySelector('.fk-modal-close')) as HTMLElement)?.focus()
}
function closeModal() {
  const backdrop = document.getElementById('modal-backdrop')
  backdrop.classList.add('hidden')
  backdrop.classList.remove('flex')
  mount(document.getElementById('modal-container'), '')
  modalSnapshot = ''
  modalTouched = false
  if (modalReturnFocus?.focus) modalReturnFocus.focus()
}
// User-initiated close (X, Cancel, Esc): if the form was touched,
// ask Keep editing / Discard. Clicking outside the form never closes
// it directly (see backdrop handler below) so typed data is never
// lost by an accidental outside click, in every form.
let discardConfirmOpen = false
async function requestCloseModal() {
  if (typeof bulkImporting !== 'undefined' && bulkImporting) {
    showToast('Import is running — wait for it to finish.', 'info')
    return
  }
  if (modalIsDirty()) {
    if (discardConfirmOpen) return
    discardConfirmOpen = true
    const discard = await confirmAction(
      'Discard changes?',
      'You have unsaved changes in this form. Discard them, or keep editing?',
      'Discard',
      { cancelLabel: 'Keep editing' },
    )
    discardConfirmOpen = false
    if (!discard) return // Keep editing: form and data stay exactly as-is
  }
  closeModal()
}
document.addEventListener('keydown', (event) => {
  const backdrop = document.getElementById('modal-backdrop')
  const modalOpen = backdrop && !backdrop.classList.contains('hidden')
  if (event.key === 'Escape') {
    if (document.querySelector('.confirm-shade')) return // alert dialog handles its own Escape
    if (document.querySelector('.menu-surface')) return
    const openPop = document.querySelector('.fk-date-pop:not(.hidden)')
    if (openPop) {
      openPop.classList.add('hidden')
      return
    }
    const receipt = document.getElementById('receipt-modal')
    if (receipt && !receipt.classList.contains('hidden')) {
      closeReceiptModal()
      return
    }
    if (modalOpen) {
      requestCloseModal()
      return
    }
    toggleMobileSidebar(false)
    return
  }
  if (event.key === 'Tab' && modalOpen && !document.querySelector('.confirm-shade')) {
    // focus trap
    const items = [
      ...document
        .getElementById('modal-container')
        .querySelectorAll(
          'button:not([disabled]), input:not([type="hidden"]):not([disabled]), select:not([disabled]), ' +
            'textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
        ),
    ].filter((el) => (el as HTMLElement).offsetParent !== null)
    if (!items.length) return
    const first = items[0],
      last = items[items.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      ;(last as HTMLElement).focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      ;(first as HTMLElement).focus()
    }
  }
})
document.addEventListener('click', (event) => {
  if ((event.target as HTMLElement).id !== 'modal-backdrop') return
  // Outside click: never throw the form away. Dirty form asks
  // Keep editing / Discard; untouched form simply stays open.
  if (modalIsDirty()) requestCloseModal()
})
document.addEventListener('click', (event) => {
  if ((event.target as HTMLElement).id === 'receipt-modal') closeReceiptModal()
})

function modalShell(title, bodyContent, footerContent: React.ReactNode = '') {
  return (
    <>
      <div className="fk-modal-head">
        <h3 className="fk-modal-title" id="modal-title">
          {title}
        </h3>
        <button
          type="button"
          onClick={() => {
            requestCloseModal()
          }}
          aria-label="Close"
          className="fk-modal-close"
        >
          <i className="fa-solid fa-xmark"></i>
        </button>
      </div>
      <div className="fk-modal-body custom-scrollbar">{bodyContent}</div>
      {footerContent ? <div className="fk-modal-foot">{footerContent}</div> : ''}
    </>
  )
}

export function captureModal() {
  modalTouched = false
  modalSnapshot = modalControlValues()
}
