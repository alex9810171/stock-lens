import type { ReactNode } from 'react'

interface Props {
  summary: string
  headings: string[]
  /** 每列的第一格是該列的標題，例如日期 */
  rows: { key: string; cells: ReactNode[] }[]
}

/** 點開才顯示的數值表，讓圖表的數值不必靠游標也能讀到 */
export function DataTable({ summary, headings, rows }: Props) {
  return (
    <details>
      <summary>{summary}</summary>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {headings.map((heading) => (
                <th key={heading} scope="col">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, cells: [title, ...values] }) => (
              <tr key={key}>
                <th scope="row">{title}</th>
                {values.map((value, index) => (
                  <td key={index}>{value}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}
