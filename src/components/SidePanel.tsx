import { Suspense } from 'react'
import type { Directory } from '../lib/directory.ts'
import { EtfPanel, PortfolioPanel } from '../lib/localPages.tsx'
import type { Mode } from '../lib/route.ts'
import { routeTo } from '../lib/route.ts'
import { IS_LOCAL } from '../lib/source.ts'
import { useStore } from '../lib/storage.ts'
import { activeList, watchlists } from '../lib/watchlists.ts'
import { About } from './About.tsx'
import { WatchlistPanel } from './WatchlistPanel.tsx'

const MODES: { id: Exclude<Mode, 'home'>; label: string }[] = [
  { id: 'tw', label: '台股' },
  { id: 'us', label: '美股' },
  { id: 'etf', label: 'ETF 表現' },
  { id: 'portfolio', label: '投資組合' },
]

interface Props {
  mode: Mode
  /** 正在看的股票 */
  code: string | null
  directory: Directory
}

/** 左側：選擇標的。上方四個按鈕，下方是對應的清單 */
export function SidePanel({ mode, code, directory }: Props) {
  const lists = useStore(watchlists)
  // 台股和美股按鈕會打開清單的第一檔，已經在看的市場則維持不變
  const hrefOf = (id: Exclude<Mode, 'home'>) => {
    if (id === 'etf' || id === 'portfolio') return `#/${id}`
    if (id === mode && code) return routeTo(code)
    return routeTo(activeList(lists, id).codes[0] ?? (id === 'us' ? 'AAPL' : '2330'))
  }

  return (
    <div className="side">
      {IS_LOCAL && (
        <nav className="modes" aria-label="選擇市場">
          {MODES.map(({ id, label }) => (
            <a key={id} href={hrefOf(id)} aria-current={id === mode ? 'page' : undefined}>
              {label}
            </a>
          ))}
        </nav>
      )}
      {(mode === 'home' || mode === 'tw' || mode === 'us') && (
        <WatchlistPanel market={mode === 'us' ? 'us' : 'tw'} code={code} directory={directory} />
      )}
      {mode === 'etf' && EtfPanel && (
        <Suspense>
          <EtfPanel directory={directory} />
        </Suspense>
      )}
      {mode === 'portfolio' && PortfolioPanel && (
        <Suspense>
          <PortfolioPanel code={code} directory={directory} />
        </Suspense>
      )}
      <About directory={directory} />
    </div>
  )
}
