import { useId, useMemo, useState, type KeyboardEvent } from 'react'
import { loadUs, type Directory } from '../lib/directory.ts'
import { IS_LOCAL, USES_FINMIND } from '../lib/source.ts'
import { marketLabel, searchStocks, type Stock } from '../lib/stocks.ts'
import { Icon } from './Icon.tsx'

interface Props {
  directory: Directory
  onSelect: (code: string) => void
  label?: string
  placeholder?: string
}

const PLACEHOLDER = USES_FINMIND
  ? '搜尋台股、美股或 ETF，例如 2330、AAPL'
  : '搜尋股票代號或名稱，例如 2330'

/** 同時搜尋上市、上櫃和美股。美股清單比較大，公開版等輸入英文字母才下載 */
export function StockSearch({
  directory,
  onSelect,
  label = '搜尋股票',
  placeholder = PLACEHOLDER,
}: Props) {
  const id = useId()
  const { tw, us, usStatus } = directory
  const stocks = useMemo(() => [...tw, ...us], [tw, us])
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  const results = useMemo(() => searchStocks(stocks, query), [stocks, query])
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
      <label htmlFor={`${id}-input`}>{label}</label>
      <Icon name="search" />
      <input
        id={`${id}-input`}
        type="text"
        role="combobox"
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        aria-expanded={showList}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={showList && results[active] ? `${id}-${active}` : undefined}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setActive(0)
          setOpen(true)
          if (/[a-z]/i.test(event.target.value)) loadUs()
        }}
        onFocus={() => {
          setOpen(true)
          if (IS_LOCAL) loadUs()
        }}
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
              <span className="result-name">{stock.name}</span>
              <span className="tag">{marketLabel(stock)}</span>
            </li>
          ))}
        </ul>
      )}
      {showList && results.length === 0 && (
        <p className="no-result" role="status">
          {usStatus === 'loading'
            ? '正在載入美股清單…'
            : `找不到「${query.trim()}」。${
                USES_FINMIND ? '' : '這裡只有上市和上櫃股票。'
              }${usStatus === 'error' ? '美股清單載入失敗，目前只能找到常見的幾檔。' : ''}`}
        </p>
      )}
    </div>
  )
}
