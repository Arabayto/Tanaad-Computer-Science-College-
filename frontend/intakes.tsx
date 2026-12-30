import { state, ui, reload } from './store'
import { num, plural, titleCase, badge, statusBadge, fmtDate, money, emptyState } from './format'
import { isManager, branchOptions, apiJson } from './session'
import { primaryBtn, rowActions } from './actions'
import { renderCurrentView } from './navigation'
import { openStudentForm } from './registration'
import { openModal, modalShell, closeModal } from './dialogs'
import { field, textInput, switchInput, selectInput, textareaInput } from './fields'
import { dateInput } from './dates'
import { formButtons, submitForm, confirmAction } from './forms'
import { showToast } from './notifications'
export { renderIntakes }

function renderIntakes() {
  const years = [
    ...new Set<number>(state.intakes.map((i) => num(i.year) || new Date(i.startDate).getFullYear())),
  ].sort((a, b) => b - a)
  const year = ui.intakeYear || String(new Date().getFullYear())
  const rows = state.intakes
    .filter((i) => String(num(i.year) || new Date(i.startDate).getFullYear()) === year)
    .sort((a, b) => Date.parse(a.startDate) - Date.parse(b.startDate))
  return (
    <>
      <div className="toolbar">
        <span className="text-sm" style={{ color: 'var(--text-2)' }}>
          {plural(state.intakes.length, 'intake batch', 'intake batches')}
        </span>
        <span className="spacer"></span>
        {isManager()
          ? primaryBtn(
              'New intake',
              () => {
                openIntakeForm()
              },
              'fa-calendar-plus',
            )
          : ''}
      </div>
      <div className="tabs" role="tablist" aria-label="Intake year">
        {years.map((y) => (
          <button
            type="button"
            role="tab"
            aria-selected={String(y) === year}
            className="tab"
            onClick={() => {
              ui.intakeYear = String(y)
              renderCurrentView()
            }}
          >
            {y}
          </button>
        ))}
      </div>
      {rows.length ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {rows.map((i) => {
            const collected = num(i.totalFeesCollected),
              dueNow = num(i.dueNowAmount)
            return (
              <section className="card" style={{ display: 'flex', flexDirection: 'column' }}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-semibold" style={{ fontSize: '16px', lineHeight: '24px' }}>
                      {titleCase(i.name)}
                    </h3>
                    <p className="text-xs mono" style={{ color: 'var(--text-3)' }}>
                      {i.code}
                    </p>
                    {i.branchName ? <p className="mt-1">{badge(titleCase(i.branchName), 'info')}</p> : ''}
                  </div>
                  {statusBadge(i.registrationOpen ? 'Open' : 'Closed')}
                </div>
                <dl className="text-sm mt-3" style={{ color: 'var(--text-2)' }}>
                  <div className="flex justify-between gap-3">
                    <dt>Registration window</dt>
                    <dd className="font-semibold" style={{ color: 'var(--text)' }}>
                      {fmtDate(i.startDate)} – {fmtDate(i.endDate)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 mt-1">
                    <dt>Classes start</dt>
                    <dd className="font-semibold" style={{ color: 'var(--text)' }}>
                      {fmtDate(i.startDate)}
                    </dd>
                  </div>
                </dl>
                <p className="text-sm mt-3" style={{ color: 'var(--text-2)' }}>
                  {plural(num(i.totalStudentsEnrolled), 'student')} · {num(i.activeStudents)} active ·{' '}
                  {plural(num(i.totalSectionsCount), 'section')}
                </p>
                <p className="text-sm mt-3">
                  Collected <strong style={{ color: 'var(--success)' }}>{money(collected)}</strong>· due now{' '}
                  <strong>{money(dueNow)}</strong>
                </p>
                {i.branchScopedStats ? (
                  <p className="text-xs mt-2" style={{ color: 'var(--text-3)' }}>
                    Your branch only — other branches are not counted here.
                  </p>
                ) : (
                  ''
                )}
                <div className="flex items-center gap-2" style={{ marginTop: 'auto', paddingTop: '16px' }}>
                  {rowActions([
                    {
                      label: 'Enroll student',
                      icon: 'fa-user-plus',
                      onClick: () => {
                        openStudentForm(null, { intakeId: i.id })
                      },
                    },
                    isManager()
                      ? {
                          label: 'Edit',
                          icon: 'fa-pen',
                          onClick: () => {
                            openIntakeForm(i.id)
                          },
                        }
                      : null,
                    isManager()
                      ? {
                          label: 'Delete intake',
                          icon: 'fa-trash',
                          danger: true,
                          onClick: () => {
                            deleteIntake(i.id)
                          },
                        }
                      : null,
                  ])}
                </div>
              </section>
            )
          })}
        </div>
      ) : (
        emptyState(
          'fa-calendar-range',
          `No intakes in ${year}`,
          'Create an intake batch for this year.',
          isManager() ? (
            <div className="mt-4">
              {primaryBtn(
                'New intake',
                () => {
                  openIntakeForm()
                },
                'fa-calendar-plus',
              )}
            </div>
          ) : (
            ''
          ),
        )
      )}
    </>
  )
}

function openIntakeForm(intakeId: number | null = null) {
  const i = intakeId ? state.intakes.find((x) => x.id === intakeId) : null
  const now = new Date()
  const defaultStart = i?.startDate || new Date(now.getFullYear(), now.getMonth(), 1).toISOString()
  const defaultEnd = i?.endDate || new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString()
  openModal(
    modalShell(
      i ? 'Edit Intake' : 'New Intake',
      <form
        noValidate
        onSubmit={(event) =>
          submitForm(event, async (fd) => {
            const body = {
              name: fd.get('name').trim(),
              code: fd.get('code').trim(),
              startDate: fd.get('startDate'),
              endDate: fd.get('endDate'),
              registrationOpen: fd.get('registrationOpen') === 'true',
              notes: fd.get('notes').trim(),
              branchId: fd.get('branchId') ? num(fd.get('branchId')) : null,
            }
            if (i) await apiJson(`/api/intakes/${i.id}`, 'PUT', body)
            else await apiJson('/api/intakes', 'POST', body)
            closeModal()
            showToast('Intake saved.', 'success')
            await reload(['intakes', 'dashboard'])
            renderCurrentView()
          })
        }
        id="intake-form"
        className="fk-form-grid"
      >
        {field(
          'Name *',
          textInput('name', i?.name || '', {
            required: true,
            maxLength: 100,
            placeholder: 'January 2027 Batch',
          }),
          'A month name like February 2027 sets the dates to that month.',
        )}
        {field(
          'Code',
          textInput('code', i?.code || '', { maxLength: 40, placeholder: 'BATCH-2027-01' }),
          'Auto-generated if blank',
        )}
        {field(
          'Start date *',
          dateInput('startDate', defaultStart, { required: true }, { ariaLabel: 'Start date' }),
        )}
        {field('End date *', dateInput('endDate', defaultEnd, { required: true }, { ariaLabel: 'End date' }))}
        {field(
          'Registration',
          switchInput('registrationOpen', i?.registrationOpen ?? true, {
            label: 'Registration open',
            description: 'Students can enroll in this intake',
          }),
        )}
        {field('Branch', selectInput('branchId', branchOptions('Shared / all branches'), i?.branchId ?? ''))}
        <div className="fk-span-2">
          {field('Notes', textareaInput('notes', i?.notes || '', { maxLength: 2000 }))}
        </div>
        {formButtons(i ? 'Save Changes' : 'Create Intake')}
      </form>,
    ),
  )
}
async function deleteIntake(intakeId) {
  const i = state.intakes.find((x) => x.id === intakeId)
  if (
    !(await confirmAction(
      'Delete Intake',
      `Delete ${i?.name || 'this intake'}? This only works if nothing references it.`,
      'Delete',
    ))
  )
    return
  try {
    await apiJson(`/api/intakes/${intakeId}`, 'DELETE')
    showToast('Intake deleted.', 'success')
    await reload(['intakes', 'dashboard'])
    renderCurrentView()
  } catch (err) {
    showToast(err.message, 'error')
  }
}
