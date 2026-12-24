interface StatItem {
  label: string
  value: string
  tone?: 'up' | 'down' | 'flat'
}

/** 重點數字，標題在上、數值在下 */
export function Stats({ items }: { items: StatItem[] }) {
  return (
    <dl className="stats">
      {items.map(({ label, value, tone }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd className={tone}>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
