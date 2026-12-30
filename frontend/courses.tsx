import { ui, state, reload } from './store'
import { titleCase, statusBadge, num, badge, plural, emptyState } from './format'
import { courseFeeLabel } from './options'
import { rowActions, searchBox, btn, primaryBtn } from './actions'
import { isManager, apiJson, branchOptions } from './session'
import { renderCurrentViewKeepFocus } from './students'
import { openModal, modalShell, closeModal, captureModal } from './dialogs'
import { field, textInput, switchInput, textareaInput, numberInput, optionTiles, selectInput } from './fields'
import { formButtons, submitForm, confirmAction } from './forms'
import { showToast } from './notifications'
import { renderCurrentView } from './navigation'
import { comboInput } from './combobox'
export { renderCourses }

function renderCourses() {
  const term = ui.courseSearch.toLowerCase()
  const courses = state.courses.filter(
    (c) => !term || [c.name, c.code, c.categoryName].join(' ').toLowerCase().includes(term),
  )
  const courseCard = (c) => (
    <section
      className={`card ${c.isActive ? '' : 'opacity-60'}`}
      style={{ display: 'flex', flexDirection: 'column' }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold" style={{ fontSize: '16px', lineHeight: '24px' }}>
            {titleCase(c.name)}
          </h3>
          <p className="text-xs mono" style={{ color: 'var(--text-3)' }}>
            {c.code}
          </p>
        </div>
        {statusBadge(c.isActive ? 'Active' : 'Inactive')}
      </div>
      <p
        className="text-sm mt-2"
        style={{
          color: 'var(--text-2)',
          display: '-webkit-box',
          WebkitLineClamp: '2',
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
        }}
      >
        {c.description || ''}
      </p>
      <p className="text-sm mt-3 flex flex-wrap gap-4" style={{ color: 'var(--text-2)' }}>
        <span>
          <i className="fa-solid fa-dollar-sign"></i> {courseFeeLabel(c)}
        </span>
        <span>
          <i className="fa-solid fa-calendar"></i> {c.defaultScheduleType || ''}
        </span>
        <span>
          <i className="fa-solid fa-file-check"></i> {c.hasExams ? 'Exams' : 'No exams'}
        </span>
        {c.branchName ? (
          <span>
            <i className="fa-solid fa-building"></i> {titleCase(c.branchName)}
          </span>
        ) : (
          ''
        )}
      </p>
      {(c.modules || []).length ? (
        <ol className="text-sm mt-3" style={{ color: 'var(--text-2)', listStyle: 'none', padding: '0' }}>
          {c.modules.map((m) => (
            <li
              className="flex justify-between gap-2"
              style={{ padding: '4px 0', borderTop: '1px solid #f1f5f9' }}
            >
              <span>
                {num(m.sequenceOrder)}. {m.name}
              </span>
              {m.examRequired ? badge('Exam', 'info') : ''}
            </li>
          ))}
        </ol>
      ) : (
        ''
      )}
      <div className="flex items-center gap-2 mt-4" style={{ marginTop: 'auto', paddingTop: '16px' }}>
        <span className="text-sm" style={{ color: 'var(--text-2)' }}>
          {plural(num(c.totalEnrollments), 'student')}
        </span>
        <span style={{ flex: '1' }}></span>
        {rowActions(
          isManager()
            ? [
                {
                  label: 'Edit',
                  icon: 'fa-pen',
                  onClick: () => {
                    openCourseForm(c.id)
                  },
                },
                {
                  label: 'Delete course',
                  icon: 'fa-trash',
                  danger: true,
                  onClick: () => {
                    deleteCourse(c.id)
                  },
                },
              ]
            : [],
          {
            disabled: {
              view: 'No course view page',
              edit: 'Edit — Manager only',
              delete: 'Delete — Manager only',
            },
          },
        )}
      </div>
    </section>
  )
  return (
    <>
      <div className="toolbar">
        {searchBox(
          ui.courseSearch,
          (event) => {
            ui.courseSearch = event.currentTarget.value
            renderCurrentViewKeepFocus(event.currentTarget)
          },
          'Search courses…',
        )}
        <span className="text-sm" style={{ color: 'var(--text-2)' }}>
          {plural(state.courses.length, 'course')} in{' '}
          {plural(state.categories.length, 'category', 'categories')}
        </span>
        <span className="spacer"></span>
        {isManager()
          ? btn(
              'Add category',
              () => {
                openCategoryForm()
              },
              'secondary',
              'fa-layer-group',
            )
          : ''}
        {isManager()
          ? primaryBtn(
              'Add course',
              () => {
                openCourseForm()
              },
              'fa-plus',
            )
          : ''}
      </div>
      {state.categories.map((cat) => {
        const inCat = courses.filter((c) => c.categoryId === cat.id || c.categoryName === cat.name)
        if (term && !inCat.length) return ''
        return (
          <section style={{ marginBottom: '24px' }}>
            <div className="flex flex-wrap items-center gap-3" style={{ marginBottom: '12px' }}>
              <h2 className="font-semibold" style={{ fontSize: '16px', lineHeight: '24px' }}>
                {titleCase(cat.name)}
              </h2>
              <span className="text-xs mono" style={{ color: 'var(--text-3)' }}>
                {cat.code}
              </span>
              <span className="text-sm" style={{ color: 'var(--text-2)' }}>
                {cat.defaultDays || ''}
                {cat.hasExams ? ' · Exams' : ' · No exams'}
              </span>
              <span style={{ flex: '1' }}></span>
              {rowActions(
                isManager()
                  ? [
                      {
                        label: 'Edit category',
                        icon: 'fa-pen',
                        onClick: () => {
                          openCategoryForm(cat.id)
                        },
                      },
                      {
                        label: 'Delete category',
                        icon: 'fa-trash',
                        danger: true,
                        onClick: () => {
                          deleteCategory(cat.id)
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
            {inCat.length ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {inCat.map(courseCard)}
              </div>
            ) : (
              <p className="text-sm" style={{ color: 'var(--text-2)' }}>
                No courses in this category yet.
              </p>
            )}
          </section>
        )
      })}
      {courses.length
        ? ''
        : emptyState(
            'fa-book-open',
            'No courses found',
            'Add a course or clear the search.',
            isManager() ? (
              <div className="mt-4">
                {primaryBtn(
                  'Add course',
                  () => {
                    openCourseForm()
                  },
                  'fa-plus',
                )}
              </div>
            ) : (
              ''
            ),
          )}
    </>
  )
}

function openCategoryForm(categoryId: number | null = null) {
  const cat = categoryId ? state.categories.find((c) => c.id === categoryId) : null
  openModal(
    modalShell(
      cat ? 'Edit Category' : 'Add Category',
      <form
        noValidate
        onSubmit={(event) =>
          submitForm(event, async (fd) => {
            const body = {
              name: fd.get('name').trim(),
              code: fd.get('code').trim(),
              defaultDays: fd.get('defaultDays').trim(),
              hasExams: fd.get('hasExams') === 'true',
              description: fd.get('description').trim(),
            }
            if (cat) await apiJson(`/api/courses/categories/${cat.id}`, 'PUT', body)
            else await apiJson('/api/courses/categories', 'POST', body)
            closeModal()
            showToast('Category saved.', 'success')
            await reload(['categories', 'courses'])
            renderCurrentView()
          })
        }
        id="category-form"
        className="fk-form-grid"
      >
        {field(
          'Name *',
          textInput('name', cat?.name || '', {
            required: true,
            maxLength: 100,
            placeholder: 'Category name',
          }),
        )}
        {field(
          'Code *',
          textInput('code', cat?.code || '', { required: true, maxLength: 30, placeholder: 'Category code' }),
        )}
        {field(
          'Default days',
          textInput('defaultDays', cat?.defaultDays || 'Saturday to Wednesday', { maxLength: 100 }),
        )}
        {field(
          'Exams',
          switchInput('hasExams', cat?.hasExams ?? true, {
            label: 'Has exams',
            description: 'Courses in this category have exams',
          }),
        )}
        <div className="fk-span-2">
          {field('Description', textareaInput('description', cat?.description || '', { maxLength: 500 }))}
        </div>
        {formButtons(cat ? 'Save Changes' : 'Add Category')}
      </form>,
    ),
  )
}
async function deleteCategory(categoryId) {
  if (!(await confirmAction('Delete Category', 'Delete this category? It must have no courses.', 'Delete')))
    return
  try {
    await apiJson(`/api/courses/categories/${categoryId}`, 'DELETE')
    showToast('Category deleted.', 'success')
    await reload(['categories', 'courses'])
    renderCurrentView()
  } catch (err) {
    showToast(err.message, 'error')
  }
}

function refreshCourseCategory(form) {
  if (!form) return
  const category = state.categories.find(
    (cat) => cat.id === num(form.querySelector('[name="categoryId"]')?.value),
  )
  const wrap = form.querySelector('[data-exams-switch]')
  if (!wrap) return
  const button = wrap.querySelector('.fk-switch')
  const hidden = wrap.querySelector('input[type="hidden"]')
  const reason = wrap.querySelector('.fk-switch-reason')
  const noExams = !!category && category.hasExams === false
  button.disabled = noExams
  if (noExams) {
    hidden.value = 'false'
    button.setAttribute('aria-checked', 'false')
    reason.textContent = `The ${category.name} category has no exams, so exams are off for this course.`
    reason.style.display = ''
  } else {
    reason.textContent = ''
    reason.style.display = 'none'
  }
}
function openCourseForm(courseId: number | null = null) {
  const c = courseId ? state.courses.find((x) => x.id === courseId) : null
  openModal(
    modalShell(
      c ? 'Edit Course' : 'Add Course',
      <form
        noValidate
        onSubmit={(event) =>
          submitForm(event, async (fd) => {
            const body = {
              name: fd.get('name').trim(),
              code: fd.get('code').trim(),
              categoryId: num(fd.get('categoryId')),
              durationMonths: num(fd.get('durationMonths')),
              defaultFee: num(fd.get('defaultFee')),
              defaultScheduleType: fd.get('defaultScheduleType'),
              hasExams: fd.get('hasExams') === 'true',
              certificateRequired: fd.get('certificateRequired') === 'true',
              isActive: fd.get('isActive') === 'true',
              description: fd.get('description').trim(),
              branchId: fd.get('branchId') ? num(fd.get('branchId')) : null,
            }
            if (c) await apiJson(`/api/courses/${c.id}`, 'PUT', body)
            else await apiJson('/api/courses', 'POST', body)
            closeModal()
            showToast('Course saved.', 'success')
            await reload(['courses', 'categories'])
            renderCurrentView()
          })
        }
        id="course-form"
        className="fk-form-grid"
      >
        {field(
          'Course name *',
          textInput('name', c?.name || '', { required: true, maxLength: 120, placeholder: 'Course name' }),
        )}
        {field('Code', textInput('code', c?.code || '', { maxLength: 30 }), 'Auto-generated if blank')}
        {field(
          'Category *',
          comboInput(
            'categoryId',
            state.categories.map((cat) => ({ value: cat.id, label: cat.name, sub: cat.code || '' })),
            c?.categoryId || '',
            {
              placeholder: 'Select category',
              required: true,
              onChange: (event) => {
                refreshCourseCategory(event.currentTarget.form)
              },
            },
          ),
        )}
        {field(
          'Duration *',
          numberInput(
            'durationMonths',
            c?.durationMonths ?? 2,
            { required: true, min: '1', max: '60', step: '1' },
            { suffix: 'months', stepper: true },
          ),
        )}
        {field(
          'First stage fee *',
          numberInput(
            'defaultFee',
            c?.defaultFee ?? 15,
            { required: true, min: '0', step: '0.01' },
            { prefix: '$' },
          ),
        )}
        <div className="fk-span-2">
          {field(
            'Schedule type',
            optionTiles(
              'defaultScheduleType',
              [
                { value: 'Normal', label: 'Normal', description: 'Sat–Wed', icon: 'fa-calendar-days' },
                { value: 'Weekend', label: 'Weekend', description: 'Thu–Fri', icon: 'fa-calendar-week' },
                { value: 'Both', label: 'Both', description: 'Normal and weekend days', icon: 'fa-calendar' },
              ],
              c?.defaultScheduleType || 'Normal',
              {},
              { ariaLabel: 'Schedule type' },
            ),
          )}
        </div>
        <div data-exams-switch>
          {field(
            'Exams',
            switchInput('hasExams', c?.hasExams ?? true, {
              label: 'Has exams',
              description: 'Students sit exams for this course',
            }),
          )}
        </div>
        {field(
          'Certificate',
          switchInput('certificateRequired', c?.certificateRequired ?? true, {
            label: 'Certificate required',
            description: 'A certificate is issued on completion',
          }),
        )}
        {field(
          'Status',
          switchInput('isActive', c?.isActive ?? true, {
            label: 'Active',
            description: 'Course is open for enrollment',
          }),
        )}
        {field('Branch', selectInput('branchId', branchOptions('Shared / all branches'), c?.branchId ?? ''))}
        <div className="fk-span-2">
          {field('Description', textareaInput('description', c?.description || '', { maxLength: 2000 }))}
        </div>
        {formButtons(c ? 'Save Changes' : 'Add Course')}
      </form>,
    ),
    'lg',
  )
  refreshCourseCategory(document.getElementById('course-form'))
  captureModal()
}
async function deleteCourse(courseId) {
  if (
    !(await confirmAction(
      'Delete Course',
      'Delete this course and its modules? This only works if it has no enrollments, sections, exams or certificates. Otherwise set it Inactive.',
      'Delete',
    ))
  )
    return
  try {
    await apiJson(`/api/courses/${courseId}`, 'DELETE')
    showToast('Course deleted.', 'success')
    await reload(['courses', 'categories'])
    renderCurrentView()
  } catch (err) {
    showToast(err.message, 'error')
  }
}
