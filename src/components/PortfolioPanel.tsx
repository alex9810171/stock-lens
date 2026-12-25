import { useState } from 'react'
import { stockOf, type Directory } from '../lib/directory.ts'
import { directionOf, formatAmount, formatGrowth } from '../lib/format.ts'
import type { Portfolio } from '../lib/portfolio.ts'
import { addPortfolio } from '../lib/portfolioActions.ts'
import { portfolioStore } from '../lib/portfolioStore.ts'
import { changePercent } from '../lib/prices.ts'
import { routeTo } from '../lib/route.ts'
import { settings, updateSettings } from '../lib/settings.ts'
import { useStore } from '../lib/storage.ts'
import { usePortfolio } from '../lib/usePortfolio.ts'
import { NameDialog } from './NameDialog.tsx'
import { StockRow } from './StockRow.tsx'

/** 目前選擇的投資組合。選過的已經刪除時，改用第一個 */
export function useActivePortfolio(): Portfolio | undefined {
  const { portfolios } = useStore(portfolioStore)
  const { portfolio } = useStore(settings)
  return portfolios.find(({ id }) => id === portfolio) ?? portfolios[0]
}

/** 左側：投資組合清單，以及選中組合的持股 */
export function PortfolioPanel({ code, directory }: { code: string | null; directory: Directory }) {
  const { portfolios } = useStore(portfolioStore)
  const active = useActivePortfolio()
  const [adding, setAdding] = useState(false)
  return (
    <nav className="side-section" aria-label="投資組合">
      <div className="side-head">
        <span>我的投資組合</span>
        <span>台幣合計</span>
      </div>
      <div className="side-list">
        {portfolios.map((portfolio) => (
          <PortfolioRow
            key={portfolio.id}
            portfolio={portfolio}
            current={portfolio === active && code === null}
          />
        ))}
        <button type="button" className="add" onClick={() => setAdding(true)}>
          ＋ 新增投資組合
        </button>
        {active && <HoldingRows portfolio={active} code={code} directory={directory} />}
      </div>
      {adding && (
        <NameDialog title="新增投資組合" onSave={addPortfolio} onClose={() => setAdding(false)} />
      )}
    </nav>
  )
}

function PortfolioRow({ portfolio, current }: { portfolio: Portfolio; current: boolean }) {
  const { total, holdings, loading } = usePortfolio(portfolio)
  const growth = total.cost > 0 ? (total.unrealized / total.cost) * 100 : null
  return (
    <a
      className="row"
      href="#/portfolio"
      aria-current={current ? 'page' : undefined}
      onClick={() => updateSettings({ portfolio: portfolio.id })}
    >
      <b>{portfolio.name}</b>
      <span className="row-price">{loading && holdings.length === 0 ? '…' : formatAmount(total.value)}</span>
      <span className="muted">{holdings.length} 檔</span>
      <span className={`row-change ${directionOf(growth)}`}>{growth === null ? '' : formatGrowth(growth)}</span>
    </a>
  )
}

function HoldingRows({ portfolio, code, directory }: {
  portfolio: Portfolio
  code: string | null
  directory: Directory
}) {
  const { holdings } = usePortfolio(portfolio)
  if (holdings.length === 0) return null
  return (
    // 手機上隱藏，因為下方的表格就有相同的內容
    <div className="side-holdings">
      <p className="side-title">「{portfolio.name}」的持股</p>
      {holdings.map(({ code: item, market }) => (
        <StockRow
          key={item}
          stock={stockOf(directory, item)}
          quote={{
            date: market.date,
            close: market.price,
            change: market.change,
            percent: changePercent({ close: market.price, change: market.change }),
          }}
          href={routeTo(item, 'overview', 'portfolio')}
          current={item === code}
        />
      ))}
    </div>
  )
}
