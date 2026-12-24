import { useId, useState, type KeyboardEvent } from 'react'
import { searchStocks, type Stock } from '../lib/stocks.ts'
import { Icon } from './Icon.tsx'

interface Props {
  stocks: Stock[]
  onSelect: (code: string) => void
}

export function StockSearch({ stocks, onSelect }: Props) {
  const id = useId()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  const results = searchStocks(stocks, query)
  const showList = open && query.trim() !== ''

  function select(stock: Stock) {
    onSelect(stock.code)
    setQuery('')
    setOpen(false)
  }

  function handleKeyDown(event: KeyboardEvent) {
    // 注音等輸入法選字時的 Enter 和方向鍵，不是在操作清單
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') setOpen(false)
    if (!showList || results.length === 0) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive((active + step + results.length) % results.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      select(results[active]!)
    }
  }

  return (
    <div className="search">
      <label htmlFor={`${id}-input`}>搜尋上市股票</label>
      <Icon name="search" />
      <input
        id={`${id}-input`}
        type="text"
        role="combobox"
        autoComplete="off"
        spellCheck={false}
        placeholder="搜尋股票代號或名稱，例如 2330"
        aria-expanded={showList}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={showList && results[active] ? `${id}-${active}` : undefined}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setActive(0)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={handleKeyDown}
      />
      {showList && results.length > 0 && (
        <ul id={`${id}-list`} role="listbox" aria-label="搜尋結果">
          {results.map((stock, index) => (
            <li
              key={stock.code}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === active}
              onMouseEnter={() => setActive(index)}
              // 先擋下 mousedown，否則輸入框失焦會讓清單在點擊前消失
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => select(stock)}
            >
              <span className="code">{stock.code}</span>
              <span>{stock.name}</span>
            </li>
          ))}
        </ul>
      )}
      {showList && results.length === 0 && (
        <p className="no-result" role="status">
          找不到「{query.trim()}」。目前只有上市股票，還不支援上櫃。
        </p>
      )}
    </div>
  )
}
