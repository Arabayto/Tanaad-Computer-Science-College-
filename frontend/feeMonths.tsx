import { money, num } from './format'
import { formatFeeMonth } from './session'
import { tableWrap } from './tables'

export interface FeeMonth {
  month: string
  label?: string
  monthLabel?: string
  expected: number
  paid: number
  balance: number
  status: 'Paid' | 'Partial' | 'Missing' | 'Upcoming'
}

export function collegeFeeMonth() {
  return new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 7)
}

export function feeMonthTotals(months: FeeMonth[]) {
  const sum = (field: 'expected' | 'paid' | 'balance') =>
    months.reduce((cents, month) => cents + Math.round(num(month[field]) * 100), 0) / 100
  return { billed: sum('expected'), applied: sum('paid'), balance: sum('balance') }
}

export function FeeMonthStatus({ status }: { status: FeeMonth['status'] }) {
  const labels = { Paid: 'Paid', Partial: 'Part paid', Missing: 'Unpaid', Upcoming: 'Upcoming' }
  const tones = { Paid: 'success', Partial: 'warning', Missing: 'danger', Upcoming: 'neutral' }
  return <span className={`badge badge-${tones[status] || 'neutral'}`}>{labels[status] || '—'}</span>
}

export function EnrollmentFeeMonths({ months }: { months: FeeMonth[] }) {
  if (!months.length) return <p className="record-detail">No fee schedule available.</p>
  const currentMonth = collegeFeeMonth()
  const dueMonths = months.filter((month) => month.month && month.month <= currentMonth)
  const { billed, applied, balance } = feeMonthTotals(dueMonths)
  return (
    <>
      <div className="fee-calculation" aria-label="Balance calculation">
        <div>
          <small>Fees through {formatFeeMonth(currentMonth)}</small>
          <strong>{money(billed)}</strong>
        </div>
        <span aria-hidden="true">−</span>
        <div>
          <small>Applied to those fees</small>
          <strong>{money(applied)}</strong>
        </div>
        <span aria-hidden="true">=</span>
        <div className={balance > 0 ? 'fee-calculation-due' : ''}>
          <small>Due now</small>
          <strong>{money(balance)}</strong>
        </div>
      </div>
      {tableWrap(
        ['Fee month', 'Fee', 'Applied', 'Balance', 'Status'],
        months.map((month) => (
          <tr key={month.month}>
            <td>
              <strong>{formatFeeMonth(month.month)}</strong>
              {month.label &&
                month.label !== formatFeeMonth(month.month) &&
                month.label !== month.monthLabel && <small className="record-detail">{month.label}</small>}
            </td>
            <td>{money(month.expected)}</td>
            <td>{money(month.paid)}</td>
            <td className="font-semibold">{money(month.balance)}</td>
            <td>
              <FeeMonthStatus status={month.status} />
            </td>
          </tr>
        )),
        { className: 'financial-table' },
      )}
    </>
  )
}
