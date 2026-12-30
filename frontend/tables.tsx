import { Children, Fragment, isValidElement, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { plural } from './format'

type Options = { serverPaged?: boolean; className?: string; colWidths?: number[] }
type Props = Options & { headers: string[]; rows: ReactNode }
const pageSize = 25

function text(node: ReactNode): string {
  if (isValidElement<{ children: ReactNode }>(node)) return text(node.props.children)
  if (Array.isArray(node)) return node.map(text).join(' ')
  return String(node ?? '')
}
function flatten(node: ReactNode): ReactNode[] {
  return Children.toArray(node).flatMap((child) =>
    isValidElement<{ children: ReactNode }>(child) && child.type === Fragment
      ? flatten(child.props.children)
      : [child],
  )
}

function DataTable({ headers, rows, serverPaged, className = '', colWidths }: Props) {
  const body = useRef<HTMLTableSectionElement>(null)
  const [page, setPage] = useState(0)
  const [sort, setSort] = useState({ index: -1, direction: 1 })
  const records = flatten(rows).map((row, id) => ({ row, id }))
  if (sort.index >= 0) {
    const cells = records.map(({ row }) =>
      isValidElement<{ children: ReactNode }>(row)
        ? text(flatten(row.props.children)[sort.index]).trim()
        : '',
    )
    records.sort((a, b) => {
      const x = cells[a.id],
        y = cells[b.id]
      const numeric = /^[-+$\d,.% ]+$/
      const compare =
        numeric.test(x) && numeric.test(y)
          ? Number(x.replace(/[$,%]/g, '')) - Number(y.replace(/[$,%]/g, ''))
          : x.localeCompare(y, undefined, { numeric: true })
      return compare * sort.direction
    })
  }
  const visible = serverPaged ? records : records.slice(page * pageSize, (page + 1) * pageSize)
  useLayoutEffect(() => {
    for (const row of body.current.rows) {
      let primary = true
      for (const cell of row.cells) {
        const label = headers[cell.cellIndex] || ''
        cell.dataset.label = label
        if (!label && cell.querySelector('input[type=checkbox]')) cell.classList.add('cell-check')
        else if (!label || label === 'Actions') cell.classList.add('cell-action')
        else if (primary) {
          cell.classList.add('cell-primary')
          primary = false
        }
        cell.classList.toggle(
          'cell-empty',
          !cell.textContent.trim() && !cell.querySelector('button,input,select,a,.badge'),
        )
      }
    }
  })
  return (
    <div className="ds-table-wrap">
      <div className="ds-table-scroll">
        <table className={'ds-table ' + className}>
          {colWidths && (
            <colgroup>
              {colWidths.map((w, i) => (
                <col key={i} style={{ width: w + '%' }} />
              ))}
            </colgroup>
          )}
          <thead>
            <tr>
              {headers.map((label, i) => (
                <th
                  scope="col"
                  key={i}
                  aria-sort={sort.index !== i ? undefined : sort.direction === 1 ? 'ascending' : 'descending'}
                >
                  {serverPaged || !label || label === 'Actions' ? (
                    label
                  ) : (
                    <button
                      type="button"
                      title={'Sort by ' + label}
                      onClick={() => {
                        setPage(0)
                        setSort({ index: i, direction: sort.index === i ? -sort.direction : 1 })
                      }}
                    >
                      {label} {sort.index === i ? (sort.direction === 1 ? '↑' : '↓') : ''}
                    </button>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody ref={body}>
            {visible.map(({ row, id }) => (
              <Fragment key={id}>{row}</Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {!serverPaged && records.length > 0 && (
        <div className="ds-pagination flex items-center justify-between gap-3 px-4 py-2 text-sm">
          <span>{plural(records.length, 'row')}</span>
          {records.length > pageSize && (
            <span className="flex gap-2">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={!page}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={(page + 1) * pageSize >= records.length}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </span>
          )}
        </div>
      )}
    </div>
  )
}
export function tableWrap(headers: string[], rows: ReactNode, options: Options = {}) {
  return <DataTable {...options} headers={headers} rows={rows} />
}
