import type { ReactNode } from 'react'

interface Props {
  headings: ReactNode[]
  /** 每列的第一格是該列的標題，例如日期 */
  rows: { key: string; cells: ReactNode[]; className?: string }[]
  /** 不限制高度，跟著頁面一起捲動。寬度不夠時仍然可以左右捲動 */
  flow?: boolean
}

/** 填滿視窗剩下的高度，內容較多時在表格內捲動 */
export function DataTable({ headings, rows, flow }: Props) {
  return (
    // 可捲動的區域要能用鍵盤聚焦，才能用方向鍵捲動
    <div className={flow ? 'table-flow' : 'table-scroll'} tabIndex={0}>
      <table>
        <thead>
          <tr>
            {headings.map((heading, index) => (
              <th key={index} scope="col">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, className, cells: [title, ...values] }) => (
            <tr key={key} className={className}>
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
