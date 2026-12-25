import { useMemo, useState } from 'react'
import { SLOT_COLORS } from '../lib/colors.ts'
import { monthsBefore, todayInTaipei } from '../lib/dates.ts'
import { stockOf, type Directory } from '../lib/directory.ts'
import { directionOf, formatAmount, formatGrowth, formatAxisMoney } from '../lib/format.ts'
import { isUsCode } from '../lib/markets.ts'
import { simulate, type PlanItem } from '../lib/recurring.ts'
import { settings, updateSettings } from '../lib/settings.ts'
import { portfolioStore } from '../lib/portfolioStore.ts'
import { useStore } from '../lib/storage.ts'
import { usePortfolio } from '../lib/usePortfolio.ts'
import { useRates } from '../lib/useRates.ts'
import { useSeries } from '../lib/useSeries.ts'
import type { Portfolio } from '../lib/portfolio.ts'
import { ChoiceButtons } from './ChoiceButtons.tsx'
import { DataTable } from './DataTable.tsx'
import { LineChart, type LineSeries } from './LineChart.tsx'
import { Readout } from './Readout.tsx'
import { Stats } from './Stats.tsx'
import { StockSearch } from './StockSearch.tsx'

/** 定期定額試算：選一檔或一個投資組合，用過去的資料計算 */
export function RecurringPage({ directory }: { directory: Directory }) {
  const { portfolios } = useStore(portfolioStore)
  const { planTarget } = useStore(settings)
  const usable = portfolios.filter(({ trades }) => trades.length > 0)
  const portfolio = usable.find(({ id }) => planTarget === `portfolio:${id}`)
  const code = portfolio ? null : planTarget.startsWith('portfolio:') ? '0050' : planTarget

  return (
    <main className="stage">
      <div className="quote">
        <h1>定期定額試算</h1>
        <span className="muted">用過去的收盤價計算，不是預測</span>
        <div className="actions">
          <a className="button" href="#">
            ← 回到首頁
          </a>
        </div>
      </div>
      <div className="view">
        <div className="window">
          <div className="plan-target">
            <StockSearch
              directory={directory}
              label="選擇要試算的股票"
              placeholder="換一檔股票或 ETF"
              onSelect={(selected) => updateSettings({ planTarget: selected })}
            />
            {usable.map(({ id, name }) => (
              <button
                key={id}
                type="button"
                className="button toggle"
                aria-pressed={id === portfolio?.id}
                onClick={() => updateSettings({ planTarget: `portfolio:${id}` })}
              >
                投資組合「{name}」
              </button>
            ))}
          </div>
          {portfolio ? (
            <PortfolioPlan key={portfolio.id} portfolio={portfolio} directory={directory} />
          ) : (
            <Plan
              key={code}
              title={`${stockOf(directory, code!).name}（${code}）`}
              targets={[{ code: code!, weight: 1 }]}
              directory={directory}
            />
          )}
        </div>
      </div>
    </main>
  )
}

/** 依目前市值的占比分配每月金額 */
function PortfolioPlan({ portfolio, directory }: { portfolio: Portfolio; directory: Directory }) {
  const { holdings, total, loading, missing } = usePortfolio(portfolio)
  const targets = useMemo(
    () => holdings.map(({ code, valueTwd }) => ({ code, weight: valueTwd / total.value })),
    [holdings, total.value],
  )
  if (loading) return <p className="message">正在載入投資組合…</p>
  if (missing.length > 0 || targets.length === 0) {
    return <p className="message">這個投資組合目前沒有可以試算的持股。</p>
  }
  return <Plan title={`投資組合「${portfolio.name}」`} targets={targets} directory={directory} />
}

const YEARS = [
  { value: 12, label: '1年前' },
  { value: 36, label: '3年前' },
  { value: 60, label: '5年前' },
  { value: 120, label: '10年前' },
]

function Plan({ title, targets, directory }: {
  title: string
  targets: { code: string; weight: number }[]
  directory: Directory
}) {
  const { planMonthly, planStart } = useStore(settings)
  const [selected, setSelected] = useState<number | null>(null)
  const today = todayInTaipei()
  const start = planStart || monthsBefore(today, 60)
  const codes = targets.map(({ code }) => code)
  const { data, errors, loading, retry } = useSeries(codes)
  const rates = useRates(codes.some(isUsCode))

  const incomplete = codes.filter((code) => data.get(code)?.incomplete)
  const items = useMemo(
    () =>
      targets.map(({ code, weight }): PlanItem => ({
        code,
        weight,
        prices: data.get(code)?.prices ?? [],
        ...(isUsCode(code) && { rates: rates.points }),
      })),
    [targets, data, rates.points],
  )
  const isReady = !loading && !rates.loading && errors.size === 0 && incomplete.length === 0
  const result = useMemo(
    () => (isReady ? simulate({ monthly: planMonthly, start, items }) : null),
    [isReady, planMonthly, start, items],
  )
  /** 全部標的最早可以試算的日期 */
  const earliest = useMemo(
    () =>
      items.reduce((latest, { prices }) => {
        const first = prices.find(({ adjClose }) => adjClose !== undefined)?.date ?? ''
        return first > latest ? first : latest
      }, ''),
    [items],
  )

  const lines = useMemo((): LineSeries[] => {
    if (!result) return []
    const column = (key: 'value' | 'lumpSum' | 'invested') => result.points.map((point) => point[key])
    return [
      { key: 'value', name: '定期定額', color: SLOT_COLORS[0]!, values: column('value') },
      { key: 'lump', name: '一次投入', color: SLOT_COLORS[1]!, values: column('lumpSum') },
      { key: 'invested', name: '投入金額', color: 'var(--mark)', values: column('invested'), thin: true },
    ]
  }, [result])
  const dates = useMemo(() => result?.points.map(({ date }) => date) ?? [], [result])
  const index = selected !== null && selected < dates.length ? selected : dates.length - 1

  return (
    <>
      <h2>{title}</h2>
      <form className="plan-form" onSubmit={(event) => event.preventDefault()}>
        <label className="field">
          <span>每月投入（台幣）</span>
          <input
            type="number"
            min="1"
            step="1000"
            inputMode="numeric"
            value={planMonthly || ''}
            onChange={(event) => updateSettings({ planMonthly: Number(event.target.value) })}
          />
        </label>
        <label className="field">
          <span>開始日期，之後每月同一天投入</span>
          <input
            type="date"
            max={today}
            value={start}
            onChange={(event) => updateSettings({ planStart: event.target.value })}
          />
        </label>
        <ChoiceButtons
          label="快速選擇開始日期"
          options={YEARS}
          value={YEARS.find(({ value }) => monthsBefore(today, value) === start)?.value ?? 0}
          onChange={(months) => updateSettings({ planStart: monthsBefore(today, months) })}
        />
      </form>
      {errors.size + incomplete.length > 0 && !loading ? (
        <div className="message" role="alert">
          <p>{[...errors.values()][0] ?? '除權息紀錄沒有載入，現在不能計算含配息的結果。'}</p>
          <button type="button" className="button" onClick={retry}>
            重新載入
          </button>
        </div>
      ) : !isReady ? (
        <p className="message">正在載入股價…</p>
      ) : !result ? (
        <p className="message">
          {planMonthly > 0
            ? `這段期間的資料不完整，最早可以從 ${earliest || '—'} 開始試算。`
            : '請輸入每月投入的金額。'}
        </p>
      ) : (
        <>
          <Stats
            items={[
              { label: '投入總額', value: formatAmount(result.invested) },
              { label: '含配息市值', value: formatAmount(result.value) },
              {
                label: '總報酬率',
                value: formatGrowth((result.value / result.invested - 1) * 100),
                tone: directionOf(result.value - result.invested),
              },
              { label: '年化報酬率', value: formatGrowth(result.xirr), tone: directionOf(result.xirr) },
              { label: '投入次數', value: `${result.count} 次` },
            ]}
          />
          <Readout
            items={[
              { value: dates[index]! },
              ...lines.map(({ name, color, values }) => ({
                label: name,
                color,
                value: formatAmount(values[index] ?? 0),
              })),
            ]}
          />
          <LineChart
            label="定期定額和一次投入的市值走勢，結果在下方的表格"
            dates={dates}
            series={lines}
            formatAxis={formatAxisMoney}
            selected={selected}
            onSelect={setSelected}
          />
          <DataTable
            flow
            headings={['方式', '投入總額', '最後市值', '報酬率', '年化報酬率']}
            rows={[
              { key: 'plan', name: '定期定額（含配息）', value: result.value, xirr: result.xirr },
              { key: 'price', name: '定期定額（只看股價）', value: result.valueWithoutDividends, xirr: null },
              { key: 'lump', name: '第一天一次投入（含配息）', value: result.lumpSum.value, xirr: result.lumpSum.xirr },
            ].map(({ key, name, value, xirr }) => {
              const growth = (value / result.invested - 1) * 100
              return {
                key,
                cells: [
                  name,
                  formatAmount(result.invested),
                  formatAmount(value),
                  <span className={directionOf(growth)}>{formatGrowth(growth)}</span>,
                  formatGrowth(xirr),
                ],
              }
            })}
          />
          {targets.length > 1 && (
            <p className="muted note">
              每月金額依目前市值的占比分配：
              {targets
                .map(({ code, weight }) => `${stockOf(directory, code).name} ${(weight * 100).toFixed(1)}%`)
                .join('、')}
              。這是用現在的比例回頭計算，不是當時的持股。
            </p>
          )}
          <p className="muted note">
            {dates[0]} 到 {dates.at(-1)}。用當天收盤價買進，股數可以有小數，遇到休市順延到下一個交易日。
            配息在除息日買回同一檔，沒有扣除手續費和稅，實際結果會比較低。美股用投入當天的匯率。過去的結果不代表未來。
          </p>
        </>
      )}
    </>
  )
}
