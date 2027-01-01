import {
  sectionDisplayParts,
  scheduleTimeLabel,
  sectionTimeSortKey,
  sectionDisplayLabel,
  courseComboOptions,
  batchComboOptions,
  roomComboOptions,
  instructorComboOptions,
  sectionById,
  timeSlotComboOptions,
} from './options'
import { num, DAYS, badge, statusBadge, emptyState, fmtDate } from './format'
import { ui, state, reload } from './store'
import { scopedIntakeName, navigate, renderCurrentView } from './navigation'
import { pageHeader, primaryBtn, searchBox, rowActions, btn } from './actions'
import { isManager, branchBadge, branchOptions, apiJson, api } from './session'
import { renderCurrentViewKeepFocus } from './students'
import { openModal, modalShell, closeModal } from './dialogs'
import { formSection, field, textInput, numberInput, selectInput, optionTiles } from './fields'
import { comboInput } from './combobox'
import { formButtons, submitForm, confirmAction } from './forms'
import { showToast } from './notifications'
import { mount } from './runtime'
import { tableWrap } from './tables'
export { renderClasses }

// Cards are labelled time first · component/course · batch · branch ·
// room/teacher, sorted by class time. Sections that would look identical
// under that label (legacy duplicates differing only by an old
// "Afternoon"/"Evening" name) are merged into one card with the combined
// student count; the underlying sections stay listed in the card footer
// so the Manager can still edit/delete each one.
function groupClassSections(sections) {
  const groups = new Map()
  for (const sec of sections || []) {
    const parts = sectionDisplayParts(sec)
    const key = [
      parts.time || `unscheduled:${sec.id}`,
      parts.component || sec.courseName || '',
      parts.batch,
      parts.branch,
      parts.room,
      parts.teacher,
      sec.status || '',
    ]
      .join('|')
      .toLowerCase()
    if (!groups.has(key)) {
      groups.set(key, { key, parts, sections: [], enrolledCount: 0, maxCapacity: 0, schedules: [] })
    }
    const group = groups.get(key)
    group.sections.push(sec)
    group.enrolledCount += num(sec.enrolledCount ?? sec.studentCount)
    group.maxCapacity += num(sec.maxCapacity)
    for (const sc of sec.schedules || []) {
      const scheduleKey = [sc.dayOfWeek, scheduleTimeLabel(sc), sc.roomName || '', sc.instructorName || '']
        .join('|')
        .toLowerCase()
      if (!group.schedules.some((x) => x._key === scheduleKey)) {
        group.schedules.push({ ...sc, _key: scheduleKey, _sectionId: sec.id })
      }
    }
  }
  return [...groups.values()].sort(
    (a, b) =>
      sectionTimeSortKey(a.sections[0]) - sectionTimeSortKey(b.sections[0]) ||
      String(a.parts.component || a.parts.course).localeCompare(
        String(b.parts.component || b.parts.course),
      ) ||
      String(a.parts.batch).localeCompare(String(b.parts.batch)),
  )
}
// "Saturday, Sunday, Monday · 8:00 AM – 9:00 AM · Room 1 · Teacher"
function scheduleSummaryLines(schedules) {
  const byTime = new Map()
  for (const sc of schedules || []) {
    const key = [scheduleTimeLabel(sc), sc.roomName || '', sc.instructorName || ''].join('|').toLowerCase()
    if (!byTime.has(key)) byTime.set(key, { sc, days: [] })
    if (sc.dayOfWeek && !byTime.get(key).days.includes(sc.dayOfWeek)) {
      byTime.get(key).days.push(sc.dayOfWeek)
    }
  }
  return [...byTime.values()].map(({ sc, days }) => {
    const orderedDays = [...days].sort((a, b) => DAYS.indexOf(a) - DAYS.indexOf(b))
    return [orderedDays.join(', '), scheduleTimeLabel(sc), sc.roomName, sc.instructorName]
      .filter(Boolean)
      .join(' · ')
  })
}
function renderClasses() {
  const term = ui.classSearch.toLowerCase()
  const scopeName = scopedIntakeName()
  const visible = (state.sections || []).filter(
    (sec) =>
      (!ui.intakeScope ||
        String(sec.intakeId ?? '') === String(ui.intakeScope) ||
        sec.intakeName === scopeName) &&
      (!term ||
        [
          sectionDisplayLabel(sec, true),
          sec.sectionName,
          sec.courseName,
          sec.moduleName,
          sec.intakeName,
          sec.branchName,
        ]
          .join(' ')
          .toLowerCase()
          .includes(term)),
  )
  const groups = groupClassSections(visible)
  const emptyGroups = groups.filter((g) => g.enrolledCount === 0).length
  return (
    <>
      {pageHeader(
        'Class Sections',
        `${groups.length} class time${groups.length === 1 ? '' : 's'} · ${state.sections.length} sections` +
          (emptyGroups ? ` · ${emptyGroups} with no students yet` : ''),
        isManager()
          ? primaryBtn(
              'Add section',
              () => {
                openSectionForm()
              },
              'fa-plus',
            )
          : '',
      )}
      {
        <>
          <div className="flex flex-wrap gap-3 mb-5">
            {searchBox(
              ui.classSearch,
              (event) => {
                ui.classSearch = event.currentTarget.value
                renderCurrentViewKeepFocus(event.currentTarget)
              },
              'Search by time, component, course or batch…',
            )}
          </div>
          {groups.length ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {groups.map((group) => {
                const sec = group.sections[0]
                const parts = group.parts
                const merged = group.sections.length > 1
                const ids = group.sections.map((x) => x.id).join(',')
                return (
                  <section key={group.key} className="card p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h4 className="font-semibold text-slate-900 text-lg leading-tight">
                          {parts.time || sec.sectionName}
                        </h4>
                        <p className="text-sm font-bold text-slate-700">
                          {parts.component || parts.course || sec.sectionName}
                          {parts.component && parts.course ? (
                            <span className="font-semibold text-slate-400">· {parts.course}</span>
                          ) : (
                            ''
                          )}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {[parts.batch, parts.branch, parts.room, parts.teacher]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </p>
                        <p className="flex flex-wrap gap-1.5 mt-2">
                          {group.enrolledCount > 0
                            ? badge(
                                `${group.enrolledCount} student${group.enrolledCount === 1 ? '' : 's'}`,
                                'green',
                              )
                            : badge('No students assigned yet', 'neutral')}
                          {merged ? badge(`${group.sections.length} duplicate sections merged`, 'blue') : ''}
                          {parts.branch ? branchBadge(parts.branch) : ''}
                        </p>
                      </div>
                      {statusBadge(sec.status)}
                    </div>
                    {group.maxCapacity ? (
                      <div className="mt-4">
                        <div className="flex justify-between text-xs font-bold text-slate-500 mb-1">
                          <span>{group.enrolledCount} enrolled</span>
                          <span>
                            {Math.max(0, group.maxCapacity - group.enrolledCount)} seats left of{' '}
                            {group.maxCapacity}
                          </span>
                        </div>
                        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[var(--brand)]"
                            style={{
                              width: `${Math.min(100, (group.enrolledCount / group.maxCapacity) * 100)}%`,
                            }}
                          ></div>
                        </div>
                      </div>
                    ) : (
                      ''
                    )}
                    <div className="mt-4 space-y-2">
                      {scheduleSummaryLines(group.schedules).length ? (
                        scheduleSummaryLines(group.schedules).map((line) => (
                          <div className="bg-slate-50 rounded-xl px-3 py-2 text-sm font-semibold text-slate-700">
                            {line}
                          </div>
                        ))
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm text-slate-500">No schedule yet.</p>
                          {isManager() &&
                            btn(
                              'Add schedule',
                              () => openScheduleForm(sec.id),
                              'secondary',
                              'fa-calendar-plus',
                            )}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2 mt-4">
                      {rowActions([
                        {
                          label: 'Students',
                          icon: 'fa-eye',
                          onClick: () => {
                            viewSectionStudents(ids)
                          },
                        },
                        group.enrolledCount === 0
                          ? {
                              label: 'Assign student times',
                              icon: 'fa-clock',
                              onClick: () => {
                                navigate('students')
                              },
                            }
                          : null,
                        !merged && group.schedules.length > 0 && isManager()
                          ? {
                              label: 'Add Schedule',
                              icon: 'fa-calendar-plus',
                              onClick: () => {
                                openScheduleForm(sec.id)
                              },
                            }
                          : null,
                        !merged && isManager()
                          ? {
                              label: 'Edit',
                              icon: 'fa-pen',
                              onClick: () => {
                                openSectionForm(sec.id)
                              },
                            }
                          : null,
                        !merged && isManager()
                          ? {
                              label: 'Delete',
                              icon: 'fa-trash',
                              danger: true,
                              onClick: () => {
                                deleteSection(sec.id)
                              },
                            }
                          : null,
                      ])}
                    </div>
                    {merged ? (
                      <div className="mt-4 pt-3 border-t border-slate-100 space-y-1.5">
                        <p className="text-xs font-bold text-slate-400 uppercase tracking-wide">
                          Sections in this class time
                        </p>
                        {group.sections.map((x) => (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                            <span className="font-semibold text-slate-600">
                              {x.sectionName}
                              <span className="text-xs text-slate-400">
                                · {num(x.enrolledCount ?? x.studentCount)} students
                              </span>
                            </span>
                            {isManager() ? (
                              <span className="flex gap-1.5">
                                {rowActions([
                                  {
                                    label: 'Add Schedule',
                                    icon: 'fa-calendar-plus',
                                    onClick: () => {
                                      openScheduleForm(x.id)
                                    },
                                  },
                                  {
                                    label: 'Edit',
                                    icon: 'fa-pen',
                                    onClick: () => {
                                      openSectionForm(x.id)
                                    },
                                  },
                                  {
                                    label: 'Delete',
                                    icon: 'fa-trash',
                                    danger: true,
                                    onClick: () => {
                                      deleteSection(x.id)
                                    },
                                  },
                                ])}
                              </span>
                            ) : (
                              ''
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      ''
                    )}
                  </section>
                )
              })}
            </div>
          ) : (
            emptyState(
              'fa-presentation',
              term ? 'No class sections match your search' : 'No class sections yet',
              term
                ? 'Clear the search to see every class time.'
                : 'Assign a student a class time from Students and their section is created here automatically.',
              isManager() && !term ? (
                <div className="mt-4">
                  {primaryBtn(
                    'Add section',
                    () => {
                      openSectionForm()
                    },
                    'fa-plus',
                  )}
                </div>
              ) : (
                ''
              ),
            )
          )}
        </>
      }
    </>
  )
}

function openSectionForm(sectionId: number | null = null) {
  const s = sectionId ? state.sections.find((x) => x.id === sectionId) : null
  const courseId = s?.courseId || ''
  const modules = state.courses.find((c) => c.id === num(courseId))?.modules || []
  openModal(
    modalShell(
      s ? 'Edit Class Section' : 'Add Class Section',
      <form
        noValidate
        onSubmit={(event) =>
          submitForm(event, async (fd) => {
            const body = {
              sectionName: fd.get('sectionName').trim(),
              status: fd.get('status') || 'Active',
              courseId: num(fd.get('courseId')),
              moduleId: fd.get('moduleId') ? num(fd.get('moduleId')) : null,
              intakeId: num(fd.get('intakeId')),
              maxCapacity: num(fd.get('maxCapacity')),
              roomId: fd.get('roomId') ? num(fd.get('roomId')) : null,
              instructorId: fd.get('instructorId') ? num(fd.get('instructorId')) : null,
              branchId: fd.get('branchId') ? num(fd.get('branchId')) : null,
            }
            if (s) await apiJson(`/api/classsections/${s.id}`, 'PUT', body)
            else {
              const initialTimeSlotId = num(fd.get('initialTimeSlotId')) || null
              const initialScheduleDay = String(fd.get('initialScheduleDay') || '') || null
              if (Boolean(initialTimeSlotId) !== Boolean(initialScheduleDay))
                throw new Error('Select both a day and a time slot for the initial schedule.')
              await apiJson('/api/classsections', 'POST', { ...body, initialTimeSlotId, initialScheduleDay })
            }
            closeModal()
            showToast(s ? 'Section updated.' : 'Section created.', 'success')
            await reload(['sections', 'timetable', 'enrollments', 'dashboard'])
            renderCurrentView()
          })
        }
        id="section-form"
        className="fk-form-grid"
      >
        {formSection('Basics')}
        {field(
          'Section name *',
          textInput('sectionName', s?.sectionName || '', {
            required: true,
            maxLength: 80,
            placeholder: 'e.g. Diploma Evening A',
          }),
        )}
        {field(
          'Course *',
          comboInput(
            'courseId',
            courseComboOptions(state.courses.filter((c) => c.isActive || c.id === num(courseId))),
            courseId,
            {
              placeholder: 'Select course',
              required: true,
              onChange: (event) => {
                refreshSectionModules(event.currentTarget.form)
              },
            },
          ),
        )}
        <div id="section-module-wrap" className="contents">
          {sectionModuleField(courseId, modules, s?.moduleId || '')}
        </div>
        {field(
          'Batch *',
          comboInput('intakeId', batchComboOptions(state.intakes), s?.intakeId || '', {
            placeholder: 'Select batch',
            required: true,
          }),
        )}
        {!s && (
          <>
            {formSection('First class meeting (optional)')}
            {field('Day', selectInput('initialScheduleDay', DAYS, '', {}, { placeholder: 'Select day' }))}
            {field(
              'Time slot',
              comboInput('initialTimeSlotId', timeSlotComboOptions(), '', {
                placeholder: 'Select time slot',
              }),
              'Manage time slots in Rooms & Faculty.',
            )}
          </>
        )}
        {formSection('Capacity & location')}
        {field(
          'Max capacity *',
          numberInput(
            'maxCapacity',
            s?.maxCapacity ?? 30,
            { required: true, min: '1', max: '10000', step: '1' },
            { suffix: 'seats', stepper: true },
          ),
        )}
        {field(
          'Room',
          comboInput(
            'roomId',
            [
              { value: '', label: 'No default room' },
              ...roomComboOptions(state.rooms.filter((r) => r.status === 'Available' || r.id === s?.roomId)),
            ],
            s?.roomId || '',
            { placeholder: 'Select room' },
          ),
        )}
        {field(
          'Instructor',
          comboInput(
            'instructorId',
            [
              { value: '', label: 'No default instructor' },
              ...instructorComboOptions(
                state.instructors.filter((i) => i.status === 'Active' || i.id === s?.instructorId),
              ),
            ],
            s?.instructorId || '',
            { placeholder: 'Select instructor' },
          ),
        )}
        {field('Branch', selectInput('branchId', branchOptions('Shared / all branches'), s?.branchId ?? ''))}
        <div className="fk-span-2">
          {field(
            'Status *',
            optionTiles(
              'status',
              [
                { value: 'Active', label: 'Active', icon: 'fa-circle-check' },
                { value: 'Inactive', label: 'Inactive', icon: 'fa-circle-pause' },
                { value: 'Completed', label: 'Completed', icon: 'fa-flag-checkered' },
                { value: 'Cancelled', label: 'Cancelled', icon: 'fa-ban' },
              ],
              s?.status || 'Active',
              {},
              { ariaLabel: 'Status' },
            ),
          )}
        </div>
        {formButtons(s ? 'Save Changes' : 'Create Section')}
      </form>,
    ),
    'lg',
  )
}
function sectionModuleField(courseId, modules, selected: string | number = '') {
  if (!courseId) {
    return field(
      'Component',
      selectInput('moduleId', [], '', { disabled: true }, { placeholder: 'Select component' }),
      'Choose a course first',
    )
  }
  if (!(modules || []).length) return ''
  return field(
    'Component',
    comboInput(
      'moduleId',
      [
        { value: '', label: 'Whole course' },
        ...modules.map((m) => ({
          value: m.id,
          label: m.name,
          sub: m.sequenceOrder ? `Component ${num(m.sequenceOrder)}` : '',
        })),
      ],
      selected,
      { placeholder: 'Select component' },
    ),
  )
}
function refreshSectionModules(form) {
  const courseId = form.querySelector('[name="courseId"]').value
  const course = state.courses.find((c) => c.id === num(courseId))
  mount(document.getElementById('section-module-wrap'), sectionModuleField(courseId, course?.modules || []))
}
async function deleteSection(sectionId) {
  if (
    !(await confirmAction(
      'Delete Section',
      'Delete this section and its schedules? This only works if no students are enrolled in it.',
      'Delete',
    ))
  )
    return
  try {
    await apiJson(`/api/classsections/${sectionId}`, 'DELETE')
    showToast('Section deleted.', 'success')
    await reload(['sections', 'timetable'])
    renderCurrentView()
  } catch (err) {
    showToast(err.message, 'error')
  }
}
async function viewSectionStudents(sectionIds) {
  const ids = String(sectionIds).split(',').map(num).filter(Boolean)
  try {
    const sections = await Promise.all(ids.map((id) => api(`/api/classsections/${id}`)))
    const seen = new Set()
    const students = sections
      .flatMap((section) => section.students || [])
      .filter((st) => {
        const key = st.id ?? st.studentId ?? `${st.studentCode}|${st.fullName}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
    const titleSection = sections[0] || sectionById(ids[0]) || {}
    openModal(
      modalShell(
        `${sectionDisplayLabel(titleSection, true) || titleSection.sectionName || 'Class'} — Students`,
        students.length ? (
          tableWrap(
            ['Student', 'Phone', 'Status', 'Enrolled'],
            students.map((st) => (
              <tr>
                <td className="px-4 py-3">
                  <span className="font-bold">{st.fullName}</span>
                  <span className="block text-xs text-slate-400 font-mono">{st.studentCode}</span>
                </td>
                <td className="px-4 py-3">{st.phone || '—'}</td>
                <td className="px-4 py-3">{statusBadge(st.status)}</td>
                <td className="px-4 py-3">{fmtDate(st.enrolledAt)}</td>
              </tr>
            )),
          )
        ) : (
          <>
            <p className="text-sm text-slate-600 mb-4">
              No students assigned to this time yet — assign student times from Students.
            </p>
            {btn(
              'Go to Students',
              () => {
                closeModal()
                navigate('students')
              },
              'green',
              'fa-graduation-cap',
            )}
          </>
        ),
      ),
      true,
    )
  } catch (err) {
    showToast(err.message, 'error')
  }
}

function openScheduleForm(sectionId, scheduleId: number | null = null) {
  const section = state.sections.find((s) => s.id === sectionId)
  const schedule = scheduleId ? (section?.schedules || []).find((sc) => sc.id === scheduleId) : null
  openModal(
    modalShell(
      schedule ? 'Edit Schedule' : 'Add Schedule',
      <form
        noValidate
        onSubmit={(event) =>
          submitForm(event, async (fd) => {
            const body = {
              classSectionId: sectionId,
              dayOfWeek: fd.get('dayOfWeek'),
              timeSlotId: num(fd.get('timeSlotId')),
              roomId: fd.get('roomId') ? num(fd.get('roomId')) : null,
              instructorId: fd.get('instructorId') ? num(fd.get('instructorId')) : null,
            }
            if (schedule) await apiJson(`/api/classsections/schedule/${schedule.id}`, 'PUT', body)
            else await apiJson('/api/classsections/schedule', 'POST', body)
            closeModal()
            showToast('Schedule saved with no conflicts.', 'success')
            await reload(['sections', 'timetable', 'dashboard'])
            renderCurrentView()
          })
        }
        id="schedule-form"
        className="fk-form-grid"
      >
        <p className="fk-span-2 text-sm" style={{ color: 'var(--text-2)' }}>
          {sectionDisplayLabel(section, true) || section?.sectionName || ''}
        </p>
        {field(
          'Day *',
          selectInput(
            'dayOfWeek',
            DAYS,
            schedule?.dayOfWeek || '',
            { required: true },
            { placeholder: 'Select day', required: true },
          ),
        )}
        {field(
          'Time slot *',
          comboInput('timeSlotId', timeSlotComboOptions(), schedule?.timeSlotId || '', {
            placeholder: 'Select time slot',
            required: true,
          }),
        )}
        {field(
          'Room',
          comboInput(
            'roomId',
            [
              { value: '', label: `Section default (${section?.roomName || 'none'})` },
              ...roomComboOptions(state.rooms.filter((r) => r.status === 'Available')),
            ],
            schedule && schedule.roomId !== section?.roomId ? schedule.roomId : '',
            { placeholder: 'Select room' },
          ),
        )}
        {field(
          'Instructor',
          comboInput(
            'instructorId',
            [
              { value: '', label: `Section default (${section?.instructorName || 'none'})` },
              ...instructorComboOptions(state.instructors.filter((i) => i.status === 'Active')),
            ],
            schedule && schedule.instructorId !== section?.instructorId ? schedule.instructorId : '',
            { placeholder: 'Select instructor' },
          ),
        )}
        {formButtons(schedule ? 'Save Schedule' : 'Add Schedule')}
      </form>,
    ),
  )
}
