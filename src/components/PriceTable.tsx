import { directionOf, formatChange, formatLots, formatPrice } from '../lib/format.ts'
import { changePercent, type DailyPrice } from '../lib/prices.ts'
import { DataTable } from './DataTable.tsx'

/** 最近幾個交易日的股價，最新的排在最上面 */
export function PriceTable({ prices, days }: { prices: DailyPrice[]; days: number }) {
  return (
    <DataTable
      summary={`最近 ${days} 個交易日的數值`}
      headings={['日期', '開盤', '最高', '最低', '收盤', '漲跌', '成交量']}
      rows={prices
        .slice(-days)
        .reverse()
        .map((price) => ({
          key: price.date,
          cells: [
            price.date,
            formatPrice(price.open),
            formatPrice(price.high),
            formatPrice(price.low),
            formatPrice(price.close),
            <span className={directionOf(price.change)}>
              {price.change === null ? '—' : formatChange(price.change, changePercent(price))}
            </span>,
            formatLots(price.volume),
          ],
        }))}
    />
  )
}
