import { useState } from 'react'
import { directionOf, formatAxisCount, formatGrowth, formatMoney, formatPrice } from '../lib/format.ts'
import type { RankedStock } from '../lib/marketFile.ts'
import { routeTo } from '../lib/route.ts'
import type { Stock } from '../lib/stocks.ts'
import { DataTable } from './DataTable.tsx'

/** 一次顯示幾檔，太多時手機會變慢 */
const PAGE = 50

/** 表格第一格的股票名稱和代號，點了打開個股頁 */
export const StockLink = ({ stock: { code, name } }: { stock: Pick<Stock, 'code' | 'name'> }) => (
  <>
    <a href={routeTo(code)}>{name}</a> <span className="muted">{code}</span>
  </>
)

/** 一長串股票的收盤、漲跌和成交。順序由呼叫的地方決定，改變順序時用 key 回到開頭 */
export function QuoteTable({ rows }: { rows: RankedStock[] }) {
  const [limit, setLimit] = useState(PAGE)
  return (
    <>
      <DataTable
        flow
        headings={['股票', '收盤', '漲跌幅', '成交金額', '成交量', '產業']}
        rows={rows.slice(0, limit).map(({ stock, close, percent, volume, amount }) => ({
          key: stock.code,
          cells: [
            <StockLink stock={stock} />,
            formatPrice(close),
            <span className={directionOf(percent)}>{formatGrowth(percent)}</span>,
            formatMoney(amount),
            `${formatAxisCount(volume / 1000)}張`,
            stock.industry ?? (stock.kind === 'etf' ? 'ETF' : '—'),
          ],
        }))}
      />
      {rows.length > limit && (
        <button type="button" className="button more" onClick={() => setLimit(limit + PAGE)}>
          再顯示 {Math.min(PAGE, rows.length - limit)} 檔
        </button>
      )}
    </>
  )
}
