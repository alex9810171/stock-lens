import { useEffect, useState } from 'react'
import { StockPage } from './components/StockPage.tsx'
import { StockSearch } from './components/StockSearch.tsx'
import { parseRoute, routeTo } from './lib/route.ts'
import { loadStockList, type StockList } from './lib/stocks.ts'

export function App() {
  // 代號和功能放在網址的 # 後面，重新整理或分享連結都會回到同一個畫面
  const [route, setRoute] = useState(() => parseRoute(location.hash))
  // 放在這裡，切換股票時才會保留選好的範圍
  const [months, setMonths] = useState(6)
  const [list, setList] = useState<StockList | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const handleHashChange = () => setRoute(parseRoute(location.hash))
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

  const stock = list?.stocks.find((item) => item.code === route.code)

  useEffect(() => {
    document.title = stock ? `${stock.name} ${stock.code} | stock-lens` : 'stock-lens 台股個股分析'
  }, [stock])

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#">
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="14" cy="14" r="11" />
            <path d="m22 22 7 7M9.5 17v-3M14 17V9M18.500 17v-5.500" />
          </svg>
          stock-lens
        </a>
        <StockSearch
          stocks={list?.stocks ?? []}
          onSelect={(selected) => {
            location.hash = routeTo(selected, route.view)
          }}
        />
      </header>

      <div className="workspace">
        {stock ? (
          <StockPage
            key={stock.code}
            stock={stock}
            view={route.view}
            months={months}
            onMonthsChange={setMonths}
          />
        ) : (
          <main className="stage">
            <p className="message" role="status">
              {failed
                ? '股票清單載入失敗，請重新整理頁面。'
                : list
                  ? `找不到代號「${route.code}」的上市股票，請用上方的搜尋重新選擇。`
                  : '正在載入股票清單…'}
            </p>
          </main>
        )}
        <footer className="about">
          <p>本網站只整理公開資料，不構成投資建議。資料以臺灣證券交易所公告為準。</p>
          <p>股票數據：FinMind（開發階段僅供本機使用）</p>
          <p>
            股票清單：臺灣證券交易所「<a href="https://data.gov.tw/dataset/11549">個股日成交資訊</a>
            」{list && `，${list.date}`}，依
            <a href="https://data.gov.tw/license">政府資料開放授權條款第 1 版</a>使用
          </p>
          <p>
            TradingView Lightweight Charts™ Copyright © 2025 TradingView, Inc.{' '}
            <a href="https://www.tradingview.com/">https://www.tradingview.com/</a>
          </p>
        </footer>
      </div>
    </div>
  )
}
