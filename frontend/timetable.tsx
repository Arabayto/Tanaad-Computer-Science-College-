import { state, ui } from './store'
import { DAYS, num, badge, emptyState } from './format'
import { pageHeader, btn } from './actions'
import { isManager } from './session'
import { navigate, renderCurrentView } from './navigation'
export { renderTimetable }

function renderTimetable() {
  const days = state.timetable?.days || []
  const selected = ui.timetableDay || DAYS[new Date().getDay()] || 'Saturday'
  const day = days.find((d) => d.day === selected) || { day: selected, totalClasses: 0, timeSlots: [] }
  return (
    <>
      {pageHeader(
        'Timetable',
        `${num(state.timetable?.totalSchedules)} scheduled classes each week`,
        isManager()
          ? btn(
              'Manage Sections',
              () => {
                navigate('classes')
              },
              'dark',
              'fa-presentation',
            )
          : '',
      )}
      {
        <>
          <div className="chip-row">
            {DAYS.map((d) => {
              const count = days.find((x) => x.day === d)?.totalClasses || 0
              return (
                <button
                  onClick={() => {
                    ui.timetableDay = d
                    renderCurrentView()
                  }}
                  className="section-chip"
                  aria-pressed={d === selected}
                >
                  {d}
                  {count > 0 ? ` · ${count}` : ''}
                </button>
              )
            })}
          </div>
          {(day.timeSlots || []).length ? (
            <div className="space-y-4">
              {day.timeSlots.map((slot) => (
                <section className="card">
                  <div className="flex flex-wrap items-center gap-3 mb-4">
                    <h4 className="font-semibold text-slate-900">{slot.timeSlotName}</h4>
                    {badge(slot.sessionType, 'slate')}
                    {slot.hasParallelClasses ? badge(`${slot.parallelCount} parallel classes`, 'amber') : ''}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                    {(slot.classes || []).map((c) => (
                      <div className="border border-slate-100 bg-slate-50/60 rounded-2xl p-4">
                        <p className="font-semibold text-slate-900">{c.courseName}</p>
                        <p className="text-sm text-slate-500">{c.moduleName || c.categoryName || ''}</p>
                        <p className="text-xs text-slate-500 mt-2">
                          {c.sectionName} · {c.intakeName}
                          {c.branchName ? ' · ' + c.branchName : ''}
                        </p>
                        <p className="text-xs text-slate-500">
                          {c.roomName} · {c.instructorName}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            emptyState(
              'fa-calendar-clock',
              `No classes on ${selected}`,
              'Add a schedule from Class Sections to fill this day.',
            )
          )}
        </>
      }
    </>
  )
}
