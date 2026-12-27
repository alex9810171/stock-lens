import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AppearanceMenu } from './components/AppearanceMenu.tsx'
import { HomePage } from './components/HomePage.tsx'
import { Icon } from './components/Icon.tsx'
import { SidePanel } from './components/SidePanel.tsx'
import { StockPage } from './components/StockPage.tsx'
import { StockSearch } from './components/StockSearch.tsx'
import { ToastView } from './components/Toast.tsx'
import { useDataProblem } from './lib/dataStatus.ts'
import { stockOf, useDirectory, useUsNames } from './lib/directory.ts'
import { DividendPage, EtfPage, PortfolioHome, RecurringPage } from './lib/localPages.tsx'
import { isUsCode } from './lib/markets.ts'
import { isDetail, modeOf, parseRoute, routeTo } from './lib/route.ts'
import { loadServices } from './lib/services.ts'
import { settings, updateSettings } from './lib/settings.ts'
import { IS_LOCAL } from './lib/source.ts'
import { useStore } from './lib/storage.ts'
import { useTheme } from './lib/theme.ts'
import { useStartAtTop } from './lib/useScroll.ts'

const ScreenerPage = lazy(() =>
  import('./components/ScreenerPage.tsx').then((module) => ({ default: module.ScreenerPage })),
)

const MarketDetail = lazy(() =>
  import('./components/MarketDetail.tsx').then((module) => ({ default: module.MarketDetail })),
)

/** 放得下三欄的寬度，和 styles.css 相同。放不下時「問 AI」從右側滑出 */
const WIDE = '(min-width: 1180px)'

function useWide() {
  const [wide, setWide] = useState(() => matchMedia(WIDE).matches)
  useEffect(() => {
    const query = matchMedia(WIDE)
    const handleChange = () => setWide(query.matches)
    query.addEventListener('change', handleChange)
    return () => query.removeEventListener('change', handleChange)
  }, [])
  return wide
}

export function App() {
  // 代號和分頁放在網址的 # 後面，重新整理或分享連結都會回到同一個畫面
  const [route, setRoute] = useState(() => parseRoute(location.hash))
  const { assistant, upDown } = useStore(settings)
  const theme = useTheme()
  const [sliding, setSliding] = useState(false)
  const wide = useWide()
  const problem = useDataProblem()
  const askButton = useRef<HTMLButtonElement>(null)

  const code = route.page === 'stock' ? route.code : null
  // 公開版要從網路下載完整的美股清單，內建的名稱找不到時才載入
  const directory = useDirectory(IS_LOCAL && code !== null && isUsCode(code))
  useUsNames(code === null ? [] : [code], directory)
  const stock = code === null ? null : stockOf(directory, code)
  // 沒有可以問的內容時不顯示「問 AI」
  const canAsk = ['stock', 'etf', 'portfolio'].includes(route.page)
  const asking = canAsk && (wide ? assistant : sliding)
  // 同一檔股票切換分頁時不算新的畫面
  useStartAtTop(code ?? (route.page === 'sectors' ? `sectors/${route.name}` : route.page))

  useEffect(() => void loadServices(), [])

  useEffect(() => {
    const handleHashChange = () => setRoute(parseRoute(location.hash))
    addEventListener('hashchange', handleHashChange)
    return () => removeEventListener('hashchange', handleHashChange)
  }, [])

  useEffect(() => {
    document.title = stock ? `${stock.name} ${stock.code} | stock-lens` : 'stock-lens'
  }, [stock?.name, stock?.code])

  // 顏色由 styles.css 依這些屬性切換。要在畫圖之前設定，所以用 useLayoutEffect
  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.upDown = upDown
    root.dataset.theme = theme
    // 手機瀏覽器上方的顏色
    const page = getComputedStyle(root).getPropertyValue('--page').trim()
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', page)
  }, [upDown, theme])

  function setAsking(open: boolean) {
    if (wide) updateSettings({ assistant: open })
    else setSliding(open)
    if (!open) askButton.current?.focus()
  }

  useEffect(() => {
    if (wide || !sliding) return
    const handleKeyDown = (event: KeyboardEvent) => {
      // 注音等輸入法用 Esc 取消選字時不關閉
      if (event.key === 'Escape' && !event.isComposing) setAsking(false)
    }
    addEventListener('keydown', handleKeyDown)
    return () => removeEventListener('keydown', handleKeyDown)
  }, [wide, sliding])

  const pageProps = { directory, asking, onCloseAssistant: () => setAsking(false) }

  return (
    <div className="app">
      {/* 只有用鍵盤操作時才看得到，不必先經過整個左側清單 */}
      <button
        type="button"
        className="button skip"
        onClick={() => {
          const main = document.querySelector('main')
          main?.setAttribute('tabindex', '-1')
          main?.focus()
        }}
      >
        跳到主要內容
      </button>
      <header className="topbar">
        <a className="brand" href="#" title="市場總覽">
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="14" cy="14" r="11" />
            <path d="m22 22 7 7M9.5 17v-3M14 17V9M18.5 17v-5.500" />
          </svg>
          stock-lens
        </a>
        <StockSearch
          directory={directory}
          onSelect={(selected) => {
            location.hash = routeTo(selected)
          }}
        />
        <div className="topbar-actions">
          <AppearanceMenu />
          {canAsk && (
            <button
              type="button"
              className="button ask"
              ref={askButton}
              aria-expanded={asking}
              onClick={() => setAsking(!asking)}
            >
              <Icon name="chat" />
              <span>{wide && asking ? '收合問 AI' : '問 AI'}</span>
            </button>
          )}
        </div>
      </header>

      {problem && (
        <p className="problem" role="status">
          {problem}目前顯示已存檔的資料。
        </p>
      )}

      <div className={wide && asking ? 'workspace with-assistant' : 'workspace'}>
        <SidePanel mode={modeOf(route)} code={code} directory={directory} />
        {stock ? (
          <StockPage
            key={stock.code}
            stock={stock}
            view={route.page === 'stock' ? route.view : 'overview'}
            from={route.page === 'stock' ? route.from : undefined}
            {...pageProps}
          />
        ) : (
          <Suspense fallback={<main className="stage" />}>
            {route.page === 'home' && <HomePage directory={directory} />}
            {route.page === 'screener' && <ScreenerPage directory={directory} />}
            {isDetail(route) && <MarketDetail route={route} directory={directory} />}
            {route.page === 'dividends' && DividendPage && <DividendPage directory={directory} />}
            {route.page === 'recurring' && RecurringPage && <RecurringPage directory={directory} />}
            {route.page === 'etf' && EtfPage && <EtfPage {...pageProps} />}
            {route.page === 'portfolio' && PortfolioHome && <PortfolioHome {...pageProps} />}
          </Suspense>
        )}
      </div>
      <ToastView />
    </div>
  )
}
