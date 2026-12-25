import { directionOf, formatAmount, formatGrowth, formatSignedAmount } from '../lib/format.ts'
import type { Portfolio } from '../lib/portfolio.ts'
import { portfolioStore } from '../lib/portfolioStore.ts'
import { updateSettings } from '../lib/settings.ts'
import { useStore } from '../lib/storage.ts'
import { usePortfolio } from '../lib/usePortfolio.ts'

/** 首頁的投資組合摘要。還沒有投資組合時不顯示 */
export function HomePortfolios() {
  const { portfolios } = useStore(portfolioStore)
  const used = portfolios.filter(({ trades }) => trades.length > 0)
  if (used.length === 0) return null
  return (
    <>
      <div className="card-head">
        <h2 className="card-title">
          <a href="#/portfolio">
            我的投資組合<span aria-hidden="true"> ›</span>
          </a>
        </h2>
        <span className="muted">台幣合計</span>
      </div>
      <div className="home-rows">
        {used.map((portfolio) => (
          <Row key={portfolio.id} portfolio={portfolio} />
        ))}
      </div>
    </>
  )
}

function Row({ portfolio }: { portfolio: Portfolio }) {
  const { total, holdings, loading } = usePortfolio(portfolio)
  const before = total.value - total.change
  return (
    <a className="row" href="#/portfolio" onClick={() => updateSettings({ portfolio: portfolio.id })}>
      <b>{portfolio.name}</b>
      <span className="row-price">{loading && holdings.length === 0 ? '…' : formatAmount(total.value)}</span>
      <span className="muted">
        損益 <span className={directionOf(Math.round(total.unrealized))}>{formatSignedAmount(total.unrealized)}</span>
      </span>
      <span className={`row-change ${directionOf(Math.round(total.change))}`}>
        {before > 0 ? `單日 ${formatGrowth((total.change / before) * 100)}` : ''}
      </span>
    </a>
  )
}
