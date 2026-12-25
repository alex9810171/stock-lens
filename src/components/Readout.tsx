export interface ReadoutItem {
  /** 日期等一看就懂的項目可以省略 */
  label?: string
  value: string
  /** 圖上對應線條的顏色 */
  color?: string
}

/** 圖表上方的數值列，跟著游標更新 */
export function Readout({ items }: { items: ReadoutItem[] }) {
  return (
    <dl className="readout">
      {items.map(({ label, value, color }, index) => (
        <div key={index}>
          {label && (
            <dt>
              {color && <span className="swatch" style={{ background: color }} />}
              {label}
            </dt>
          )}
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
