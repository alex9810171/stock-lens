import type { ReactNode } from 'react'

interface Props {
  headings: string[]
  /** 每列的第一格是該列的標題，例如日期 */
  rows: { key: string; cells: ReactNode[] }[]
}

/** 填滿視窗剩下的高度，內容較多時在表格內捲動 */
export function DataTable({ headings, rows }: Props) {
  return (
    // 可捲動的區域要能用鍵盤聚焦，才能用方向鍵捲動
    <div className="table-scroll" tabIndex={0}>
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
  )
}
