import { useCallback, useMemo, useState } from 'react'
import { monthsBefore, todayInTaipei } from '../lib/dates.ts'
import { dividendsBetween, type DividendRecord } from '../lib/dividends.ts'
import { formatAxisNumber, formatPercent, formatPrice } from '../lib/format.ts'
import { unitOf } from '../lib/markets.ts'
import { inCurrentShares, trailingYield } from '../lib/performance.ts'
import { isSplitAdjusted, type DailyPrice } from '../lib/prices.ts'
import { useServices } from '../lib/services.ts'
import { IS_LOCAL } from '../lib/source.ts'
import type { Stock } from '../lib/stocks.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import type { StockSource } from '../lib/useStockData.ts'
import { fetchUpcomingDividends } from '../lib/usFundamentals.ts'
import { DataTable } from './DataTable.tsx'
import { LoadedData } from './LoadedData.tsx'
import { MiniChart } from './MiniChart.tsx'
import { Readout } from './Readout.tsx'
import { SectionFrame } from './SectionFrame.tsx'
import { Stats } from './Stats.tsx'

interface Props {
  stock: Stock
  dividends: StockSource<DividendRecord[]>
  prices: StockSource<DailyPrice[]>
}

export const DividendSection = (props: Props) => {
  const { usData } = useServices()
  const { stock } = props
  return (
    <>
      {IS_LOCAL && stock.market === 'us' && usData && !stock.code.startsWith('^') && <NextDividend code={stock.code} />}
      <History {...props} />
    </>
  )
}

/** 美股已經宣布的下一次除息 */
function NextDividend({ code }: { code: string }) {
  const load = useCallback(() => fetchUpcomingDividends(code, todayInTaipei()), [code])
  const { data, problem } = useLoaded(load)
  const next = data?.[0]
  return (
    <p className="next-dividend" role="status">
      {next ? (
        <>
          下一次除息：<b>{next.date}</b>，每股 {Number(next.amount.toFixed(4))} 美元
          {next.paid && `，${next.paid} 發放`}
        </>
      ) : (
        <span className="muted">{problem ?? (data ? '公司還沒有宣布下一次除息。' : '正在查詢下一次除息…')}</span>
      )}
    </p>
  )
}

const History = ({ stock, dividends, prices }: Props) => (
  <LoadedData source={dividends} name="股利" emptyText="沒有除權息紀錄。">
    {(all) => {
      const start = monthsBefore(todayInTaipei(), US_YEARS * 12)
      const records = stock.market === 'us' ? all.filter(({ date }) => date >= start) : all
      if (records.length === 0) return <p className="message">最近 {US_YEARS} 年沒有配息。</p>
      return prices.state.status === 'ready' && prices.state.data.length > 0 ? (
        <Details stock={stock} records={records} prices={prices.state.data} />
      ) : (
        <p className="message" role="status">
          正在載入股價…
        </p>
      )
    }}
  </LoadedData>
)

const YEARS = 20
/** 美股越早的還原價誤差越大，推算的配息會漏掉，所以只列最近 10 年 */
const US_YEARS = 10

/** 每年的現金股利合計。分割前的金額換算成現在的股數，才能互相比較 */
function byYear(records: DividendRecord[], prices: DailyPrice[]) {
  const years = new Map<string, { cash: number; count: number; hasStock: boolean }>()
  for (const { date, kind, value } of inCurrentShares(records, prices)) {
    const key = date.slice(0, 4)
    const year = years.get(key) ?? { cash: 0, count: 0, hasStock: false }
    years.set(key, {
      cash: year.cash + (kind === '權' ? 0 : value),
      count: year.count + 1,
      hasStock: year.hasStock || kind !== '息',
    })
  }
  return [...years].map(([year, total]) => ({ year, ...total })).slice(-YEARS)
}

function Details({ stock, records, prices }: {
  stock: Stock
  records: DividendRecord[]
  prices: DailyPrice[]
}) {
  const [selected, setSelected] = useState<number | null>(null)
  const unit = unitOf(stock.code)
  const latest = records.at(-1)!
  const lastPrice = prices.at(-1)!
  const years = useMemo(() => byYear(records, prices), [records, prices])
  const shown = years[selected ?? years.length - 1] ?? years.at(-1)!
  const recent = dividendsBetween(records, monthsBefore(lastPrice.date, 12), lastPrice.date)
  const current = trailingYield(prices, records)
  const isUs = stock.market === 'us'

  return (
    <SectionFrame
      label="股利"
      lead={
        <>
          <h2>最近一次除{latest.kind}</h2>
          <p className="headline">
            <strong>
              {formatPrice(latest.value)} {unit}
            </strong>
            <span className="muted">{latest.date}</span>
          </p>
        </>
      }
      chart={
        <>
          <Readout
            items={[
              { value: `${shown.year} 年` },
              { label: '現金股利', value: `${formatPrice(shown.cash)} ${unit}` },
              { label: '次數', value: `${shown.count} 次` },
              ...(shown.hasStock ? [{ value: '包含除權' }] : []),
            ]}
          />
          <MiniChart
            kind="bars"
            label={`最近 ${years.length} 年每年的現金股利，每次的金額可切換到表格查看`}
            points={years.map(({ year, cash }, index) => ({
              key: year,
              value: cash,
              tick: (years.length - 1 - index) % Math.ceil(years.length / 8) === 0 ? year : undefined,
            }))}
            formatAxis={formatAxisNumber}
            selected={selected}
            onSelect={setSelected}
          />
          <Stats
            items={[
              { label: '近 1 年除權息', value: `${recent.length} 次` },
              {
                label: '近 1 年現金股利',
                value: `${formatPrice(current === null ? null : (current * lastPrice.close) / 100)} ${unit}`,
              },
              { label: '換算殖利率', value: current === null ? '—' : formatPercent(current) },
            ]}
          />
        </>
      }
      table={() => (
        <DataTable
          headings={['日期', '種類', `金額（${unit}）`, '前一天收盤', '參考價', '占股價']}
          rows={records.toReversed().map((row) => ({
            key: row.date,
            cells: [
              row.date,
              `除${row.kind}`,
              formatPrice(row.value),
              formatPrice(row.before),
              formatPrice(row.after),
              formatPercent((row.value / row.before) * 100),
            ],
          }))}
        />
      )}
      note={
        isUs
          ? '除息日和金額由收盤價和還原價推算，是近似值，每股 0.02 美元以下的配息可能沒有列出。只列最近 10 年，金額已依股票分割換算，沒有扣稅。'
          : `日期是除權息交易日。除權的金額是配股換算的價值，不算進每年合計。同一天除權又除息（權息）時來源只有合計，所以會包含配股的價值。股票分割前的股利${
              isSplitAdjusted(prices) ? '和表格裡的價格，都' : ''
            }已換算成現在的股數。`
      }
    />
  )
}
