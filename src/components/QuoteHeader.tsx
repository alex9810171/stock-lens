import { Suspense } from 'react'
import type { Directory } from '../lib/directory.ts'
import { directionOf, formatChange, formatPrice } from '../lib/format.ts'
import { QuickTrade } from '../lib/localPages.tsx'
import { CURRENCY_NAMES, currencyOf } from '../lib/markets.ts'
import { changePercent, type DailyPrice } from '../lib/prices.ts'
import { updateSettings } from '../lib/settings.ts'
import { IS_LOCAL } from '../lib/source.ts'
import type { Stock } from '../lib/stocks.ts'
import type { StockSource } from '../lib/useStockData.ts'
import { externalLinks } from '../lib/externalLinks.ts'
import { Icon } from './Icon.tsx'
import { Menu } from './Menu.tsx'
import { WatchButton } from './WatchButton.tsx'

interface Props {
  stock: Stock
  source: StockSource<DailyPrice[]>
  from?: 'etf' | 'portfolio'
  directory: Directory
}

/** 股票名稱和最新報價，切換分頁時固定顯示 */
export function QuoteHeader({ stock, source: { state }, from, directory }: Props) {
  const latest = state.status === 'ready' ? state.data.at(-1) : undefined
  return (
    <div className="quote">
      <h1>
        {stock.name}
        {stock.name !== stock.code && <span className="code"> {stock.code}</span>}
      </h1>
      <strong>{latest ? formatPrice(latest.close) : state.status === 'loading' ? '…' : '—'}</strong>
      {latest && (
        <>
          <span className={`pill ${directionOf(latest.change)}`}>
            {formatChange(latest.change, changePercent(latest))}
          </span>
          <span className="muted">
            {stock.market === 'us' && `${CURRENCY_NAMES[currencyOf(stock.code)]}・美東 `}
            {latest.date} 收盤
          </span>
        </>
      )}
      <div className="actions">
        {from && (
          <a className="button" href={from === 'etf' ? '#/etf' : '#/portfolio'}>
            ← {from === 'etf' ? '回到比較' : '回到投資組合'}
          </a>
        )}
        <WatchButton code={stock.code} name={stock.name} />
        {QuickTrade && (
          <Suspense>
            <QuickTrade code={stock.code} directory={directory} />
          </Suspense>
        )}
        <Menu label={<Icon name="more" />} title="試算，或在其他網站看新聞和即時報價" iconOnly>
          {IS_LOCAL && (
            <a
              className="menu-item"
              href="#/recurring"
              data-closes-menu=""
              onClick={() => updateSettings({ planTarget: stock.code })}
            >
              定期定額試算
            </a>
          )}
          <p className="menu-title">在其他網站查看</p>
          {externalLinks(stock).map(({ name, url }) => (
            <a key={name} className="menu-item" href={url} target="_blank" rel="noreferrer">
              {name}
            </a>
          ))}
        </Menu>
      </div>
    </div>
  )
}
