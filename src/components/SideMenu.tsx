import { changePercent } from '../lib/prices.ts'
import { directionOf, formatGrowth, formatNetLots, formatPrice } from '../lib/format.ts'
import { withRevenueGrowth } from '../lib/fundamentals.ts'
import { routeTo, VIEWS, type ViewId } from '../lib/route.ts'
import { describe, type StockSources } from '../lib/useStock.ts'
import { Icon } from './Icon.tsx'

interface Props {
  code: string
  view: ViewId
  sources: StockSources
}

/** 功能選單。每一項都附上最新數字，不用點進去也能看到重點。 */
export function SideMenu({ code, view, sources }: Props) {
  const idle = '點開查看'
  const values: Record<ViewId, string> = {
    overview: describe(sources.prices, (_, latest) => formatGrowth(changePercent(latest))),
    valuation: describe(
      sources.valuations,
      (_, { per }) => (per === null ? '沒有本益比' : `${formatPrice(per)} 倍`),
      idle,
    ),
    revenue: describe(
      sources.revenue,
      (rows) => {
        const { growth } = withRevenueGrowth(rows).at(-1)!
        return growth === null ? '—' : `年增 ${formatGrowth(growth)}`
      },
      idle,
    ),
    eps: describe(sources.eps, (_, { eps, cumulative }) =>
      eps === null ? `累計 ${formatPrice(cumulative)} 元` : `${formatPrice(eps)} 元`,
    ),
    institutional: describe(
      sources.institutional,
      (_, { total }) => `${formatNetLots(total)} 張`,
      idle,
    ),
  }
  // 只有代表漲跌或買賣方向的數字才上色，方向直接看數字的正負號
  const signed: ViewId[] = ['overview', 'revenue', 'institutional']
  const toneOf = (id: ViewId) =>
    signed.includes(id)
      ? directionOf(values[id].includes('+') ? 1 : values[id].includes('−') ? -1 : 0)
      : 'flat'

  return (
    <nav className="menu" aria-label="功能選單">
      {VIEWS.map(({ id, label }) => (
        <a key={id} href={routeTo(code, id)} aria-current={id === view ? 'page' : undefined}>
          <Icon name={id} />
          <span className="menu-label">{label}</span>
          <span className={`menu-value ${toneOf(id)}`}>{values[id]}</span>
        </a>
      ))}
    </nav>
  )
}
