import { useEffect, useRef } from 'react'

interface Props {
  label: string
  items: { key: string; label: string; href: string; current: boolean }[]
}

/** 內容上方的分頁。每個分頁都是連結，可以用上一頁返回，也能在新分頁開啟 */
export function Tabs({ label, items }: Props) {
  const current = useRef<HTMLAnchorElement>(null)
  const key = items.find((item) => item.current)?.key

  useEffect(() => {
    // 手機放不下全部分頁時，把目前的分頁捲進畫面
    current.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [key])

  return (
    <nav className="tabs" aria-label={label}>
      {items.map((item) => (
        <a
          key={item.key}
          href={item.href}
          ref={item.current ? current : undefined}
          aria-current={item.current ? 'page' : undefined}
        >
          {item.label}
        </a>
      ))}
    </nav>
  )
}
