import { Filters } from './filters'
import { ui, state, reload } from './store'
import {
  parseCourseComponentFilter,
  matchesCourseComponentFilter,
  courseComponentFilterOptions,
  batchComboOptions,
  monthFilterOptions,
  courseComponentFilterLabel,
  enrollmentComboOptions,
} from './options'
import { api, formatFeeMonth, missingChips, isManager, apiJson } from './session'
import { currentView, renderCurrentView, setIntakeScope } from './navigation'
import {
  num,
  money,
  badge,
  statusBadge,
  emptyState,
  todayInput,
  skeletonRows,
  PAYMENT_METHODS,
  plural,
  fmtDate,
  errorState,
  titleCase,
  fmtDateTime,
} from './format'
import { mount } from './runtime'
import { tableWrap } from './tables'
import { stageInfo } from './fees'
import { rowActions, primaryBtn, searchBox, filterControl, filterChips, btn } from './actions'
import { comboInput } from './combobox'
import { switchInput, field, numberInput, paymentMethodTiles, textareaInput } from './fields'
import { onPaymentSearch, refreshPayments, serverPager, goPaymentPage } from './pagination'
import { dateInput } from './dates'
import { openModal, modalShell, closeModal } from './dialogs'
import { formButtons, submitForm, reasonPrompt } from './forms'
import { showToast } from './notifications'
export {
  closeReceiptModal,
  renderPayments,
  loadMonthlyLedgers,
  openPaymentForm,
  showReceiptModal,
  printReceipt,
}

let monthlySeq = 0
async function loadMonthlyLedgers() {
  const seq = ++monthlySeq
  const params = new URLSearchParams()
  if (ui.monthlySearch) params.set('search', ui.monthlySearch)
  const monthlyFilter = parseCourseComponentFilter(ui.monthlyCourse)
  if (monthlyFilter.courseId) params.set('courseId', String(monthlyFilter.courseId))
  if (monthlyFilter.moduleId) params.set('moduleId', String(monthlyFilter.moduleId))
  if (ui.monthlyIntake) params.set('intakeId', ui.monthlyIntake)
  if (ui.monthlyMonth) params.set('month', ui.monthlyMonth)
  if (ui.monthlyMissingOnly) params.set('missingOnly', 'true')
  // Cash collected in the selected fee month comes from the paged
  // payments summary (filteredCollected), not from loaded rows.
  const cashParams = new URLSearchParams()
  if (ui.monthlyMonth) cashParams.set('month', ui.monthlyMonth)
  if (monthlyFilter.courseId) cashParams.set('courseId', String(monthlyFilter.courseId))
  if (monthlyFilter.moduleId) cashParams.set('moduleId', String(monthlyFilter.moduleId))
  if (ui.monthlyIntake) cashParams.set('intakeId', ui.monthlyIntake)
  cashParams.set('page', '1')
  cashParams.set('limit', '1')
  try {
    const [data, cash] = await Promise.all([
      api('/api/payments/monthly' + (params.toString() ? '?' + params.toString() : '')),
      ui.monthlyMonth
        ? api('/api/payments?' + cashParams.toString()).catch(() => null)
        : Promise.resolve(null),
    ])
    if (seq !== monthlySeq || currentView() !== 'payments') return
    state.monthlyLedgers = Array.isArray(data) ? data : data?.ledgers || data?.items || []
    state.monthlyCashMonth = cash
      ? { month: ui.monthlyMonth, amount: num(cash.summary?.filteredCollected) }
      : null
  } catch (err) {
    if (seq !== monthlySeq || currentView() !== 'payments') return
    state.monthlyLedgers = []
    const box = document.getElementById('monthly-results')
    if (box)
      mount(
        box,
        <p className="text-sm text-rose-700 font-semibold">
          Monthly tracking could not be loaded: {err.message}
        </p>,
      )
    return
  }
  renderMonthlyResults()
}
function filteredMonthlyLedgers() {
  const term = ui.monthlySearch.toLowerCase()
  return (state.monthlyLedgers || []).filter(
    (l) =>
      (!term || [l.studentName, l.studentCode, l.studentPhone].join(' ').toLowerCase().includes(term)) &&
      matchesCourseComponentFilter(
        ui.monthlyCourse,
        l.courseId,
        l.moduleId ?? (state.enrollments || []).find((e) => num(e.id) === num(l.enrollmentId))?.moduleId,
      ) &&
      (!ui.monthlyIntake || num(l.intakeId) === num(ui.monthlyIntake)) &&
      (!ui.monthlyMissingOnly ||
        (ui.monthlyMonth
          ? (l.missingMonths || []).some((m) => String(m.month || '').slice(0, 7) === ui.monthlyMonth)
          : (l.missingMonths || []).length > 0)) &&
      (!ui.monthlyMonth ||
        (l.months || []).some((m) => String(m.month || '').startsWith(ui.monthlyMonth)) ||
        (l.missingMonths || []).some((m) => String(m.month || '').startsWith(ui.monthlyMonth))),
  )
}
function renderMonthlyResults() {
  const box = document.getElementById('monthly-results')
  if (!box) return
  const rows = filteredMonthlyLedgers()
  const monthLabel = ui.monthlyMonth ? formatFeeMonth(ui.monthlyMonth) : ''
  const monthEntry = (l) =>
    (l.months || []).find((m) => String(m.month || '').slice(0, 7) === ui.monthlyMonth)
  const summaryBox = document.getElementById('monthly-summary')
  if (summaryBox && ui.monthlyMonth) {
    const paidCount = rows.filter((l) => monthEntry(l)?.status === 'Paid').length
    const missingRows = rows.filter((l) => ['Missing', 'Partial'].includes(monthEntry(l)?.status))
    const dueMonth = missingRows.reduce((sum, l) => sum + num(monthEntry(l)?.balance), 0)
    const paidMonth = rows.reduce((sum, l) => sum + num(monthEntry(l)?.paid), 0)
    const cashMonth =
      state.monthlyCashMonth?.month === ui.monthlyMonth ? num(state.monthlyCashMonth.amount) : 0
    mount(
      summaryBox,
      [
        [`Collected in ${monthLabel}`, money(cashMonth)],
        [`Paid for ${monthLabel}`, `${paidCount} students · ${money(paidMonth)}`],
        [`Missing ${monthLabel}`, `${missingRows.length} students`],
        [`Due for ${monthLabel}`, money(dueMonth)],
      ].map(([label, value]) => (
        <span>
          <span className="block text-xs font-semibold uppercase" style={{ color: 'var(--text-3)' }}>
            {label}
          </span>
          <span className="block font-semibold" style={{ fontSize: '16px' }}>
            {value}
          </span>
        </span>
      )),
    )
  }
  mount(
    box,
    rows.length
      ? tableWrap(
          [
            'Student',
            'Course / Batch',
            'Branch',
            monthLabel || 'Month',
            'Current Stage',
            'Current Stage Due',
            'Stages Paid',
            'Paid so far',
            'Payment Status',
            'Missing Stages',
            '',
          ],
          rows.map((l) => {
            const info = stageInfo(l, l.courseId, l.totalPaid)
            const stageLabel = info?.label || l.currentStageLabel || '—'
            const stageDue = info && info.due !== null ? info.due : l.currentStageDue
            return (
              <tr className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <span className="font-bold text-slate-900">{l.studentName || '—'}</span>
                  <span className="block text-xs text-slate-400 font-mono">
                    {l.studentCode || ''}
                    {l.studentPhone ? ' · ' + l.studentPhone : ''}
                  </span>
                </td>
                <td className="px-4 py-3">
                  {l.courseName || '—'}
                  <span className="block text-xs text-slate-400">
                    {[l.moduleName, l.intakeName, l.primarySectionLabel || l.classTimeLabel]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </td>
                <td className="px-4 py-3">{l.branchName || '—'}</td>
                <td className="px-4 py-3">
                  {(() => {
                    const m = monthEntry(l)
                    if (!m) return <span style={{ color: 'var(--text-3)' }}>—</span>
                    const tone =
                      m.status === 'Paid' ? 'success' : m.status === 'Upcoming' ? 'neutral' : 'danger'
                    return (
                      <>
                        {badge(m.status, tone)}
                        {
                          <span className="block text-xs mt-1" style={{ color: 'var(--text-2)' }}>
                            {m.label || ''}
                            {num(m.paid) > 0 ? ' · paid ' + money(m.paid) : ''}
                            {num(m.balance) > 0 ? ' · due ' + money(m.balance) : ''}
                          </span>
                        }
                      </>
                    )
                  })()}
                </td>
                <td className="px-4 py-3 font-semibold">
                  {stageLabel}
                  {/certificate/i.test(stageLabel) ? <> {badge('Certificate', 'amber')}</> : ''}
                </td>
                <td
                  className={`px-4 py-3 font-semibold ${num(stageDue) > 0 ? 'text-rose-600' : 'text-emerald-700'}`}
                >
                  {money(stageDue)}
                </td>
                <td className="px-4 py-3">
                  {info?.totalStages ? `${num(info.paidStages)} / ${num(info.totalStages)}` : '—'}
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <span className="text-emerald-700 font-bold">{money(l.totalPaid)}</span>
                </td>
                <td className="px-4 py-3">{statusBadge(l.paymentStatus || '—')}</td>
                <td className="px-4 py-3">{missingChips(l.missingMonths)}</td>
                <td className="px-4 py-3 text-right">
                  {!l.allStagesPaid && l.enrollmentId
                    ? rowActions([
                        {
                          label: 'Pay',
                          icon: 'fa-dollar-sign',
                          onClick: () => {
                            openPaymentForm({ enrollmentId: num(l.enrollmentId) })
                          },
                        },
                      ])
                    : ''}
                </td>
              </tr>
            )
          }),
        )
      : emptyState('fa-wallet', 'No payment records match', 'Clear a filter or choose another month.'),
  )
}
function renderPayments() {
  if (!ui.monthlyMonth) ui.monthlyMonth = todayInput().slice(0, 7)
  // Ledger rows are the current server page, already filtered
  // server-side; summary numbers are server aggregates over all
  // branch-scoped payments (due now still from enrollments).
  const rows = state.paymentPage.data || []
  const pageSummary = state.paymentPage.summary || {}
  const collectedMonth = num(pageSummary.collectedThisMonth)
  const dueNowTotal = (state.enrollments || [])
    .filter((e) => ['Active', 'Suspended'].includes(e.status))
    .reduce((sum, e) => sum + Math.max(0, num(e.dueNowAmount)), 0)
  const voided = num(pageSummary.voidedCount)
  const summary = [
    ['Collected this month', money(collectedMonth)],
    ['Due now', money(dueNowTotal)],
    ['Payments', num(pageSummary.totalPayments)],
    ['Voided', voided],
  ]
  const tabs = (
    <div className="tabs-row">
      <span className="tabs" role="tablist" aria-label="Payments views">
        {[
          ['ledger', 'Ledger'],
          ['monthly', 'Monthly tracking'],
        ].map(([tab, label]) => (
          <button
            type="button"
            role="tab"
            aria-selected={ui.paymentTab === tab}
            className="tab"
            onClick={() => {
              ui.paymentTab = tab
              renderCurrentView()
            }}
          >
            {label}
          </button>
        ))}
      </span>
      <span style={{ flex: '1' }}></span>
      {primaryBtn(
        'Record payment',
        () => {
          openPaymentForm()
        },
        'fa-dollar-sign',
      )}
    </div>
  )
  const summaryStrip = (
    <div
      id="monthly-summary"
      className="card flex flex-wrap gap-6 summary-strip"
      style={{ marginBottom: '16px', padding: '12px 16px' }}
    >
      {summary.map(([label, value]) => (
        <span>
          <span className="block text-xs font-semibold uppercase" style={{ color: 'var(--text-3)' }}>
            {label}
          </span>
          <span className="block font-semibold" style={{ fontSize: '16px' }}>
            {value}
          </span>
        </span>
      ))}
    </div>
  )
  if (ui.paymentTab === 'monthly') {
    return (
      <>
        {tabs}
        {summaryStrip}
        {
          <>
            <div className="toolbar">
              {searchBox(
                ui.monthlySearch,
                (event) => {
                  ui.monthlySearch = event.currentTarget.value
                  loadMonthlyLedgers()
                },
                'Search ID, name or phone…',
              )}
              <Filters
                name="monthly"
                active={
                  [ui.monthlyCourse, ui.monthlyIntake, ui.monthlyMonth, ui.monthlyMissingOnly].filter(Boolean)
                    .length
                }
              >
                <div style={{ minWidth: '230px' }}>
                  {comboInput(
                    'monthlyCourse',
                    courseComponentFilterOptions('All courses & components'),
                    ui.monthlyCourse,
                    {
                      placeholder: 'Course / component',
                      forceCombo: true,
                      onChange: (event) => {
                        ui.monthlyCourse = event.currentTarget.value
                        loadMonthlyLedgers()
                      },
                    },
                  )}
                </div>
                <div style={{ minWidth: '200px' }}>
                  {comboInput(
                    'monthlyIntake',
                    [{ value: '', label: 'All batches' }, ...batchComboOptions(state.intakes)],
                    ui.monthlyIntake,
                    {
                      placeholder: 'Select batch',
                      onChange: (event) => {
                        setIntakeScope(event.currentTarget.value)
                      },
                    },
                  )}
                </div>
                <div style={{ minWidth: '170px' }}>
                  {comboInput('monthlyMonthFilter', monthFilterOptions('All months'), ui.monthlyMonth, {
                    placeholder: 'Month',
                    onChange: (event) => {
                      ui.monthlyMonth = event.currentTarget.value
                      renderCurrentView()
                    },
                  })}
                </div>
                {switchInput('monthlyMissingOnly', ui.monthlyMissingOnly, {
                  label: 'Missing only',
                  onChange: (event) => {
                    ui.monthlyMissingOnly = event.currentTarget.value === 'true'
                    loadMonthlyLedgers()
                  },
                })}
              </Filters>{' '}
            </div>
            <div id="monthly-results">{skeletonRows(4)}</div>
          </>
        }
      </>
    )
  }
  return (
    <>
      {tabs}
      {summaryStrip}
      {
        <>
          <div className="toolbar">
            {searchBox(
              ui.paymentSearch,
              (event) => {
                onPaymentSearch(event.currentTarget)
              },
              'Search receipt or student…',
            )}
            <Filters
              name="payments"
              active={
                [
                  ui.paymentCourse,
                  ui.paymentMonth,
                  ui.paymentIntake,
                  ui.paymentFrom,
                  ui.paymentTo,
                  ui.paymentMethod,
                ].filter(Boolean).length
              }
            >
              <div style={{ minWidth: '230px' }}>
                {comboInput(
                  'paymentCourse',
                  courseComponentFilterOptions('All courses & components'),
                  ui.paymentCourse,
                  {
                    placeholder: 'Course / component',
                    forceCombo: true,
                    onChange: (event) => {
                      ui.paymentCourse = event.currentTarget.value
                      refreshPayments()
                    },
                  },
                )}
              </div>
              <div style={{ minWidth: '170px' }}>
                {comboInput('paymentMonthFilter', monthFilterOptions('All months'), ui.paymentMonth, {
                  placeholder: 'Month',
                  onChange: (event) => {
                    ui.paymentMonth = event.currentTarget.value
                    refreshPayments()
                  },
                })}
              </div>
              <div style={{ minWidth: '180px' }}>
                {comboInput(
                  'paymentIntake',
                  [{ value: '', label: 'All batches' }, ...batchComboOptions(state.intakes)],
                  ui.paymentIntake,
                  {
                    placeholder: 'Select batch',
                    onChange: (event) => {
                      setIntakeScope(event.currentTarget.value)
                    },
                  },
                )}
              </div>
              <span className="fk-toolbar-control">
                {field(
                  'From',
                  dateInput(
                    'paymentFrom',
                    ui.paymentFrom,
                    {},
                    {
                      ariaLabel: 'From date',
                      onChange: (event) => {
                        ui.paymentFrom = event.currentTarget.value
                        refreshPayments()
                      },
                    },
                  ),
                )}
              </span>
              <span className="fk-toolbar-control">
                {field(
                  'To',
                  dateInput(
                    'paymentTo',
                    ui.paymentTo,
                    {},
                    {
                      ariaLabel: 'To date',
                      onChange: (event) => {
                        ui.paymentTo = event.currentTarget.value
                        refreshPayments()
                      },
                    },
                  ),
                )}
              </span>
              {filterControl(
                'paymentMethodFilter',
                'Method',
                ui.paymentMethod,
                [['', 'Method'], ...PAYMENT_METHODS.map((m) => [m, m])],
                (event) => {
                  ui.paymentMethod = event.currentTarget.value
                  refreshPayments()
                },
              )}
            </Filters>
            <span className="text-sm" style={{ color: 'var(--text-2)' }}>
              {plural(state.paymentPage.total, 'payment')}
              {state.paymentPage.loading || !state.paymentPage.loaded ? ' · Loading…' : ''}
            </span>
          </div>
          {filterChips([
            {
              label: 'Course',
              value: courseComponentFilterLabel(ui.paymentCourse),
              clear: () => {
                ui.paymentCourse = ''
                refreshPayments()
              },
            },
            {
              label: 'Month',
              value: ui.paymentMonth ? formatFeeMonth(ui.paymentMonth) : '',
              clear: () => {
                ui.paymentMonth = ''
                refreshPayments()
              },
            },
            {
              label: 'Method',
              value: ui.paymentMethod,
              clear: () => {
                ui.paymentMethod = ''
                refreshPayments()
              },
            },
            {
              label: 'From',
              value: ui.paymentFrom ? fmtDate(ui.paymentFrom) : '',
              clear: () => {
                ui.paymentFrom = ''
                refreshPayments()
              },
            },
            {
              label: 'To',
              value: ui.paymentTo ? fmtDate(ui.paymentTo) : '',
              clear: () => {
                ui.paymentTo = ''
                refreshPayments()
              },
            },
          ])}
          {!state.paymentPage.loaded && !rows.length
            ? skeletonRows(5)
            : state.paymentPage.error && !rows.length
              ? errorState(state.paymentPage.error, () => {
                  state.paymentPage.loaded = false
                  renderCurrentView()
                })
              : rows.length
                ? tableWrap(
                    [
                      'Receipt',
                      'Student',
                      'Course / Intake',
                      'Fee month',
                      'Branch',
                      'Date',
                      'Method',
                      'Amount',
                      'Actions',
                    ],
                    rows.map((p) => (
                      <tr className={p.isVoided ? 'opacity-60' : ''}>
                        <td className="mono nowrap font-semibold">
                          {p.receiptNumber}
                          {p.isVoided ? statusBadge('Voided') : ''}
                        </td>
                        <td className="nowrap">
                          <span className="font-semibold">{titleCase(p.studentName)}</span>
                          <span className="block text-xs mono" style={{ color: 'var(--text-3)' }}>
                            {p.studentCode}
                            {p.studentPhone ? ' · ' + p.studentPhone : ''}
                          </span>
                        </td>
                        <td>
                          {titleCase(p.courseName)}
                          {p.moduleName ? ` · ${p.moduleName}` : ''}
                          <span className="block text-xs" style={{ color: 'var(--text-3)' }}>
                            {titleCase(p.intakeName)}
                          </span>
                        </td>
                        <td className="nowrap">{formatFeeMonth(p.feeMonth)}</td>
                        <td className="nowrap">{titleCase(p.branchName || '—')}</td>
                        <td className="nowrap">
                          {fmtDate(p.paymentDate)}
                          <span className="block text-xs" style={{ color: 'var(--text-3)' }}>
                            by {p.recordedBy || ''}
                          </span>
                        </td>
                        <td className="nowrap">{p.paymentMethod}</td>
                        <td
                          className={`num font-semibold ${p.isVoided ? 'line-through' : ''}`}
                          {...(p.isVoided ? {} : { style: { color: 'var(--success)' } })}
                        >
                          {money(p.amount)}
                        </td>
                        <td className="num nowrap">
                          {rowActions(
                            [
                              {
                                label: 'Receipt',
                                icon: 'fa-eye',
                                onClick: () => {
                                  showReceiptModal(p.receiptNumber)
                                },
                              },
                              isManager() && !p.isVoided
                                ? {
                                    label: 'Void payment',
                                    icon: 'fa-ban',
                                    danger: true,
                                    onClick: () => {
                                      voidPayment(p.id)
                                    },
                                  }
                                : null,
                            ],
                            {
                              disabled: {
                                edit: 'Payments are not edited — void instead',
                                delete: p.isVoided ? 'Already voided' : 'Void payment — Manager only',
                              },
                            },
                          )}
                        </td>
                      </tr>
                    )),
                    {
                      serverPaged: true,
                      className: 'tbl-fixed',
                      colWidths: [8.5, 17, 14.5, 8, 8.5, 10, 8, 8, 17.5],
                    },
                  )
                : emptyState(
                    'fa-wallet',
                    'No payments found',
                    'Record a payment or clear the filters.',
                    <div className="mt-4">
                      {primaryBtn(
                        'Record payment',
                        () => {
                          openPaymentForm()
                        },
                        'fa-dollar-sign',
                      )}
                    </div>,
                  )}
          {serverPager(state.paymentPage, 'payment', goPaymentPage)}
        </>
      }
    </>
  )
}

function payableEnrollments() {
  // Anyone with an unpaid stage can pay (due now or a future stage).
  return state.enrollments.filter(
    (e) => !e.allStagesPaid && ['Active', 'Suspended', 'Completed'].includes(e.status),
  )
}
function openPaymentForm(preset: Record<string, any> = {}) {
  let options = payableEnrollments()
  if (preset.studentId) options = options.filter((e) => e.studentId === preset.studentId)
  if (preset.enrollmentId && !options.some((e) => e.id === preset.enrollmentId)) {
    const presetEnrollment = state.enrollments.find((e) => e.id === preset.enrollmentId)
    if (presetEnrollment) options = [presetEnrollment, ...options]
  }
  const selected =
    options.find((e) => e.id === preset.enrollmentId) ||
    (preset.studentId && options.length === 1 ? options[0] : null)
  if (!options.length) {
    openModal(
      modalShell(
        'Record Payment',
        <p className="text-sm text-slate-600">
          There is no student with an unpaid stage to pay. Enroll a student first, or check that every stage
          is already paid.
        </p>,
        btn('Close', () => {
          closeModal()
        }),
      ),
    )
    return
  }
  const idempotencyKey = crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()
  openModal(
    modalShell(
      'Record Payment',
      <form
        noValidate
        onSubmit={(event) =>
          submitForm(event, async (fd) => {
            const enrollment = state.enrollments.find((e) => e.id === num(fd.get('enrollmentId')))
            const amount = num(fd.get('amount'))
            // No client-side grand-total cap: the server rejects payments
            // above the unpaid stage schedule without printing that total.
            const result = await apiJson('/api/payments', 'POST', {
              studentId: enrollment.studentId,
              enrollmentId: enrollment.id,
              amount,
              paymentMethod: fd.get('paymentMethod'),
              notes: fd.get('notes').trim(),
              idempotencyKey,
            })
            closeModal()
            showToast('Payment recorded.', 'success')
            await reload(['payments', 'enrollments', 'students', 'dashboard', 'intakes'])
            renderCurrentView()
            if (result?.receipt?.receiptNumber) showReceiptModal(result.receipt.receiptNumber)
          })
        }
        id="payment-form"
        style={{ display: 'grid', rowGap: '20px' }}
      >
        {field(
          'Student *',
          comboInput('enrollmentId', enrollmentComboOptions(options), selected?.id || '', {
            placeholder: 'Select student',
            required: true,
            forceCombo: true,
            onChange: (event) => {
              refreshPaymentBalance(event.currentTarget.form)
            },
          }),
          '',
          { prefilled: !!selected },
        )}
        <div id="payment-balance" className="card" style={{ display: 'none' }}></div>
        <div>
          {field(
            'Amount *',
            numberInput('amount', '', { required: true, min: '0.01', step: '0.01' }, { prefix: '$' }),
          )}
          <div id="payment-quick-fill" style={{ marginTop: '8px' }}></div>
        </div>
        {field('Method *', paymentMethodTiles('paymentMethod', PAYMENT_METHODS, 'Cash'))}
        {field('Notes', textareaInput('notes', '', { maxLength: 2000 }))}
        {formButtons('Record Payment')}
      </form>,
    ),
  )
  const form = document.getElementById('payment-form')
  refreshPaymentBalance(form)
}
function refreshPaymentBalance(form) {
  const enrollment = state.enrollments.find(
    (e) => e.id === num(form.querySelector('[name="enrollmentId"]')?.value),
  )
  const box = document.getElementById('payment-balance')
  const quickFill = document.getElementById('payment-quick-fill')
  if (!box) return
  if (!enrollment) {
    box.style.display = 'none'
    mount(box, '')
    if (quickFill) mount(quickFill, '')
    return
  }
  box.style.display = ''
  const ledger = (state.monthlyLedgers || []).find((l) => num(l.enrollmentId) === num(enrollment.id))
  const info =
    stageInfo(ledger || enrollment, enrollment.courseId, enrollment.totalPaid) ||
    stageInfo(enrollment, enrollment.courseId, enrollment.totalPaid)
  const dueNow = num(ledger?.dueNowAmount ?? enrollment.dueNowAmount)
  const due =
    dueNow > 0 ? dueNow : info && info.due !== null ? num(info.due) : num(enrollment.currentStageDue)
  const stageLine =
    info && (info.label || info.due !== null) ? (
      <span className="block mt-2">
        Current stage <strong>{info.label || '—'}</strong> ·{' '}
        {dueNow > 0 ? (
          <>
            due now <strong style={{ color: 'var(--danger)' }}>{money(dueNow)}</strong>
          </>
        ) : (
          <strong style={{ color: 'var(--success)' }}>up to date</strong>
        )}
      </span>
    ) : (
      ''
    )
  const progress = info?.totalStages ? (
    <span className="block mt-3">
      <span className="progress block">
        <span
          style={{
            display: 'block',
            height: '100%',
            width: `${Math.min(100, Math.round((num(info.paidStages) / num(info.totalStages)) * 100))}%`,
            background: 'var(--brand)',
          }}
        ></span>
      </span>
      <span className="block text-xs mt-1" style={{ color: 'var(--text-2)' }}>
        {num(info.paidStages)} of {num(info.totalStages)} stages paid
      </span>
    </span>
  ) : (
    ''
  )
  mount(
    box,
    <>
      {
        <>
          {
            <>
              {
                <span className="block text-sm">
                  Paid so far{' '}
                  <strong style={{ color: 'var(--success)' }}>{money(enrollment.totalPaid)}</strong>
                </span>
              }
              {stageLine}
            </>
          }
          {progress}
        </>
      }
      {ledger && (ledger.missingMonths || []).length ? (
        <span className="flex flex-wrap items-center gap-2 mt-2">
          <span className="text-xs font-bold" style={{ color: 'var(--danger)' }}>
            Missing:
          </span>
          {missingChips(ledger.missingMonths)}
        </span>
      ) : (
        ''
      )}
    </>,
  )
  const amount = form.querySelector('[name="amount"]')
  amount.removeAttribute('max')
  if (quickFill) {
    mount(
      quickFill,
      due > 0 ? (
        <button
          type="button"
          className="fk-quick-chip"
          onClick={(event) => {
            fkFillAmount(event.currentTarget, due)
          }}
        >
          Pay due {money(due)}
        </button>
      ) : (
        ''
      ),
    )
  }
}
function fkFillAmount(button, amount) {
  const input = button.closest('form')?.querySelector('[name="amount"]')
  if (!input) return
  input.value = amount
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.focus()
}
async function voidPayment(paymentId) {
  const reason = await reasonPrompt('Void Payment', 'Reason for voiding this payment *')
  if (!reason) return
  try {
    await apiJson(`/api/payments/${paymentId}/void`, 'POST', { reason })
    showToast('Payment voided. Due stages updated.', 'success')
    await reload(['payments', 'enrollments', 'students', 'dashboard', 'intakes'])
    renderCurrentView()
  } catch (err) {
    showToast(err.message, 'error')
  }
}

let currentReceipt = null
async function showReceiptModal(receiptNumber) {
  try {
    currentReceipt = await api(`/api/payments/receipt/${encodeURIComponent(receiptNumber)}`)
  } catch (err) {
    showToast(err.message, 'error')
    return
  }
  const r = currentReceipt
  const set = (id, value) => {
    document.getElementById(id).textContent = value ?? '—'
  }
  set('rcpt-num', r.receiptNumber)
  set('rcpt-date', fmtDateTime(r.paymentDate))
  set('rcpt-student-id', r.studentCode || r.studentId)
  set('rcpt-student-name', r.studentName)
  set('rcpt-course', r.courseName)
  set('rcpt-intake', r.intakeName)
  set('rcpt-method', r.paymentMethod + (r.isVoided ? ' (VOIDED)' : ''))
  set('rcpt-paid-so-far', money(r.paidSoFar ?? r.totalPaid))
  set('rcpt-amount', money(r.amount ?? r.amountPaid))
  set(
    'rcpt-due-now',
    r.dueNowAmount === null || r.dueNowAmount === undefined
      ? '—'
      : num(r.dueNowAmount) > 0
        ? money(r.dueNowAmount)
        : 'Up to date',
  )
  set('rcpt-recorded-by', r.recordedBy)
  const modal = document.getElementById('receipt-modal')
  modal.classList.remove('hidden')
  modal.classList.add('flex')
  modal.querySelector('button')?.focus()
}
function closeReceiptModal() {
  const modal = document.getElementById('receipt-modal')
  modal.classList.add('hidden')
  modal.classList.remove('flex')
}
function printReceipt() {
  if (!currentReceipt) return
  const r = currentReceipt
  mount(
    document.getElementById('print-area'),
    <div style={{ maxWidth: '420px', margin: '0 auto', textAlign: 'center' }}>
      <h1 style={{ fontSize: '22px', margin: '0' }}>TANAAD COLLEGE</h1>
      <p style={{ margin: '4px 0' }}>Center of Leading IT &amp; Technology</p>
      <p>
        <strong>Official Payment Receipt{r.isVoided ? ' — VOIDED' : ''}</strong>
      </p>
      <table style={{ width: '100%', textAlign: 'left', fontSize: '14px', borderCollapse: 'collapse' }}>
        {[
          ['Receipt Number', r.receiptNumber],
          ['Payment Date', fmtDateTime(r.paymentDate)],
          ['Student ID', r.studentCode || r.studentId],
          ['Student Name', r.studentName],
          ['Program / Course', r.courseName],
          ['Intake Cohort', r.intakeName],
          ['Payment Method', r.paymentMethod],
          ['Paid So Far', money(r.paidSoFar ?? r.totalPaid)],
          ['AMOUNT PAID', money(r.amount ?? r.amountPaid)],
          [
            'Due Now',
            r.dueNowAmount === null || r.dueNowAmount === undefined
              ? '—'
              : num(r.dueNowAmount) > 0
                ? money(r.dueNowAmount)
                : 'Up to date',
          ],
          ['Recorded By', r.recordedBy],
        ].map(([label, value]) => (
          <tr>
            <td style={{ padding: '6px 0', borderBottom: '1px dashed #ccc' }}>{label}</td>
            <td style={{ padding: '6px 0', borderBottom: '1px dashed #ccc', textAlign: 'right' }}>
              <strong>{value ?? '—'}</strong>
            </td>
          </tr>
        ))}
      </table>
      <p style={{ fontSize: '12px', color: '#666' }}>
        Thank you for studying at Tanaad College. This receipt is computer generated and valid without stamp.
      </p>
    </div>,
  )
  window.print()
}
