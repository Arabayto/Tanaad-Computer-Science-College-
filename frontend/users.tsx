import { pageHeader, primaryBtn, rowActions } from './actions'
import { state, reload } from './store'
import { tableWrap } from './tables'
import { badge, statusBadge, fmtDateTime, emptyState, num } from './format'
import { roleLabel, branchNameById, branchOptions, apiJson } from './session'
import { openModal, modalShell, captureModal, closeModal } from './dialogs'
import { field, textInput, optionTiles, selectInput, switchInput } from './fields'
import { formButtons, submitForm, confirmAction } from './forms'
import { showToast } from './notifications'
import { renderCurrentView } from './navigation'
export { renderUsers }

function renderUsers() {
  return (
    <>
      {pageHeader(
        'Users & Roles',
        `${state.users.length} accounts`,
        primaryBtn(
          'Add user',
          () => {
            openUserForm()
          },
          'fa-user-plus',
        ),
      )}
      {state.users.length
        ? tableWrap(
            ['User', 'Email', 'Role', 'Branch', 'Status', 'Last Login', 'Actions'],
            state.users.map((u) => (
              <tr>
                <td className="px-4 py-3">
                  <span className="font-bold">{u.fullName}</span>
                  <span className="block text-xs text-slate-400 font-mono">{u.username}</span>
                </td>
                <td className="px-4 py-3">{u.email}</td>
                <td className="px-4 py-3">
                  {badge(roleLabel(u.role), u.role === 'Manager' ? 'amber' : 'slate')}
                </td>
                <td className="px-4 py-3">
                  {u.branchName ||
                    branchNameById(u.branchId) ||
                    (u.role === 'Manager' ? 'All branches' : '—')}
                </td>
                <td className="px-4 py-3">{statusBadge(u.isActive ? 'Active' : 'Inactive')}</td>
                <td className="px-4 py-3">{fmtDateTime(u.lastLoginAt)}</td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1.5 justify-end">
                    {rowActions([
                      {
                        label: 'Edit',
                        icon: 'fa-pen',
                        onClick: () => {
                          openUserForm(u.id)
                        },
                      },
                      {
                        label: 'Reset password',
                        icon: 'fa-key',
                        onClick: () => {
                          resetUserPassword(u.id)
                        },
                      },
                      {
                        label: 'Delete',
                        icon: 'fa-trash',
                        danger: true,
                        onClick: () => {
                          deleteUser(u.id)
                        },
                      },
                    ])}
                  </div>
                </td>
              </tr>
            )),
          )
        : emptyState('fa-users', 'No users', 'Add the first user account.')}
    </>
  )
}
function refreshUserBranch(form) {
  if (!form) return
  const role = form.querySelector('[name="role"]')?.value
  const branch = form.querySelector('[name="branchId"]')
  if (!branch) return
  branch.required = role !== 'Manager'
  if (role === 'Manager') branch.value = ''
}
function openUserForm(userId: number | null = null) {
  const u = userId ? state.users.find((x) => x.id === userId) : null
  openModal(
    modalShell(
      u ? 'Edit User' : 'Add User',
      <form
        noValidate
        onSubmit={(event) =>
          submitForm(event, async (fd) => {
            const role = fd.get('role')
            const branchId = role === 'Manager' ? null : fd.get('branchId') ? num(fd.get('branchId')) : null
            if (role !== 'Manager' && !branchId) throw new Error('Branch is required for non-Manager users.')
            if (u) {
              await apiJson(`/api/users/${u.id}`, 'PUT', {
                email: fd.get('email').trim(),
                fullName: fd.get('fullName').trim(),
                role,
                branchId,
                isActive: fd.get('isActive') === 'true',
              })
            } else {
              await apiJson('/api/users', 'POST', {
                username: fd.get('username').trim(),
                email: fd.get('email').trim(),
                fullName: fd.get('fullName').trim(),
                password: fd.get('password'),
                role,
                branchId,
                isActive: fd.get('isActive') === 'true',
              })
            }
            closeModal()
            showToast('User saved.', 'success')
            await reload(['users'])
            renderCurrentView()
          })
        }
        id="user-form"
        className="fk-form-grid"
      >
        {u
          ? ''
          : field(
              'Username *',
              textInput('username', '', {
                required: true,
                minLength: 3,
                maxLength: 50,
                autoComplete: 'off',
                placeholder: 'Username',
              }),
            )}
        {field(
          'Full name *',
          textInput('fullName', u?.fullName || '', {
            required: true,
            maxLength: 100,
            placeholder: 'Full name',
          }),
        )}
        {field(
          'Email *',
          textInput(
            'email',
            u?.email || '',
            { required: true, maxLength: 100, placeholder: 'name@example.com' },
            { type: 'email' },
          ),
        )}
        <div className="fk-span-2">
          {field(
            'Role *',
            optionTiles(
              'role',
              [
                { value: 'Manager', label: 'Manager', icon: 'fa-user-shield' },
                { value: 'Cashier', label: 'Cashier', icon: 'fa-cash-register' },
                { value: 'Teacher', label: 'Teacher', icon: 'fa-chalkboard-user' },
              ],
              u?.role || 'Cashier',
              {
                onInput: (event) => {
                  refreshUserBranch(event.currentTarget.form)
                },
              },
              { ariaLabel: 'Role' },
            ),
          )}
        </div>
        {field(
          'Branch',
          selectInput('branchId', branchOptions('All branches (Manager)'), u?.branchId ?? ''),
          'Required for Cashier and Teacher. Manager sees all branches.',
        )}
        {u
          ? ''
          : field(
              'Password *',
              textInput(
                'password',
                '',
                { required: true, minLength: 12, autoComplete: 'new-password' },
                { type: 'password' },
              ),
              'At least 12 characters.',
            )}
        {field(
          'Status',
          switchInput('isActive', u?.isActive ?? true, { label: 'Active', description: 'User can sign in' }),
        )}
        {formButtons(u ? 'Save Changes' : 'Add User')}
      </form>,
    ),
    'lg',
  )
  refreshUserBranch(document.getElementById('user-form'))
  captureModal()
}
async function resetUserPassword(userId) {
  const u = state.users.find((x) => x.id === userId)
  openModal(
    modalShell(
      'Reset Password',
      <form
        noValidate
        onSubmit={(event) =>
          submitForm(event, async (fd) => {
            await apiJson(`/api/users/${userId}/reset-password`, 'POST', {
              newPassword: fd.get('newPassword'),
            })
            closeModal()
            showToast('Password reset.', 'success')
          })
        }
        id="reset-form"
        style={{ display: 'grid', rowGap: '20px' }}
      >
        <p className="text-sm" style={{ color: 'var(--text-2)' }}>
          Set a new password for <strong>{u?.fullName || ''}</strong> ({u?.username || ''}). Their current
          sessions will be signed out.
        </p>
        {field(
          'New password *',
          textInput(
            'newPassword',
            '',
            { required: true, minLength: 12, autoComplete: 'new-password' },
            { type: 'password' },
          ),
          'At least 12 characters.',
        )}
        {formButtons('Reset Password')}
      </form>,
    ),
    'sm',
  )
}
async function deleteUser(userId) {
  const u = state.users.find((x) => x.id === userId)
  if (
    !(await confirmAction(
      'Delete User',
      `Delete account ${u?.username || ''}? Deactivating is safer if they may return.`,
      'Delete',
    ))
  )
    return
  try {
    await apiJson(`/api/users/${userId}`, 'DELETE')
    showToast('User deleted.', 'success')
    await reload(['users'])
    renderCurrentView()
  } catch (err) {
    showToast(err.message, 'error')
  }
}
