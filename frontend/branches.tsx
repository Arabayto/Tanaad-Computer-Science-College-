import { pageHeader, primaryBtn, rowActions } from './actions'
import { state, reload } from './store'
import { isManager, apiJson } from './session'
import { statusBadge, emptyState } from './format'
import { openModal, modalShell, closeModal } from './dialogs'
import { field, textInput, switchInput } from './fields'
import { formButtons, submitForm, confirmAction } from './forms'
import { showToast } from './notifications'
import { renderCurrentView } from './navigation'
export { renderBranches }

function renderBranches() {
  return (
    <>
      {pageHeader(
        'Branches',
        `${state.branches.length} branches · ${state.branches.filter((b) => b.isActive).length} active`,
        isManager()
          ? primaryBtn(
              'Add branch',
              () => {
                openBranchForm()
              },
              'fa-plus',
            )
          : '',
      )}
      {state.branches.length ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {state.branches.map((b) => (
            <section className="card">
              <div className="flex items-start justify-between gap-2">
                <h5 className="font-semibold text-slate-900">{b.name}</h5>
                {statusBadge(b.isActive ? 'Active' : 'Inactive')}
              </div>
              {b.code ? <p className="text-xs font-bold text-emerald-700 mt-1">{b.code}</p> : ''}
              {b.address ? <p className="text-sm text-slate-500 mt-2">{b.address}</p> : ''}
              {b.phone ? <p className="text-xs text-slate-400 mt-1">{b.phone}</p> : ''}
              <div className="flex gap-2 mt-4">
                {rowActions(
                  isManager()
                    ? [
                        {
                          label: 'Edit',
                          icon: 'fa-pen',
                          onClick: () => {
                            openBranchForm(b.id)
                          },
                        },
                        {
                          label: 'Delete',
                          icon: 'fa-trash',
                          danger: true,
                          onClick: () => {
                            deleteBranch(b.id)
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
            </section>
          ))}
        </div>
      ) : (
        <>
          {emptyState(
            'fa-building',
            'No branches yet',
            isManager() ? 'Add your first branch to get started.' : 'No branches have been added yet.',
          )}
          {isManager() ? (
            <div className="mt-4">
              {primaryBtn(
                'Add branch',
                () => {
                  openBranchForm()
                },
                'fa-plus',
              )}
            </div>
          ) : (
            ''
          )}
        </>
      )}
    </>
  )
}
function openBranchForm(branchId: number | null = null) {
  const b = branchId ? state.branches.find((x) => x.id === branchId) : null
  openModal(
    modalShell(
      b ? 'Edit Branch' : 'Add Branch',
      <form
        noValidate
        onSubmit={(event) =>
          submitForm(event, async (fd) => {
            const body = {
              name: fd.get('name').trim(),
              code: fd.get('code').trim(),
              address: fd.get('address').trim(),
              phone: fd.get('phone').trim(),
              isActive: fd.get('isActive') === 'true',
            }
            if (b) await apiJson(`/api/branches/${b.id}`, 'PUT', body)
            else await apiJson('/api/branches', 'POST', body)
            closeModal()
            showToast('Branch saved.', 'success')
            await reload(['branches'])
            renderCurrentView()
          })
        }
        id="branch-form"
        className="fk-form-grid"
      >
        {field(
          'Branch name *',
          textInput('name', b?.name || '', { required: true, maxLength: 100, placeholder: 'Branch name' }),
        )}
        {field('Code', textInput('code', b?.code || '', { maxLength: 20, placeholder: 'Branch code' }))}
        <div className="fk-span-2">
          {field(
            'Address',
            textInput('address', b?.address || '', { maxLength: 500, placeholder: 'Address' }),
          )}
        </div>
        {field(
          'Phone',
          textInput('phone', b?.phone || '', {
            maxLength: 30,
            inputMode: 'tel',
            placeholder: 'Phone number',
          }),
        )}
        {field(
          'Status',
          switchInput('isActive', b?.isActive ?? true, { label: 'Active', description: 'Branch is in use' }),
        )}
        {formButtons(b ? 'Save Changes' : 'Add Branch')}
      </form>,
    ),
  )
}
async function deleteBranch(branchId) {
  const b = state.branches.find((x) => x.id === branchId)
  if (
    !(await confirmAction(
      'Delete Branch',
      `Delete ${b ? b.name : 'this branch'}? This cannot be undone.`,
      'Delete',
    ))
  )
    return
  try {
    await apiJson(`/api/branches/${branchId}`, 'DELETE')
    showToast('Branch deleted.', 'success')
    await reload(['branches'])
    renderCurrentView()
  } catch (err) {
    showToast(err.message, 'error')
  }
}
