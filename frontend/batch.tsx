import { state, ui, reload } from './store'
import { num, money } from './format'
import { sectionComboOption } from './options'
import { comboInput } from './combobox'
import { mount } from './runtime'
import { showToast } from './notifications'
import { apiJson, missingChips } from './session'
import { renderCurrentView } from './navigation'
import { openModal, modalShell, closeModal } from './dialogs'
import { tableWrap } from './tables'
import { btn } from './actions'
export {
  selectAllEnrollments,
  refreshBulkSections,
  bulkSectionOptions,
  bulkMoveEnrollments,
  toggleEnrollmentCheck,
  updateBulkCount,
}

function bulkSectionOptions(targetIntakeId, selected: string | number = '') {
  const options = [
    { value: '', label: 'No section (keep current / unassigned)' },
    ...(state.sections || [])
      .filter((sec) => sec.status === 'Active' && (!targetIntakeId || sec.intakeId === num(targetIntakeId)))
      .map(sectionComboOption),
  ]
  return comboInput('bulkTargetSection', options, selected, {
    placeholder: 'Select target section',
    onChange: (event) => {
      ui.bulkTargetSection = event.currentTarget.value
    },
  })
}
function toggleEnrollmentCheck(id, checked) {
  if (checked) ui.enrollmentChecked[id] = true
  else delete ui.enrollmentChecked[id]
  updateBulkCount()
}
function updateBulkCount() {
  const summary = document.getElementById('selection-summary')
  if (summary) summary.textContent = `(${Object.keys(ui.enrollmentChecked).length} selected)`
  const el = document.getElementById('bulk-count')
  if (el) el.textContent = `${Object.keys(ui.enrollmentChecked).length} selected`
}
function selectAllEnrollments(checked) {
  ;(ui.visibleEnrollmentIds || []).forEach((id) => {
    if (checked) ui.enrollmentChecked[id] = true
    else delete ui.enrollmentChecked[id]
  })
  document.querySelectorAll('[data-enrollment-check]').forEach((cb) => {
    if (!(cb as HTMLButtonElement).disabled) (cb as HTMLInputElement).checked = checked
  })
  updateBulkCount()
}
function refreshBulkSections(hiddenInput) {
  ui.bulkTargetIntake = hiddenInput.value
  ui.bulkTargetSection = ''
  const wrap = document.getElementById('bulk-section-wrap')
  if (wrap) mount(wrap, bulkSectionOptions(ui.bulkTargetIntake))
}
async function bulkMoveEnrollments() {
  const enrollmentIds = Object.keys(ui.enrollmentChecked).map(num).filter(Boolean)
  if (!enrollmentIds.length) {
    showToast('Select at least one student to move.', 'error')
    return
  }
  if (!ui.bulkTargetIntake) {
    showToast('Select the target batch first.', 'error')
    return
  }
  try {
    const result = await apiJson('/api/enrollments/bulk-move-batch', 'POST', {
      enrollmentIds,
      targetIntakeId: num(ui.bulkTargetIntake),
      targetSectionId: ui.bulkTargetSection ? num(ui.bulkTargetSection) : null,
    })
    const moved = result?.moved || []
    ui.enrollmentChecked = {}
    await reload(['enrollments', 'payments', 'students', 'sections', 'dashboard'])
    renderCurrentView()
    showToast(
      result?.message ||
        `${moved.length || enrollmentIds.length} student(s) moved. Payment history preserved.`,
      'success',
    )
    openModal(
      modalShell(
        'Batch Move Complete',
        <>
          <p className="text-sm text-slate-600 mb-4">
            {result?.message || 'Students moved. Payment history, balances and unpaid months preserved.'}
            Current stage due for the cashier:
          </p>
          {moved.length ? (
            tableWrap(
              ['Student', 'Course / Batch', 'Current Stage Due', 'Missing Stages'],
              moved.map((m) => (
                <tr>
                  <td className="px-4 py-3">
                    <span className="font-bold text-slate-900">{m.studentName || '—'}</span>
                    <span className="block text-xs text-slate-400 font-mono">
                      {m.studentCode || ''}
                      {m.studentPhone ? ' · ' + m.studentPhone : ''}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {m.courseName || '—'}
                    <span className="block text-xs text-slate-400">
                      {[m.moduleName, m.intakeName, m.primarySectionLabel || m.classTimeLabel]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </td>
                  <td
                    className={`px-4 py-3 font-semibold ${num(m.currentStageDue) > 0 ? 'text-rose-600' : 'text-emerald-700'}`}
                  >
                    {m.currentStageLabel ? (
                      <span className="block text-xs font-semibold text-slate-500">
                        {m.currentStageLabel}
                      </span>
                    ) : (
                      ''
                    )}
                    {money(m.currentStageDue)}
                  </td>
                  <td className="px-4 py-3">{missingChips(m.missingMonths)}</td>
                </tr>
              )),
            )
          ) : (
            <p className="text-sm text-slate-500">Move completed.</p>
          )}
        </>,
        btn(
          'Close',
          () => {
            closeModal()
          },
          'green',
        ),
      ),
      true,
    )
  } catch (err) {
    showToast(err.message, 'error')
  }
}
