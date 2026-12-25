import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { estimateAnnual, upcomingFor, type AnnualEstimate } from '../lib/dividendPlan.ts'
import { todayInTaipei } from '../lib/dates.ts'
import { stockOf, useUsNames, type Directory } from '../lib/directory.ts'
import { formatAmount, formatAxisMoney, formatPercent, formatPrice, formatShares } from '../lib/format.ts'
import { loadMarketFile } from '../lib/marketFile.ts'
import { isUsCode, unitOf } from '../lib/markets.ts'
import { buildPositions, findProblem } from '../lib/portfolio.ts'
import { portfolioStore } from '../lib/portfolioStore.ts'
import { routeTo } from '../lib/route.ts'
import { useServices } from '../lib/services.ts'
import type { UpcomingDividend } from '../lib/siteFiles.ts'
import { useStore } from '../lib/storage.ts'
import { describeUpcoming } from '../lib/upcoming.ts'
import { fetchUpcomingDividends, toUpcoming, type UsDividend } from '../lib/usFundamentals.ts'
import { useRates } from '../lib/useRates.ts'
import { useSeries } from '../lib/useSeries.ts'
import { watchlists } from '../lib/watchlists.ts'
import { DataTable } from './DataTable.tsx'
import { MiniChart } from './MiniChart.tsx'
import { Readout } from './Readout.tsx'
import { Stats } from './Stats.tsx'

/** 近 16 個月就夠算近一年的配息和除息前的股價 */
const MONTHS = 16

/** 股利行事曆：自選股和所有投資組合合起來看 */
export function DividendPage({ directory }: { directory: Directory }) {
  const { portfolios } = useStore(portfolioStore)
  const lists = useStore(watchlists)
  const [upcoming, setUpcoming] = useState<UpcomingDividend[] | null>(null)
  const today = todayInTaipei()

  useEffect(() => {
    let current = true
    loadMarketFile()
      .then((file) => current && setUpcoming(file.upcoming))
      .catch(() => current && setUpcoming([]))
    return () => {
      current = false
    }
  }, [])

  // 同一檔出現在不同的投資組合時，股數和成本加在一起
  const held = useMemo(() => {
    const total = new Map<string, { shares: number; costTwd: number }>()
    for (const { trades } of portfolios) {
      if (findProblem(trades)) continue
      for (const { code, shares, costTwd } of buildPositions(trades)) {
        if (shares <= 0) continue
        const known = total.get(code) ?? { shares: 0, costTwd: 0 }
        total.set(code, { shares: known.shares + shares, costTwd: known.costTwd + costTwd })
      }
    }
    return total
  }, [portfolios])
  const watched = useMemo(
    () => [...new Set([...lists.tw, ...lists.us].flatMap(({ codes }) => codes))].filter((code) => !held.has(code)),
    [lists, held],
  )
  const codes = useMemo(() => [...held.keys(), ...watched], [held, watched])
  const { data, errors, loading, retry } = useSeries(codes, MONTHS)
  useUsNames(codes, directory)
  const rates = useRates(codes.some(isUsCode))

  const usUpcoming = useUsUpcoming(codes.filter(isUsCode), directory)

  const estimates = useMemo(
    () =>
      codes.flatMap((code): AnnualEstimate[] => {
        const series = data.get(code)
        const rate = isUsCode(code) ? rates.latest?.rate : 1
        if (!series || series.incomplete || rate === undefined) return []
        const { shares, costTwd } = held.get(code) ?? { shares: 0, costTwd: 0 }
        const estimate = estimateAnnual({ code, shares, costTwd, rate, ...series })
        return estimate ? [estimate] : []
      }),
    [codes, data, held, rates.latest],
  )
  const owned = estimates.filter(({ shares }) => shares > 0).sort((a, b) => b.amount - a.amount)
  const others = estimates.filter(({ shares }) => shares === 0).sort((a, b) => b.yield - a.yield)
  const shares = new Map(codes.map((code) => [code, held.get(code)?.shares ?? 0]))
  const soon = upcomingFor([...(upcoming ?? []), ...usUpcoming.rows], shares, today)
  const missing = codes.length - estimates.length
  const nameOf = (code: string) => (
    <>
      <a href={routeTo(code, 'dividends')}>{stockOf(directory, code).name}</a>{' '}
      <span className="muted">{code}</span>
    </>
  )

  return (
    <main className="stage">
      <div className="quote">
        <h1>股利行事曆</h1>
        <span className="muted">自選股和所有投資組合</span>
        <div className="actions">
          <a className="button" href="#">
            ← 回到首頁
          </a>
        </div>
      </div>
      <div className="view">
        <div className="window">
          <h2>即將除權息</h2>
          {soon.length === 0 ? (
            <p className="muted">{upcoming ? '自選股和持股目前都沒有除權息預告。' : '載入中…'}</p>
          ) : (
            <DataTable
              flow
              headings={['股票', '日期', '種類', '每股內容', '持有股數', '預估現金']}
              rows={soon.map((item) => ({
                key: `${item.code}${item.date}`,
                cells: [
                  nameOf(item.code),
                  item.date,
                  `除${item.kind}`,
                  describeUpcoming(item),
                  item.shares > 0 ? formatShares(item.shares) : '—',
                  item.amount === null
                    ? '—'
                    : `${isUsCode(item.code) ? formatPrice(item.amount) : formatAmount(item.amount)} ${unitOf(item.code)}`,
                ],
              }))}
            />
          )}
          <p className="muted note">
            台股依證交所和櫃買中心公告，美股
            {usUpcoming.isAvailable
              ? '依公司宣布的日期，來自 Alpha Vantage，預估現金還沒扣掉美國預扣的股利稅'
              : '要設定 Alpha Vantage 的 key 才有預告'}
            。要在除權息日的前一個交易日收盤時持有，才能領到。{usUpcoming.problem}
          </p>

          <h2>持股的全年股利（估算）</h2>
          {held.size === 0 ? (
            <p className="muted">投資組合還沒有持股。</p>
          ) : (
            <Annual rows={owned} loading={loading || rates.loading} nameOf={nameOf} />
          )}

          {others.length > 0 && (
            <>
              <h2>自選股的近 1 年配息</h2>
              <DataTable
                flow
                headings={['股票', '每股合計', '次數', '殖利率']}
                rows={others.map(({ code, perShare, count, yield: current }) => ({
                  key: code,
                  cells: [
                    nameOf(code),
                    `${formatPrice(perShare)} ${unitOf(code)}`,
                    `${count} 次`,
                    formatPercent(current),
                  ],
                }))}
              />
            </>
          )}
          {missing > 0 && !loading && !rates.loading && (
            <p className="notice" role="status">
              {missing} 檔的股價或除權息紀錄沒有載入，沒有列入估算。{[...errors.values()][0]}
              <button type="button" onClick={retry}>
                重新載入
              </button>
            </p>
          )}
          <p className="muted note">
            估算方式是假設未來一年和過去一年的現金股利相同，乘上目前的股數。公司可能增加、減少或停止配息，實際金額會不同。
            都是稅前金額，美股用最新匯率換算，配息由還原價推算，是近似值。同一天除權又除息的，沒有各自的金額，不列入估算。
          </p>
        </div>
      </div>
    </main>
  )
}

/** 美股持股和自選股已經宣布的除息。持股排在前面，每天的查詢次數用完時先顯示查到的 */
function useUsUpcoming(codes: string[], directory: Directory) {
  const { usData } = useServices()
  const [found, setFound] = useState(new Map<string, UsDividend[]>())
  const [problem, setProblem] = useState('')
  const key = codes.filter((code) => !code.startsWith('^')).join()

  useEffect(() => {
    if (!usData) return
    let current = true
    for (const code of key ? key.split(',') : []) {
      fetchUpcomingDividends(code, todayInTaipei())
        .then((rows) => current && setFound((known) => new Map(known).set(code, rows)))
        .catch((error: unknown) => current && setProblem(error instanceof Error ? error.message : ''))
    }
    return () => {
      current = false
    }
  }, [usData, key])

  const rows = [...found].flatMap(([code, dividends]) =>
    dividends.map((dividend) => toUpcoming(code, stockOf(directory, code).name, dividend)),
  )
  return { rows, problem, isAvailable: usData }
}

function Annual({ rows, loading, nameOf }: {
  rows: AnnualEstimate[]
  loading: boolean
  nameOf: (code: string) => ReactNode
}) {
  const [selected, setSelected] = useState<number | null>(null)
  if (rows.length === 0) return <p className="muted">{loading ? '載入中…' : '沒有可以估算的持股。'}</p>
  const total = rows.reduce((sum, { amount }) => sum + amount, 0)
  const months = Array.from({ length: 12 }, (_, month) =>
    rows.reduce((sum, row) => sum + row.months[month]!, 0),
  )
  const busiest = months.indexOf(Math.max(...months))
  const shown = selected ?? busiest
  return (
    <>
      <Stats
        items={[
          { label: '估算全年（台幣）', value: formatAmount(total) },
          { label: '平均每月', value: formatAmount(total / 12) },
          { label: '有配息的持股', value: `${rows.filter(({ count }) => count > 0).length} 檔` },
        ]}
      />
      {total > 0 && (
        <>
          <Readout
            items={[
              { label: `${shown + 1} 月除息`, value: `${formatAmount(months[shown]!)} 元` },
              { value: '依過去一年的除息月份，實際發放通常晚一到兩個月' },
            ]}
          />
          <MiniChart
            kind="bars"
            label="依過去一年的除息月份估算每個月的股利，合計在上方"
            points={months.map((value, month) => ({ key: String(month), value, tick: `${month + 1}月` }))}
            formatAxis={formatAxisMoney}
            selected={selected}
            onSelect={setSelected}
          />
        </>
      )}
      <DataTable
        flow
        headings={['持股', '股數', '近 1 年每股', '次數', '估算全年（台幣）', '殖利率', '占成本']}
        rows={rows.map((row) => ({
          key: row.code,
          cells: [
            nameOf(row.code),
            formatShares(row.shares),
            `${formatPrice(row.perShare)} ${unitOf(row.code)}`,
            `${row.count} 次`,
            formatAmount(row.amount),
            formatPercent(row.yield),
            row.yieldOnCost === null ? '—' : formatPercent(row.yieldOnCost),
          ],
        }))}
      />
    </>
  )
}
