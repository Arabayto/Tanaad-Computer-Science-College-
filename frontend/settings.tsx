import { currentUser, roleLabel, isManager, apiJson, clearSession } from './session'
import { pageHeader, btn, rowActions } from './actions'
import { badge, num, plural, money } from './format'
import { field, textInput, numberInput, formSection } from './fields'
import { state, resetState, reload } from './store'
import { tableWrap } from './tables'
import { isDiplomaCourse, courseComboOptions, batchComboOptions } from './options'
import { submitForm, formButtons, confirmAction } from './forms'
import { showLoginPage } from './login'
import { openModal, modalShell, closeModal } from './dialogs'
import { showToast } from './notifications'
import { renderCurrentView } from './navigation'
import { mount } from './runtime'
import { comboInput } from './combobox'
export { renderSettings }

function renderSettings() {
  const user = currentUser()
  return (
    <>
      {pageHeader('Settings', 'Your account, grade scales and fee structures')}
      {
        <>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-6">
            <section className="card">
              <h4 className="font-semibold text-slate-900 mb-3">My Account</h4>
              <p className="text-sm">
                <strong>{user.fullName || ''}</strong> · {user.username || ''} ·{' '}
                {badge(roleLabel(user.role), 'amber')}
                {user.branchName ? ' · ' + user.branchName : ''}
              </p>
              <form
                noValidate
                onSubmit={(event) =>
                  submitForm(event, async (fd) => {
                    await apiJson('/api/auth/change-password', 'POST', {
                      currentPassword: fd.get('currentPassword'),
                      newPassword: fd.get('newPassword'),
                    })
                    clearSession()
                    resetState()
                    showLoginPage('Password changed. Sign in with your new password.')
                  })
                }
                id="change-password-form"
                className="mt-5"
                style={{ display: 'grid', rowGap: '20px' }}
              >
                {field(
                  'Current password *',
                  textInput(
                    'currentPassword',
                    '',
                    { required: true, autoComplete: 'current-password' },
                    { type: 'password' },
                  ),
                )}
                {field(
                  'New password *',
                  textInput(
                    'newPassword',
                    '',
                    { required: true, minLength: 12, autoComplete: 'new-password' },
                    { type: 'password' },
                  ),
                  'At least 12 characters. You will be signed out after changing it.',
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-primary">
                    Change password
                  </button>
                </div>
              </form>
            </section>
            <section className="card">
              <div className="flex items-center justify-between mb-3">
                <h4 className="font-semibold text-slate-900">Grade Scales</h4>
                {isManager()
                  ? btn(
                      'Add scale',
                      () => {
                        openGradeScaleForm()
                      },
                      'secondary',
                      'fa-plus',
                    )
                  : ''}
              </div>
              {state.gradeScales.length ? (
                tableWrap(
                  ['Grade', 'Range', 'Points', 'Description', ''],
                  [...state.gradeScales]
                    .sort((a, b) => num(b.minPercentage) - num(a.minPercentage))
                    .map((g) => (
                      <tr key={g.id}>
                        <td className="px-4 py-3 font-semibold">{g.grade}</td>
                        <td className="px-4 py-3">
                          {num(g.minPercentage)}–{num(g.maxPercentage)}%
                        </td>
                        <td className="px-4 py-3">{num(g.gradePoint).toFixed(2)}</td>
                        <td className="px-4 py-3">{g.description || ''}</td>
                        <td className="px-4 py-3">
                          <div className="flex gap-1.5 justify-end">
                            {rowActions(
                              isManager()
                                ? [
                                    {
                                      label: 'Edit',
                                      icon: 'fa-pen',
                                      onClick: () => {
                                        openGradeScaleForm(g.id)
                                      },
                                    },
                                    {
                                      label: 'Delete',
                                      icon: 'fa-trash',
                                      danger: true,
                                      onClick: () => {
                                        deleteGradeScale(g.id)
                                      },
                                    },
                                  ]
                                : [],
                              {
                                disabled: {
                                  view: 'No view page',
                                  edit: 'Edit — Manager only',
                                  delete: 'Delete — Manager only',
                                },
                              },
                            )}
                          </div>
                        </td>
                      </tr>
                    )),
                )
              ) : (
                <p className="text-sm text-slate-500">
                  No grade scales configured. Built-in A+–F grading is used.
                </p>
              )}
            </section>
          </div>
          <section className="card">
            <div className="flex items-center justify-between mb-4">
              <h4 className="font-semibold text-slate-900">Fee Structures</h4>
              {isManager()
                ? btn(
                    'Add fee structure',
                    () => {
                      openFeeStructureForm()
                    },
                    'secondary',
                    'fa-plus',
                  )
                : ''}
            </div>
            {state.feeStructures.length ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {state.feeStructures.map((f) => (
                  <div className="border border-slate-100 rounded-2xl p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">{f.name}</p>
                        <p className="text-xs text-slate-400">
                          {f.courseName || ''}
                          {f.intakeName ? ' · ' + f.intakeName : ''}
                        </p>
                      </div>
                      {badge(plural((f.items || []).length, 'stage'), 'green')}
                    </div>
                    <div className="mt-3 space-y-1.5 text-sm">
                      {(f.items || []).map((item) => {
                        const isCertificate = item.isCertificate || /certificate/i.test(item.itemName || '')
                        return (
                          <p
                            className={`flex justify-between ${isCertificate ? 'bg-amber-50 border border-amber-200 rounded-lg px-2 py-1' : ''}`}
                          >
                            <span>
                              {isCertificate ? 'Certificate Fee' : item.itemName}
                              {isCertificate ? <> {badge('editable', 'amber')}</> : ''}{' '}
                              <span className="text-slate-400">(stage {num(item.dueMonth)})</span>
                            </span>
                            <strong>{money(item.amount)}</strong>
                          </p>
                        )
                      })}
                    </div>
                    {isDiplomaCourse(f.courseName || state.courses.find((c) => c.id === f.courseId)?.name) ? (
                      <p className="text-xs text-slate-500 mt-3 bg-slate-50 rounded-xl px-3 py-2">
                        Diploma is paid stage by stage: $15 per teaching month, then the{' '}
                        <strong>Certificate Fee</strong>
                        ($65). Edit this fee structure to change the Certificate Fee if it ever changes.
                        {(f.items || []).some(
                          (item) => item.isCertificate || /certificate/i.test(item.itemName || ''),
                        ) ? (
                          ''
                        ) : (
                          <strong className="text-rose-600">
                            No Certificate Fee item yet — add one named “Certificate Fee”.
                          </strong>
                        )}
                      </p>
                    ) : (
                      ''
                    )}
                    <div className="flex gap-2 mt-4">
                      {rowActions(
                        isManager()
                          ? [
                              {
                                label: 'Edit',
                                icon: 'fa-pen',
                                onClick: () => {
                                  openFeeStructureForm(f.id)
                                },
                              },
                              {
                                label: 'Delete',
                                icon: 'fa-trash',
                                danger: true,
                                onClick: () => {
                                  deleteFeeStructure(f.id)
                                },
                              },
                            ]
                          : [],
                        {
                          disabled: {
                            view: 'No view page',
                            edit: 'Edit — Manager only',
                            delete: 'Delete — Manager only',
                          },
                        },
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500">No fee structures yet.</p>
            )}
          </section>
        </>
      }
    </>
  )
}

function openGradeScaleForm(scaleId: number | null = null) {
  const g = scaleId ? state.gradeScales.find((x) => x.id === scaleId) : null
  openModal(
    modalShell(
      g ? 'Edit Grade Scale' : 'Add Grade Scale',
      <form
        noValidate
        onSubmit={(event) =>
          submitForm(event, async (fd) => {
            const body = {
              grade: fd.get('grade').trim(),
              gradePoint: num(fd.get('gradePoint')),
              minPercentage: num(fd.get('minPercentage')),
              maxPercentage: num(fd.get('maxPercentage')),
              description: fd.get('description').trim(),
            }
            if (body.minPercentage > body.maxPercentage) throw new Error('Min % cannot be more than max %.')
            if (g) await apiJson(`/api/settings/grade-scales/${g.id}`, 'PUT', body)
            else await apiJson('/api/settings/grade-scales', 'POST', body)
            closeModal()
            showToast('Grade scale saved.', 'success')
            await reload(['gradeScales'])
            renderCurrentView()
          })
        }
        id="grade-form"
        className="fk-form-grid"
      >
        {field(
          'Grade *',
          textInput('grade', g?.grade || '', { required: true, maxLength: 10, placeholder: 'A+' }),
        )}
        {field(
          'Grade point *',
          numberInput(
            'gradePoint',
            g?.gradePoint ?? '',
            { required: true, min: '0', max: '10', step: '0.01' },
            { suffix: 'points' },
          ),
        )}
        {field(
          'Min *',
          numberInput(
            'minPercentage',
            g?.minPercentage ?? '',
            { required: true, min: '0', max: '100', step: '0.01' },
            { suffix: '%' },
          ),
        )}
        {field(
          'Max *',
          numberInput(
            'maxPercentage',
            g?.maxPercentage ?? '',
            { required: true, min: '0', max: '100', step: '0.01' },
            { suffix: '%' },
          ),
        )}
        <div className="fk-span-2">
          {field(
            'Description',
            textInput('description', g?.description || '', { maxLength: 100, placeholder: 'Description' }),
          )}
        </div>
        {formButtons(g ? 'Save Changes' : 'Add Scale')}
      </form>,
    ),
  )
}
async function deleteGradeScale(scaleId) {
  if (
    !(await confirmAction(
      'Delete Grade Scale',
      `Delete the ${state.gradeScales.find((scale) => scale.id === scaleId)?.grade || ''} grade scale? Future grading requires a scale covering the full percentage range.`,
      'Delete',
    ))
  )
    return
  try {
    await apiJson(`/api/settings/grade-scales/${scaleId}`, 'DELETE')
    showToast('Grade scale deleted.', 'success')
    await reload(['gradeScales'])
    renderCurrentView()
  } catch (err) {
    showToast(err.message, 'error')
  }
}
function appendFeeItem() {
  const slot = document.createElement('div')
  document.getElementById('fee-items').append(slot)
  mount(slot, feeItemRow())
}
function feeItemRow(
  item: { isCertificate?: boolean; itemName?: string; amount?: number; dueMonth?: number } = {},
) {
  const isCertificate = item.isCertificate || /certificate/i.test(item.itemName || '')
  return (
    <div>
      <div className="fee-item fk-form-grid" style={{ rowGap: '12px' }}>
        {field(
          'Item name *',
          textInput('itemName', item.itemName || '', { required: true, placeholder: 'Item name' }),
        )}
        {field(
          'Amount *',
          numberInput(
            'itemAmount',
            item.amount ?? '',
            { required: true, min: '0', step: '0.01', placeholder: 'Amount' },
            { prefix: '$' },
          ),
        )}
        {field(
          'Due stage *',
          numberInput(
            'itemDueMonth',
            item.dueMonth ?? 1,
            { required: true, min: '1', max: '60', step: '1' },
            { suffix: 'stage', stepper: true },
          ),
        )}
        <div style={{ display: 'flex', alignItems: 'flex-end' }}>
          <button
            type="button"
            onClick={(event) => {
              event.currentTarget.closest('.fee-item').parentElement.remove()
            }}
            className="btn btn-ghost"
            style={{ color: 'var(--danger)' }}
          >
            Remove
          </button>
        </div>
      </div>
      {isCertificate ? (
        <p className="fk-hint" style={{ color: 'var(--warning)', fontWeight: '600' }}>
          Certificate Fee — $65. Change the amount here if it ever changes.
        </p>
      ) : (
        ''
      )}
    </div>
  )
}
function openFeeStructureForm(feeId: number | null = null) {
  const f = feeId ? state.feeStructures.find((x) => x.id === feeId) : null
  openModal(
    modalShell(
      f ? 'Edit Fee Structure' : 'Add Fee Structure',
      <form
        noValidate
        onSubmit={(event) =>
          submitForm(event, async (fd) => {
            const names = fd.getAll('itemName'),
              amounts = fd.getAll('itemAmount'),
              months = fd.getAll('itemDueMonth')
            const items = names
              .map((name, i) => ({
                itemName: name.trim(),
                amount: num(amounts[i]),
                sequenceOrder: i + 1,
                dueMonth: num(months[i]) || 1,
              }))
              .filter((item) => item.itemName)
            if (!items.length) throw new Error('Add at least one fee item.')
            const body = {
              name: fd.get('name').trim(),
              courseId: num(fd.get('courseId')),
              intakeId: fd.get('intakeId') ? num(fd.get('intakeId')) : null,
              items,
            }
            if (f) await apiJson(`/api/settings/fee-structures/${f.id}`, 'PUT', body)
            else await apiJson('/api/settings/fee-structures', 'POST', body)
            closeModal()
            showToast('Fee structure saved.', 'success')
            await reload(['feeStructures'])
            renderCurrentView()
          })
        }
        id="fee-form"
        style={{ display: 'grid', rowGap: '20px' }}
      >
        <div className="fk-form-grid">
          {field(
            'Name *',
            textInput('name', f?.name || '', {
              required: true,
              maxLength: 100,
              placeholder: 'Fee structure name',
            }),
          )}
          {field(
            'Course *',
            comboInput('courseId', courseComboOptions(state.courses), f?.courseId || '', {
              placeholder: 'Select course',
              required: true,
            }),
          )}
          {field(
            'Batch',
            comboInput(
              'intakeId',
              [{ value: '', label: 'All batches' }, ...batchComboOptions(state.intakes)],
              f?.intakeId || '',
              { placeholder: 'Select batch' },
            ),
          )}
        </div>
        <p className="fk-info-row">
          <span>
            For Diploma, keep one stage per component ($15 each) plus an item named
            <strong>Certificate Fee</strong> — $65; change it here if it ever changes.
          </span>
        </p>
        <div>
          {formSection('Fee items')}
          <div id="fee-items" style={{ display: 'grid', rowGap: '16px', marginTop: '16px' }}>
            {(f?.items?.length ? f.items : [{}]).map((item) => feeItemRow(item))}
          </div>
          <button
            type="button"
            onClick={() => {
              appendFeeItem()
            }}
            className="btn btn-secondary btn-sm"
            style={{ marginTop: '12px' }}
          >
            + Add Item
          </button>
        </div>
        {formButtons(f ? 'Save Changes' : 'Add Fee Structure')}
      </form>,
    ),
    'lg',
  )
}
async function deleteFeeStructure(feeId) {
  if (!(await confirmAction('Delete Fee Structure', 'Delete this fee structure template?', 'Delete'))) return
  try {
    await apiJson(`/api/settings/fee-structures/${feeId}`, 'DELETE')
    showToast('Fee structure deleted.', 'success')
    await reload(['feeStructures'])
    renderCurrentView()
  } catch (err) {
    showToast(err.message, 'error')
  }
}
