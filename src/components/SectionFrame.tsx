import { useState, type ReactNode } from 'react'
import { Icon } from './Icon.tsx'

interface Props {
  label: string
  /** 左上角的標題或按鈕 */
  lead: ReactNode
  /** 右上角的其他按鈕，看圖表時才顯示 */
  tools?: ReactNode
  chart: ReactNode
  /** 切換到表格時才產生內容，移動圖表的游標時不必重算 */
  table: () => ReactNode
  note: ReactNode
}

/** 中間視窗的共同外框，用按鈕切換圖表和表格，避免上下捲動 */
export function SectionFrame({ label, lead, tools, chart, table, note }: Props) {
  const [isTable, setIsTable] = useState(false)
  return (
    <section className="window" aria-label={label}>
      <div className="window-head">
        <div className="lead">{lead}</div>
        <div className="tools">
          {!isTable && tools}
          <button
            type="button"
            className="button icon-button"
            aria-label={isTable ? '改看圖表' : '改看表格'}
            title={isTable ? '改看圖表' : '改看表格'}
            onClick={() => setIsTable(!isTable)}
          >
            <Icon name={isTable ? 'overview' : 'table'} />
          </button>
        </div>
      </div>
      {isTable ? table() : chart}
      <p className="muted note">{note}</p>
    </section>
  )
}
