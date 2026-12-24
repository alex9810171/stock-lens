import { useEffect, useState } from 'react'
import { StockSearch } from './components/StockSearch.tsx'
import { StockView } from './components/StockView.tsx'
import { loadStockList, type StockList } from './lib/stocks.ts'

const DEFAULT_CODE = '2330'

// 代號放在網址的 # 後面，重新整理或分享連結都會回到同一檔股票
const readCode = () => location.hash.slice(1).toUpperCase() || DEFAULT_CODE

export function App() {
  const [code, setCode] = useState(readCode)
  // 放在這裡，切換股票時才會保留選好的範圍
  const [months, setMonths] = useState(6)
  const [list, setList] = useState<StockList | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const handleHashChange = () => setCode(readCode())
    addEventListener('hashchange', handleHashChange)
    return () => removeEventListener('hashchange', handleHashChange)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    loadStockList(controller.signal)
      .then(setList)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => controller.abort()
  }, [])

  const stock = list?.stocks.find((item) => item.code === code)

  useEffect(() => {
    document.title = stock ? `${stock.name} ${stock.code} | stock-lens` : 'stock-lens 台股個股分析'
  }, [stock])

  return (
    <div className="page">
      <header>
        <a className="brand" href="#">
          stock-lens
        </a>
        <StockSearch
          stocks={list?.stocks ?? []}
          onSelect={(selected) => {
            location.hash = selected
          }}
        />
      </header>

      {stock ? (
        <StockView key={stock.code} stock={stock} months={months} onMonthsChange={setMonths} />
      ) : (
        <main>
          <p className="message" role="status">
            {failed
              ? '股票清單載入失敗，請重新整理頁面。'
              : list
                ? `找不到代號「${code}」的上市股票，請用上方的搜尋重新選擇。`
                : '正在載入股票清單…'}
          </p>
        </main>
      )}

      <footer>
        <p>本網站只整理公開資料，不構成投資建議。資料以臺灣證券交易所公告為準。</p>
        <p>
          股價、本益比、月營收、EPS、三大法人：FinMind（開發階段僅供本機使用）。股票清單：臺灣證券交易所「
          <a href="https://data.gov.tw/dataset/11549">個股日成交資訊</a>」
          {list && `，${list.date}`}，依
          <a href="https://data.gov.tw/license">政府資料開放授權條款第 1 版</a>使用。
        </p>
        <p>
          TradingView Lightweight Charts™ Copyright © 2025 TradingView, Inc.{' '}
          <a href="https://www.tradingview.com/">https://www.tradingview.com/</a>
        </p>
      </footer>
    </div>
  )
}
