import { useMemo, useState } from 'react'
import { portfolioTopic } from '../lib/aiTopics.ts'
import { SLOT_COLORS } from '../lib/colors.ts'
import { monthsBefore } from '../lib/dates.ts'
import { stockOf, useUsNames, type Directory } from '../lib/directory.ts'
import {
  directionOf,
  formatAmount,
  formatAxisNumber,
  formatGrowth,
  formatAxisMoney,
  formatPercent,
  formatPrice,
  formatShares,
  formatSigned,
  formatSignedAmount,
} from '../lib/format.ts'
import { CURRENCY_NAMES, CURRENCY_UNITS, isUsCode } from '../lib/markets.ts'
import { totalCloseOf } from '../lib/performance.ts'
import {
  findProblem,
  sortTrades,
  TRADE_NAMES,
  type Holding,
  type Portfolio,
  type Trade,
} from '../lib/portfolio.ts'
import { buildHistory } from '../lib/portfolioHistory.ts'
import { suggestTrades } from '../lib/portfolioSuggestions.ts'
import { changeTrades, newId } from '../lib/portfolioStore.ts'
import { routeTo } from '../lib/route.ts'
import { settings, updateSettings } from '../lib/settings.ts'
import { useStore } from '../lib/storage.ts'
import { showToast } from '../lib/toast.ts'
import { usePortfolio, type PortfolioSummary } from '../lib/usePortfolio.ts'
import { AssistantSlot } from './AssistantSlot.tsx'
import { ChoiceButtons } from './ChoiceButtons.tsx'
import { DataTable } from './DataTable.tsx'
import { LineChart, type LineSeries } from './LineChart.tsx'
import { PortfolioAnalysis } from './PortfolioAnalysis.tsx'
import { PortfolioMenu } from './PortfolioMenu.tsx'
import { Readout } from './Readout.tsx'
import { Stats } from './Stats.tsx'
import { TradeDialog } from './TradeDialog.tsx'

const RANGES = [
  { label: '1 月', value: 1 },
  { label: '3 月', value: 3 },
  { label: '6 月', value: 6 },
  { label: '1 年', value: 12 },
  { label: '3 年', value: 36 },
  { label: '全部', value: 0 },
]
const BENCHMARKS = [
  { value: '0050' as const, label: '0050' },
  { value: 'VOO' as const, label: 'S&P 500' },
]

interface Props {
  portfolio: Portfolio
  directory: Directory
  asking: boolean
  onCloseAssistant: () => void
}

/** undefined 是沒有打開，null 是新增 */
type Editing = Trade | null | undefined

export function PortfolioPage({ portfolio, directory, asking, onCloseAssistant }: Props) {
  const { benchmark, portfolioCurrency } = useStore(settings)
  const summary = usePortfolio(portfolio, [benchmark])
  useUsNames(summary.positions.map(({ code }) => code), directory)
  const [editing, setEditing] = useState<Editing>(undefined)
  const [tab, setTab] = useState<'holdings' | 'analysis' | 'trades'>('holdings')
  const { total, rates, holdings } = summary
  const isEmpty = portfolio.trades.length === 0
  const inTwd = portfolioCurrency === 'twd'
  const before = total.value - total.change
  const topic = useMemo(
    () =>
      portfolioTopic({
        name: portfolio.name,
        date: holdings.reduce((latest, { market }) => (market.date > latest ? market.date : latest), ''),
        rate: rates.latest?.rate,
        total,
        holdings,
        nameOf: (code) => stockOf(directory, code).name,
      }),
    [portfolio.name, holdings, total, rates, directory],
  )

  return (
    <>
      <main className="stage">
        <div className="quote">
          <h1>{portfolio.name}</h1>
          {!isEmpty && (
            <>
              <strong>{summary.loading && holdings.length === 0 ? '…' : formatAmount(total.value)}</strong>
              {before > 0 && (
                <span className={`pill ${directionOf(Math.round(total.change))}`}>
                  單日 {formatSignedAmount(total.change)}（{formatGrowth((total.change / before) * 100)}）
                </span>
              )}
              <span className="muted">
                新台幣{rates.latest && `，1 美元 = ${formatPrice(rates.latest.rate)}`}
              </span>
            </>
          )}
          <div className="actions">
            <button type="button" className="button primary" onClick={() => setEditing(null)}>
              ＋ 記錄交易
            </button>
            <PortfolioMenu portfolio={portfolio} directory={directory} />
          </div>
        </div>

        <div className="view">
          <div className="window">
            {isEmpty ? (
              <div className="message">
                <p>還沒有交易。記錄第一筆買進後，就能看到市值和損益。</p>
                <button type="button" className="button primary" onClick={() => setEditing(null)}>
                  ＋ 記錄交易
                </button>
              </div>
            ) : (
              <>
                <Problems summary={summary} directory={directory} />
                <Suggestions portfolio={portfolio} summary={summary} directory={directory} />
                <Overview summary={summary} inTwd={inTwd} />
                <GrowthChart portfolio={portfolio} summary={summary} />
                <div className="window-head">
                  <ChoiceButtons
                    label="下方的表格"
                    options={[
                      { value: 'holdings', label: '持股' },
                      { value: 'analysis', label: '分析' },
                      { value: 'trades', label: `交易紀錄（${portfolio.trades.length}）` },
                    ]}
                    value={tab}
                    onChange={setTab}
                  />
                  <ChoiceButtons
                    label="金額單位"
                    options={[
                      { value: 'twd', label: '台幣合計' },
                      { value: 'native', label: '各自幣別' },
                    ]}
                    value={portfolioCurrency}
                    onChange={(value) => updateSettings({ portfolioCurrency: value })}
                  />
                </div>
                {tab === 'holdings' ? (
                  <Holdings summary={summary} directory={directory} inTwd={inTwd} />
                ) : tab === 'analysis' ? (
                  <PortfolioAnalysis summary={summary} directory={directory} />
                ) : (
                  <Trades portfolio={portfolio} directory={directory} onEdit={setEditing} />
                )}
                <p className="muted note">
                  平均成本用移動平均法計算，包含買進手續費。未實現損益沒有扣除將來賣出的費用。
                  年化報酬率是 XIRR，包含股利和已實現損益，未滿 1 個月不計算。匯率影響已經包含在損益裡。
                </p>
              </>
            )}
          </div>
        </div>
        {editing !== undefined && (
          <TradeDialog
            portfolio={portfolio}
            directory={directory}
            trade={editing ?? undefined}
            onClose={() => setEditing(undefined)}
          />
        )}
      </main>
      <AssistantSlot topic={topic} open={asking} onClose={onCloseAssistant} />
    </>
  )
}

function Problems({ summary, directory }: { summary: PortfolioSummary; directory: Directory }) {
  if (summary.loading || summary.missing.length === 0) return null
  const names = summary.missing.map((code) => stockOf(directory, code).name).join('、')
  return (
    <p className="notice" role="status">
      {names} 還沒有最新股價，總計沒有包含。
      <button type="button" onClick={summary.series.retry}>
        重新載入
      </button>
    </p>
  )
}

/** 持股期間的分割和配息，還沒記錄的話可以一次補上 */
function Suggestions({ portfolio, summary, directory }: {
  portfolio: Portfolio
  summary: PortfolioSummary
  directory: Directory
}) {
  const { series, rates } = summary
  const suggestions = useMemo(() => {
    const events = new Map(
      [...series.data].map(([code, { dividends, splits }]) => [code, { dividends, splits }]),
    )
    return suggestTrades(portfolio.trades, events, rates.on, newId)
  }, [portfolio.trades, series.data, rates])
  if (suggestions.length === 0) return null

  function add(trades: Trade[]) {
    const before = portfolio.trades
    changeTrades(portfolio.id, (current) => [...current, ...trades])
    showToast(`已加入 ${trades.length} 筆。`, () => changeTrades(portfolio.id, () => before))
  }

  const splits = [
    ...new Set(
      suggestions.filter(({ kind }) => kind === 'split').map(({ code }) => stockOf(directory, code).name),
    ),
  ]
  return (
    <details className={splits.length > 0 ? 'suggestions-box warning' : 'suggestions-box'}>
      <summary>
        持股期間有 {suggestions.length} 筆除權息或分割還沒記錄
        {splits.length > 0 && `。${splits.join('、')}分割過，加入之前股數和損益不正確`}
      </summary>
      <p className="muted">
        依除權息紀錄和當時的股數推算。現金股利是稅前金額，日期是除息日，加入後可以修改。美股先扣 30% 稅。
      </p>
      <ul>
        {suggestions.map((trade) => (
          <li key={trade.id}>
            <span>
              {trade.date} {stockOf(directory, trade.code).name} {TRADE_NAMES[trade.kind]}{' '}
              {describeAmount(trade)}
            </span>
            <button type="button" className="link" onClick={() => add([trade])}>
              加入
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="button" onClick={() => add(suggestions)}>
        全部加入
      </button>
    </details>
  )
}

const unitOf = (code: string) => CURRENCY_UNITS[isUsCode(code) ? 'USD' : 'TWD']

function describeAmount(trade: Trade): string {
  switch (trade.kind) {
    case 'buy':
    case 'sell':
      return `${formatShares(trade.shares)} 股 × ${formatPrice(trade.price)} ${unitOf(trade.code)}`
    case 'cash':
      return `${formatPrice(trade.amount)} ${unitOf(trade.code)}`
    case 'stock':
      return `${formatShares(trade.shares)} 股`
    case 'split':
      return `1 股變 ${formatShares(trade.ratio)} 股`
  }
}

function Overview({ summary: { total, holdings, positions }, inTwd }: {
  summary: PortfolioSummary
  inTwd: boolean
}) {
  const signed = (label: string, value: number) => ({
    label,
    value: formatSignedAmount(value),
    tone: directionOf(Math.round(value)),
  })
  if (!inTwd) {
    const groups = (['TWD', 'USD'] as const).flatMap((currency) => {
      const own = positions.filter((item) => item.currency === currency)
      if (own.length === 0) return []
      const current = holdings.filter((item) => item.currency === currency)
      const sum = (items: Holding[], valueOf: (item: Holding) => number) =>
        items.reduce((amount, item) => amount + valueOf(item), 0)
      return [
        {
          currency,
          value: sum(current, (item) => item.value),
          cost: sum(current, (item) => item.cost),
          realized: own.reduce((amount, item) => amount + item.realized, 0),
          dividends: own.reduce((amount, item) => amount + item.dividends, 0),
        },
      ]
    })
    return groups.map(({ currency, value, cost, realized, dividends }) => {
      const digits = currency === 'TWD' ? formatAmount : formatPrice
      const change = currency === 'TWD' ? formatSignedAmount : formatSigned
      const gain = value - cost
      return (
        <Stats
          key={currency}
          items={[
            { label: `市值（${CURRENCY_NAMES[currency]}）`, value: digits(value) },
            { label: '投入成本', value: digits(cost) },
            { label: '未實現損益', value: change(gain), tone: directionOf(gain) },
            {
              label: '報酬率',
              value: formatGrowth(cost > 0 ? (gain / cost) * 100 : null),
              tone: directionOf(gain),
            },
            { label: '已實現損益', value: change(realized), tone: directionOf(realized) },
            { label: '已領股利', value: digits(dividends) },
          ]}
        />
      )
    })
  }
  const hasUs = positions.some(({ currency }) => currency === 'USD')
  return (
    <Stats
      items={[
        { label: '投入成本', value: formatAmount(total.cost) },
        signed('未實現損益', total.unrealized),
        {
          label: '報酬率',
          value: formatGrowth(total.cost > 0 ? (total.unrealized / total.cost) * 100 : null),
          tone: directionOf(total.unrealized),
        },
        signed('已實現損益', total.realized),
        { label: '已領股利', value: formatAmount(total.dividends) },
        { label: '年化報酬率', value: formatGrowth(total.xirr), tone: directionOf(total.xirr) },
        ...(hasUs ? [signed('匯率影響', total.fx)] : []),
      ]}
    />
  )
}

function GrowthChart({ portfolio, summary }: { portfolio: Portfolio; summary: PortfolioSummary }) {
  const { portfolioMonths: months, portfolioChart: kind, benchmark } = useStore(settings)
  const [selected, setSelected] = useState<number | null>(null)
  const { series, rates, loading, missing } = summary

  const history = useMemo(() => {
    if (loading) return []
    const prices = new Map([...series.data].map(([code, { prices }]) => [code, prices]))
    return buildHistory(portfolio.trades, prices, rates.points)
  }, [portfolio.trades, series.data, rates.points, loading])

  const { dates, lines } = useMemo(() => {
    const latest = history.at(-1)?.date
    const shown =
      latest && months > 0
        ? history.filter(({ date }) => date >= monthsBefore(latest, months))
        : history
    const dates = shown.map(({ date }) => date)
    const own = { key: 'own', color: SLOT_COLORS[0]! }
    if (kind === 'value') {
      const lines: LineSeries[] = [{ ...own, name: '市值', values: shown.map(({ value }) => value) }]
      return { dates, lines }
    }
    const base = 1 + (shown[0]?.growth ?? 0) / 100
    const growth = shown.map((point) => ((1 + point.growth / 100) / base - 1) * 100)

    // 比較對象也換成台幣，並把配息算進去
    const isUs = isUsCode(benchmark)
    let index = -1
    const rows = series.data.get(benchmark)?.prices ?? []
    const closes = dates.map((date) => {
      while (index + 1 < rows.length && rows[index + 1]!.date <= date) index += 1
      const rate = isUs ? rates.on(date) : 1
      return rows[index] && rate ? totalCloseOf(rows[index]!) * rate : null
    })
    const first = closes.find((value) => value !== null)
    const lines: LineSeries[] = [
      { ...own, name: '投資組合', values: growth },
      {
        key: benchmark,
        name: benchmark === 'VOO' ? 'S&P 500' : benchmark,
        color: SLOT_COLORS[1]!,
        values: closes.map((value) => (value === null || !first ? null : (value / first - 1) * 100)),
      },
    ]
    return { dates, lines }
  }, [history, months, kind, benchmark, series.data, rates])

  const index = selected !== null && selected < dates.length ? selected : dates.length - 1
  const format = (value: number | null | undefined) =>
    kind === 'value' ? (value == null ? '—' : formatAmount(value)) : formatGrowth(value ?? null)

  return (
    <>
      <div className="window-head">
        <ChoiceButtons
          label="顯示範圍"
          options={RANGES}
          value={months}
          onChange={(value) => updateSettings({ portfolioMonths: value })}
        />
        <div className="tools">
          <ChoiceButtons
            label="走勢圖內容"
            options={[
              { value: 'growth', label: '報酬率' },
              { value: 'value', label: '市值' },
            ]}
            value={kind}
            onChange={(value) => updateSettings({ portfolioChart: value })}
          />
          {kind === 'growth' && (
            <ChoiceButtons
              label="比較對象"
              options={BENCHMARKS}
              value={benchmark}
              onChange={(value) => updateSettings({ benchmark: value })}
            />
          )}
        </div>
      </div>
      {dates.length < 2 ? (
        <p className="message">
          {loading ? '正在載入走勢…' : '第一筆交易之後還沒有足夠的股價，畫不出走勢。'}
        </p>
      ) : (
        <>
          <Readout
            items={[
              { value: dates[index]! },
              ...lines.map(({ name, color, values }) => ({ label: name, color, value: format(values[index]) })),
            ]}
          />
          <LineChart
            label={`${portfolio.name}的${kind === 'growth' ? '累計報酬率' : '台幣市值'}走勢`}
            dates={dates}
            series={lines}
            formatAxis={kind === 'growth' ? (value) => `${formatAxisNumber(value)}%` : formatAxisMoney}
            selected={selected}
            onSelect={setSelected}
          />
          {kind === 'growth' && (
            <p className="muted note">
              報酬率以台幣計算，包含股利，已排除加碼和賣出造成的市值變化。
              {missing.length > 0 && '缺少股價的持股沒有計入。'}
            </p>
          )}
        </>
      )}
    </>
  )
}

function Holdings({ summary, directory, inTwd }: {
  summary: PortfolioSummary
  directory: Directory
  inTwd: boolean
}) {
  const { holdings, total, loading } = summary
  if (holdings.length === 0) {
    return <p className="message">{loading ? '正在載入股價…' : '目前沒有持股。'}</p>
  }
  return (
    <DataTable
      flow
      headings={[
        '持股',
        '股數',
        '平均成本',
        '現價',
        inTwd ? '市值（台幣）' : '市值',
        inTwd ? '損益（台幣）' : '損益',
        '報酬率',
        '占比',
      ]}
      rows={holdings.map((item) => {
        const { code, shares, cost, market, currency } = item
        const gain = inTwd ? item.unrealizedTwd : item.unrealized
        const base = inTwd ? item.costTwd : cost
        const share = total.value > 0 ? (item.valueTwd / total.value) * 100 : 0
        const whole = inTwd || currency === 'TWD'
        return {
          key: code,
          cells: [
            <>
              <a href={routeTo(code, 'overview', 'portfolio')}>{stockOf(directory, code).name}</a>{' '}
              <span className="muted">{code}</span>
            </>,
            formatShares(shares),
            formatPrice(cost / shares),
            formatPrice(market.price),
            whole ? formatAmount(inTwd ? item.valueTwd : item.value) : `${formatPrice(item.value)} 美元`,
            <span className={directionOf(gain)}>
              {whole ? formatSignedAmount(gain) : formatSigned(gain)}
            </span>,
            <span className={directionOf(gain)}>{formatGrowth(base > 0 ? (gain / base) * 100 : null)}</span>,
            <span className="share">
              <span style={{ width: `${share}%` }} />
              {formatPercent(share)}
            </span>,
          ],
        }
      })}
    />
  )
}

function Trades({ portfolio, directory, onEdit }: {
  portfolio: Portfolio
  directory: Directory
  onEdit: (trade: Trade) => void
}) {
  function remove(trade: Trade) {
    const before = portfolio.trades
    const rest = before.filter(({ id }) => id !== trade.id)
    // 例如刪掉買進後，之後的賣出就沒有股數可以賣
    const problem = findProblem(rest)
    if (problem) return showToast(`不能刪除這筆交易：${problem}`)
    changeTrades(portfolio.id, () => rest)
    showToast('已刪除交易。', () => changeTrades(portfolio.id, () => before))
  }
  return (
    <DataTable
      flow
      headings={['日期', '股票', '種類', '內容', '手續費和稅', '備註', '']}
      rows={sortTrades(portfolio.trades)
        .reverse()
        .map((trade) => ({
          key: trade.id,
          cells: [
            trade.date,
            `${stockOf(directory, trade.code).name} ${trade.code}`,
            TRADE_NAMES[trade.kind],
            describeAmount(trade),
            trade.kind === 'buy' || trade.kind === 'sell'
              ? formatPrice(trade.fee + trade.tax)
              : trade.kind === 'cash'
                ? formatPrice(trade.tax)
                : '—',
            trade.note ?? '',
            <span className="row-actions">
              <button type="button" className="link" onClick={() => onEdit(trade)}>
                修改
              </button>
              <button type="button" className="link" onClick={() => remove(trade)}>
                刪除
              </button>
            </span>,
          ],
        }))}
    />
  )
}
