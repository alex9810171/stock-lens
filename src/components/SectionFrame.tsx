import { useState, type ReactNode } from 'react'
import { ChoiceButtons } from './ChoiceButtons.tsx'

interface Props {
  label: string
  /** 左上角的標題或按鈕 */
  lead: ReactNode
  /** 右上角的其他按鈕，看圖表時才顯示 */
  tools?: ReactNode
  chart: ReactNode
  table: ReactNode
  note: ReactNode
}

const MODES = [
  { value: 'chart', label: '圖表' },
  { value: 'table', label: '表格' },
]

/** 中間視窗的共同外框，用按鈕切換圖表和表格，避免上下捲動 */
export function SectionFrame({ label, lead, tools, chart, table, note }: Props) {
  const [mode, setMode] = useState('chart')
  return (
    <section className="window" aria-label={label}>
      <div className="window-head">
        <div className="lead">{lead}</div>
        <div className="tools">
          {mode === 'chart' && tools}
          <ChoiceButtons label="顯示方式" options={MODES} value={mode} onChange={setMode} />
        </div>
      </div>
      {mode === 'chart' ? chart : table}
      <p className="muted note">{note}</p>
    </section>
  )
}
