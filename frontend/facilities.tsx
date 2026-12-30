import { pageHeader, primaryBtn, btn, rowActions } from './actions'
import { state, reload } from './store'
import { isManager, apiJson } from './session'
import { statusBadge, num, badge } from './format'
import { tableWrap } from './tables'
import { openModal, modalShell, closeModal } from './dialogs'
import { field, textInput, numberInput, segmentedInput, textareaInput, switchInput } from './fields'
import { formButtons, submitForm, confirmAction } from './forms'
import { showToast } from './notifications'
import { renderCurrentView } from './navigation'
import { timeInput } from './dates'
export { renderRooms }

function renderRooms() {
  return (
    <>
      {pageHeader(
        'Rooms & Faculty',
        `${state.rooms.length} rooms · ${state.instructors.length} instructors · ${state.slots.length} time slots`,
        isManager() ? (
          <>
            {
              <>
                {primaryBtn(
                  'Add room',
                  () => {
                    openRoomForm()
                  },
                  'fa-plus',
                )}
                {btn(
                  'Add instructor',
                  () => {
                    openInstructorForm()
                  },
                  'secondary',
                  'fa-user-plus',
                )}
              </>
            }
            {btn(
              'Add time slot',
              () => {
                openTimeSlotForm()
              },
              'secondary',
              'fa-clock',
            )}
          </>
        ) : (
          ''
        ),
      )}
      {
        <>
          <h4 className="font-semibold text-slate-900 mb-3">Rooms</h4>
          {state.rooms.length ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mb-8">
              {state.rooms.map((r) => (
                <section className="card">
                  <div className="flex items-start justify-between">
                    <h5 className="font-semibold text-slate-900">{r.name}</h5>
                    {statusBadge(r.status)}
                  </div>
                  <p className="text-sm text-slate-500 mt-2">
                    {num(r.capacity)} seats · {num(r.scheduledClassesCount)} scheduled classes/week
                  </p>
                  {r.notes ? <p className="text-xs text-slate-400 mt-1">{r.notes}</p> : ''}
                  <div className="flex gap-2 mt-4">
                    {rowActions(
                      isManager()
                        ? [
                            {
                              label: 'Edit',
                              icon: 'fa-pen',
                              onClick: () => {
                                openRoomForm(r.id)
                              },
                            },
                            {
                              label: 'Delete',
                              icon: 'fa-trash',
                              danger: true,
                              onClick: () => {
                                deleteRoom(r.id)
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
            <p className="text-sm text-slate-500 mb-8">No rooms yet.</p>
          )}
          <h4 className="font-semibold text-slate-900 mb-3">Instructors</h4>
          {state.instructors.length ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mb-8">
              {state.instructors.map((i) => (
                <section className="card">
                  <div className="flex items-start justify-between">
                    <h5 className="font-semibold text-slate-900">{i.name}</h5>
                    {statusBadge(i.status)}
                  </div>
                  <p className="text-sm text-slate-500 mt-2">{i.specialization || ''}</p>
                  <p className="text-xs text-slate-400 mt-1">
                    {i.phone || ''} {i.email || ''}
                  </p>
                  <p className="text-xs text-slate-400">
                    {num(i.scheduledClassesCount)} scheduled classes/week
                  </p>
                  <div className="flex gap-2 mt-4">
                    {rowActions(
                      isManager()
                        ? [
                            {
                              label: 'Edit',
                              icon: 'fa-pen',
                              onClick: () => {
                                openInstructorForm(i.id)
                              },
                            },
                            {
                              label: 'Delete',
                              icon: 'fa-trash',
                              danger: true,
                              onClick: () => {
                                deleteInstructor(i.id)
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
            <p className="text-sm text-slate-500 mb-8">No instructors yet.</p>
          )}
          <h4 className="font-semibold text-slate-900 mb-3">Time Slots</h4>
          {state.slots.length ? (
            tableWrap(
              ['Slot', 'Start', 'End', 'Session', 'Status', 'Actions'],
              state.slots.map((t) => (
                <tr>
                  <td className="px-4 py-3 font-bold">{t.name}</td>
                  <td className="px-4 py-3">{t.startTime}</td>
                  <td className="px-4 py-3">{t.endTime}</td>
                  <td className="px-4 py-3">{badge(t.sessionType, 'slate')}</td>
                  <td className="px-4 py-3">{statusBadge(t.isActive ? 'Active' : 'Inactive')}</td>
                  <td className="px-4 py-3">
                    <div className="flex gap-1.5 justify-end">
                      {rowActions(
                        isManager()
                          ? [
                              {
                                label: 'Edit',
                                icon: 'fa-pen',
                                onClick: () => {
                                  openTimeSlotForm(t.id)
                                },
                              },
                              {
                                label: 'Delete',
                                icon: 'fa-trash',
                                danger: true,
                                onClick: () => {
                                  deleteTimeSlot(t.id)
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
            <p className="text-sm text-slate-500">No time slots yet.</p>
          )}
        </>
      }
    </>
  )
}
function openRoomForm(roomId: number | null = null) {
  const r = roomId ? state.rooms.find((x) => x.id === roomId) : null
  openModal(
    modalShell(
      r ? 'Edit Room' : 'Add Room',
      <form
        noValidate
        onSubmit={(event) =>
          submitForm(event, async (fd) => {
            const body = {
              name: fd.get('name').trim(),
              capacity: num(fd.get('capacity')),
              status: fd.get('status'),
              notes: fd.get('notes').trim(),
            }
            if (r) await apiJson(`/api/rooms/${r.id}`, 'PUT', body)
            else await apiJson('/api/rooms', 'POST', body)
            closeModal()
            showToast('Room saved.', 'success')
            await reload(['rooms', 'sections', 'timetable'])
            renderCurrentView()
          })
        }
        id="room-form"
        className="fk-form-grid"
      >
        {field(
          'Room name *',
          textInput('name', r?.name || '', { required: true, maxLength: 60, placeholder: 'e.g. Room 1' }),
        )}
        {field(
          'Capacity *',
          numberInput(
            'capacity',
            r?.capacity ?? 30,
            { required: true, min: '1', max: '10000', step: '1' },
            { suffix: 'seats', stepper: true },
          ),
        )}
        <div className="fk-span-2">
          {field(
            'Status',
            segmentedInput(
              'status',
              ['Available', 'Maintenance', 'Unavailable'],
              ['Available', 'Maintenance', 'Unavailable'].includes(r?.status) ? r.status : 'Available',
              {},
              { ariaLabel: 'Status' },
            ),
          )}
        </div>
        <div className="fk-span-2">
          {field('Notes', textareaInput('notes', r?.notes || '', { maxLength: 2000 }))}
        </div>
        {formButtons(r ? 'Save Changes' : 'Add Room')}
      </form>,
    ),
  )
}
async function deleteRoom(roomId) {
  if (
    !(await confirmAction(
      'Delete Room',
      'Delete this room? It must not be used by sections or schedules.',
      'Delete',
    ))
  )
    return
  try {
    await apiJson(`/api/rooms/${roomId}`, 'DELETE')
    showToast('Room deleted.', 'success')
    await reload(['rooms'])
    renderCurrentView()
  } catch (err) {
    showToast(err.message, 'error')
  }
}
function openInstructorForm(instructorId: number | null = null) {
  const i = instructorId ? state.instructors.find((x) => x.id === instructorId) : null
  openModal(
    modalShell(
      i ? 'Edit Instructor' : 'Add Instructor',
      <form
        noValidate
        onSubmit={(event) =>
          submitForm(event, async (fd) => {
            const body = {
              name: fd.get('name').trim(),
              specialization: fd.get('specialization').trim(),
              phone: fd.get('phone').trim(),
              email: fd.get('email').trim(),
              status: fd.get('status'),
              notes: fd.get('notes').trim(),
            }
            if (i) await apiJson(`/api/instructors/${i.id}`, 'PUT', body)
            else await apiJson('/api/instructors', 'POST', body)
            closeModal()
            showToast('Instructor saved.', 'success')
            await reload(['instructors', 'sections', 'timetable'])
            renderCurrentView()
          })
        }
        id="instructor-form"
        className="fk-form-grid"
      >
        {field(
          'Name *',
          textInput('name', i?.name || '', {
            required: true,
            maxLength: 120,
            placeholder: 'Instructor name',
          }),
        )}
        {field(
          'Specialization',
          textInput('specialization', i?.specialization || '', {
            maxLength: 120,
            placeholder: 'Specialization',
          }),
        )}
        {field(
          'Phone',
          textInput('phone', i?.phone || '', {
            maxLength: 30,
            inputMode: 'tel',
            placeholder: 'Phone number',
          }),
        )}
        {field(
          'Email',
          textInput(
            'email',
            i?.email || '',
            { maxLength: 120, placeholder: 'name@example.com' },
            { type: 'email' },
          ),
        )}
        {field(
          'Status',
          segmentedInput(
            'status',
            ['Active', 'Inactive'],
            i?.status === 'Inactive' ? 'Inactive' : 'Active',
            {},
            { ariaLabel: 'Status' },
          ),
        )}
        <div className="fk-span-2">
          {field('Notes', textareaInput('notes', i?.notes || '', { maxLength: 2000 }))}
        </div>
        {formButtons(i ? 'Save Changes' : 'Add Instructor')}
      </form>,
    ),
  )
}
async function deleteInstructor(instructorId) {
  if (
    !(await confirmAction(
      'Delete Instructor',
      'Delete this instructor? They must not be used by sections or schedules.',
      'Delete',
    ))
  )
    return
  try {
    await apiJson(`/api/instructors/${instructorId}`, 'DELETE')
    showToast('Instructor deleted.', 'success')
    await reload(['instructors'])
    renderCurrentView()
  } catch (err) {
    showToast(err.message, 'error')
  }
}
function openTimeSlotForm(slotId: number | null = null) {
  const t = slotId ? state.slots.find((x) => x.id === slotId) : null
  openModal(
    modalShell(
      t ? 'Edit Time Slot' : 'Add Time Slot',
      <form
        noValidate
        onSubmit={(event) =>
          submitForm(event, async (fd) => {
            const body = {
              name: fd.get('name').trim(),
              startTime: fd.get('startTime'),
              endTime: fd.get('endTime'),
              sessionType: fd.get('sessionType'),
              isActive: fd.get('isActive') === 'true',
            }
            if (body.endTime <= body.startTime) throw new Error('End time must be after start time.')
            if (t) await apiJson(`/api/timeslots/${t.id}`, 'PUT', body)
            else await apiJson('/api/timeslots', 'POST', body)
            closeModal()
            showToast('Time slot saved.', 'success')
            await reload(['slots', 'timetable', 'sections'])
            renderCurrentView()
          })
        }
        id="slot-form"
        className="fk-form-grid"
      >
        {field('Start time *', timeInput('startTime', t?.startTime || '08:00', { required: true }))}
        {field('End time *', timeInput('endTime', t?.endTime || '09:00', { required: true }))}
        {field(
          'Session',
          segmentedInput(
            'sessionType',
            ['Morning', 'Afternoon', 'Evening'],
            t?.sessionType || 'Morning',
            {},
            { ariaLabel: 'Session' },
          ),
        )}
        {field(
          'Status',
          switchInput('isActive', t?.isActive ?? true, {
            label: 'Active',
            description: 'Time slot can be assigned',
          }),
        )}
        <div className="fk-span-2">
          {field(
            'Name',
            textInput('name', t?.name || '', { maxLength: 60 }),
            'Auto-generated from times if blank',
          )}
        </div>
        {formButtons(t ? 'Save Changes' : 'Add Time Slot')}
      </form>,
    ),
  )
}
async function deleteTimeSlot(slotId) {
  if (
    !(await confirmAction(
      'Delete Time Slot',
      'Delete this time slot? It must not be used by schedules. Deactivate it instead if it is in use.',
      'Delete',
    ))
  )
    return
  try {
    await apiJson(`/api/timeslots/${slotId}`, 'DELETE')
    showToast('Time slot deleted.', 'success')
    await reload(['slots', 'timetable'])
    renderCurrentView()
  } catch (err) {
    showToast(err.message, 'error')
  }
}
