import { useId, useRef, useState } from 'react'
import { ChartNoAxesColumn } from 'lucide-react'
import { money } from './format'

export type DailyCollection = { date: string; amount: number }
const dayLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const axisMoney = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
})

export function CollectionsChart({ history }: { history: DailyCollection[] }) {
  const [days, setDays] = useState(30)
  const [selectedDate, setSelectedDate] = useState<string>()
  const [hoveredDate, setHoveredDate] = useState<string>()
  const buttons = useRef<HTMLButtonElement[]>([])
  const title = useId()
  const visible = history.slice(-days)
  const total = visible.reduce((sum, day) => sum + day.amount, 0)
  const maxValue = Math.max(0, ...visible.map((day) => day.amount))
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(maxValue, 1)))
  const interval = Math.ceil(maxValue / magnitude / 4) * magnitude
  const ceiling = interval * 4
  const selected = visible.find((day) => day.date === selectedDate) ?? visible.at(-1)
  const highlighted = visible.find((day) => day.date === hoveredDate) ?? selected
  const formatDay = (date: string) => dayLabel.format(new Date(date))

  return (
    <section className="card collections-card" aria-labelledby={title}>
      <div className="dashboard-panel-heading">
        <div>
          <h2 id={title}>Collections over time</h2>
          <p>Daily payments · Somalia time</p>
        </div>
        <div className="collections-range" role="group" aria-label="Collections period">
          {[7, 30].map((range) => (
            <button
              type="button"
              key={range}
              aria-pressed={days === range}
              onClick={() => {
                setDays(range)
                setHoveredDate(undefined)
              }}
            >
              {range} days
            </button>
          ))}
        </div>
      </div>
      {visible.length > 0 && (
        <div className="collections-summary">
          <div>
            <span>Total collected</span>
            <strong>{money(total)}</strong>
          </div>
          {ceiling > 0 && highlighted && (
            <div className="collections-day-value">
              <span>{formatDay(highlighted.date)}</span>
              <strong>{money(highlighted.amount)}</strong>
            </div>
          )}
        </div>
      )}
      {ceiling > 0 ? (
        <div className="collections-chart" aria-label="Daily collections chart">
          <div className="collections-axis" aria-hidden="true">
            {[4, 3, 2, 1, 0].map((step) => (
              <span key={step}>{axisMoney.format(interval * step)}</span>
            ))}
          </div>
          <div className="collections-plot" onMouseLeave={() => setHoveredDate(undefined)}>
            <div className="collections-grid" aria-hidden="true">
              {[4, 3, 2, 1, 0].map((step) => (
                <span key={step} />
              ))}
            </div>
            <div className="collections-bars">
              {visible.map((day, index) => (
                <button
                  key={day.date}
                  type="button"
                  ref={(element) => {
                    buttons.current[index] = element
                  }}
                  tabIndex={selected?.date === day.date ? 0 : -1}
                  aria-label={`${formatDay(day.date)} · ${money(day.amount)}`}
                  data-highlighted={highlighted?.date === day.date}
                  onMouseEnter={() => setHoveredDate(day.date)}
                  onClick={() => setSelectedDate(day.date)}
                  onFocus={() => setSelectedDate(day.date)}
                  onKeyDown={(event) => {
                    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
                    event.preventDefault()
                    setHoveredDate(undefined)
                    buttons.current[index + (event.key === 'ArrowLeft' ? -1 : 1)]?.focus()
                  }}
                >
                  <span style={{ height: `${(day.amount / ceiling) * 100}%` }} />
                </button>
              ))}
            </div>
          </div>
          <div className="collections-dates" aria-hidden="true">
            {[visible[0], visible[Math.floor(visible.length / 2)], visible.at(-1)].map((day) => (
              <span key={day.date}>{formatDay(day.date)}</span>
            ))}
          </div>
        </div>
      ) : (
        <div className="collections-empty">
          <ChartNoAxesColumn size={26} aria-hidden="true" />
          <p>{visible.length ? 'No payments in this period.' : 'Collections history is unavailable.'}</p>
        </div>
      )}
    </section>
  )
}
