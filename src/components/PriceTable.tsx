import { directionOf, formatChange, formatLots, formatPrice } from '../lib/format.ts'
import { changePercent, type DailyPrice } from '../lib/prices.ts'

const HEADINGS = ['日期', '開盤', '最高', '最低', '收盤', '漲跌', '成交量']

/** 最近幾個交易日的數值，最新的排在最上面 */
export function PriceTable({ prices, days }: { prices: DailyPrice[]; days: number }) {
  return (
    <details className="panel">
      <summary>最近 {days} 個交易日的數值</summary>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {HEADINGS.map((heading) => (
                <th key={heading} scope="col">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {prices
              .slice(-days)
              .reverse()
              .map((price) => (
                <tr key={price.date}>
                  <th scope="row">{price.date}</th>
                  <td>{formatPrice(price.open)}</td>
                  <td>{formatPrice(price.high)}</td>
                  <td>{formatPrice(price.low)}</td>
                  <td>{formatPrice(price.close)}</td>
                  <td className={directionOf(price.change)}>
                    {price.change === null ? '—' : formatChange(price.change, changePercent(price))}
                  </td>
                  <td>{formatLots(price.volume)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}
