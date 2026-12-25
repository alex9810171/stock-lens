import { lazy, Suspense, useMemo, useState } from 'react'
import { BAR_NAMES, BAR_SIZES, barIndexOf, toBars } from '../lib/bars.ts'
import { AVERAGES } from '../lib/colors.ts'
import { monthsBefore, periodLabel } from '../lib/dates.ts'
import { dividendsBetween, type DividendRecord } from '../lib/dividends.ts'
import {
  directionOf,
  formatChange,
  formatGrowth,
  formatPercent,
  formatPrice,
  formatVolume,
} from '../lib/format.ts'
import { trailingEps } from '../lib/fundamentals.ts'
import { HISTORY_MONTHS } from '../lib/history.ts'
import { bollinger, macd, rsi, stochastic } from '../lib/indicators.ts'
import { lotSizeOf, unitOf } from '../lib/markets.ts'
import { inCurrentShares, maxDrawdown, periodStart, returnSince } from '../lib/performance.ts'
import {
  changePercent,
  movingAverage,
  toAdjusted,
  yearRange,
  type DailyPrice,
} from '../lib/prices.ts'
import {
  settings,
  updateSettings,
  type IndicatorId,
  type Settings,
} from '../lib/settings.ts'
import { useStore } from '../lib/storage.ts'
import { useChartTheme } from '../lib/theme.ts'
import type { Stock } from '../lib/stocks.ts'
import { describe, type StockSources } from '../lib/useStock.ts'
import { ChoiceButtons } from './ChoiceButtons.tsx'
import { DataTable } from './DataTable.tsx'
import { LoadedData } from './LoadedData.tsx'
import { Menu, MenuCheck } from './Menu.tsx'
import type { ChartLine, ChartPane } from './PriceChart.tsx'
import { Readout, type ReadoutItem } from './Readout.tsx'
import { SectionFrame } from './SectionFrame.tsx'
import { Stats } from './Stats.tsx'
import { ToggleButton } from './ToggleButton.tsx'

// 圖表程式比較大，看走勢圖時才載入
const PriceChart = lazy(() =>
  import('./PriceChart.tsx').then((module) => ({ default: module.PriceChart })),
)

const RANGES = [
  { label: '1月', value: 1 },
  { label: '3月', value: 3 },
  { label: '6月', value: 6 },
  { label: '1年', value: 12 },
  { label: '3年', value: 36 },
  { label: '10年', value: 120 },
  { label: '全部', value: HISTORY_MONTHS.prices },
]

const INDICATOR_LABELS: Record<IndicatorId, string> = {
  kd: 'KD（9, 3, 3）',
  macd: 'MACD（12, 26, 9）',
  rsi: 'RSI（14）',
}

const TABLE_DAYS = 60
const NO_DIVIDENDS: DividendRecord[] = []
const FIRST = 'var(--average-1)'
const SECOND = 'var(--average-2)'
const BAND = 'var(--band)'

interface Props {
  stock: Stock
  sources: StockSources
}

export function PriceSection(props: Props) {
  return (
    <LoadedData
      source={props.sources.prices}
      name="股價"
      emptyText="這檔股票沒有可用的股價資料。"
    >
      {(prices) => <Details {...props} prices={prices} />}
    </LoadedData>
  )
}

/** 主圖下方的指標，以及游標所在位置的讀數 */
function buildIndicators(ids: IndicatorId[], bars: ReturnType<typeof toBars>) {
  const closes = bars.map(({ close }) => close)
  return ids.map((id): { pane: ChartPane; read: (index: number) => ReadoutItem[] } => {
    if (id === 'kd') {
      const { k, d } = stochastic(bars)
      return {
        pane: {
          lines: [
            { color: FIRST, values: k },
            { color: SECOND, values: d },
          ],
          range: [0, 100],
        },
        read: (index) => [
          { label: 'K', value: formatPrice(k[index]), color: FIRST },
          { label: 'D', value: formatPrice(d[index]), color: SECOND },
        ],
      }
    }
    if (id === 'macd') {
      const { dif, signal, histogram } = macd(closes)
      return {
        pane: {
          lines: [
            { color: FIRST, values: dif },
            { color: SECOND, values: signal },
          ],
          histogram,
        },
        read: (index) => [
          { label: 'DIF', value: formatPrice(dif[index]), color: FIRST },
          { label: 'MACD', value: formatPrice(signal[index]), color: SECOND },
          { label: '柱狀', value: formatPrice(histogram[index]) },
        ],
      }
    }
    const values = rsi(closes)
    return {
      pane: { lines: [{ color: FIRST, values }], range: [0, 100] },
      read: (index) => [{ label: 'RSI', value: formatPrice(values[index]), color: FIRST }],
    }
  })
}

function Details({ stock, sources, prices: original }: Props & { prices: DailyPrice[] }) {
  const options = useStore(settings)
  const theme = useChartTheme()
  const { months, barSize, adjusted } = options
  const [hovered, setHovered] = useState<number | null>(null)
  const unit = unitOf(stock.code)
  const lotSize = lotSizeOf(stock.code)

  const hasAdjusted = original.at(-1)?.adjClose !== undefined
  const useAdjusted = adjusted && hasAdjusted
  const prices = useMemo(
    () => (useAdjusted ? toAdjusted(original) : original),
    [original, useAdjusted],
  )
  const bars = useMemo(() => toBars(prices, barSize), [prices, barSize])

  const { averages, bands, lines } = useMemo(() => {
    const closes = bars.map(({ close }) => close)
    const averages = AVERAGES.map((line) => ({ ...line, values: movingAverage(closes, line.period) }))
    const bands = options.bollinger ? bollinger(closes) : null
    const lines: ChartLine[] = [
      ...(bands
        ? [
            { color: BAND, values: bands.upper, thin: true },
            { color: BAND, values: bands.lower, thin: true },
          ]
        : []),
      ...averages,
    ]
    return { averages, bands, lines }
  }, [bars, options.bollinger])

  const indicatorKey = options.indicators.join()
  const indicators = useMemo(() => buildIndicators(options.indicators, bars), [bars, indicatorKey])
  const panes = useMemo(() => indicators.map(({ pane }) => pane), [indicators])

  const { state: dividendState } = sources.dividends
  // 沒有資料時要用同一個空陣列，否則每次移動游標都會重建整張圖
  const dividends = dividendState.status === 'ready' ? dividendState.data : NO_DIVIDENDS
  const marks = useMemo(
    () =>
      options.dividends
        ? dividends.flatMap(({ date, kind, value }) => {
            const index = barIndexOf(bars, date)
            return index < 0 ? [] : [{ index, text: `${kind} ${formatPrice(value)}` }]
          })
        : [],
    [dividends, bars, options.dividends],
  )

  const latest = original.at(-1)!
  const index = hovered !== null && bars[hovered] ? hovered : bars.length - 1
  const shown = bars[index]!
  const rangeStart = monthsBefore(latest.date, months)
  const firstVisible = Math.max(0, bars.findIndex((bar) => bar.date >= rangeStart))
  const barName = BAR_NAMES[barSize]
  // 興櫃期間沒有開盤價
  const listedOn = prices.find((price) => !price.isEmerging)?.date ?? ''
  const isEmerging = (date: string) => date < listedOn
  const paid = dividends.filter(({ date }) => date >= shown.from && date <= shown.date)

  return (
    <SectionFrame
      label="股價走勢"
      lead={
        <ChoiceButtons
          label="顯示範圍"
          options={RANGES}
          value={months}
          onChange={(value) => updateSettings({ months: value })}
        />
      }
      tools={
        <>
          {(stock.market === 'us' || dividends.length > 0) && (
            <ToggleButton
              title="在除權息日標線"
              pressed={options.dividends}
              onChange={(value) => updateSettings({ dividends: value })}
            >
              配息
            </ToggleButton>
          )}
          <ChoiceButtons
            label="K 線週期"
            options={BAR_SIZES}
            value={barSize}
            onChange={(value) => updateSettings({ barSize: value })}
          />
          <DisplayMenu options={options} hasAdjusted={hasAdjusted} />
        </>
      }
      chart={
        <>
          <Readout
            items={[
              { value: shown.date },
              { label: '開', value: isEmerging(shown.date) ? '—' : formatPrice(shown.open) },
              { label: '高', value: formatPrice(shown.high) },
              { label: '低', value: formatPrice(shown.low) },
              { label: '收', value: formatPrice(shown.close) },
              { label: '量', value: formatVolume(shown.volume, lotSize) },
              ...averages.map(({ period, color, values }) => ({
                label: `${period} ${barName}均線`,
                value: formatPrice(values[index]),
                color,
              })),
              ...(bands
                ? [
                    { label: '布林上緣', value: formatPrice(bands.upper[index]), color: BAND },
                    { label: '下緣', value: formatPrice(bands.lower[index]) },
                  ]
                : []),
              ...indicators.flatMap(({ read }) => read(index)),
              ...(options.dividends
                ? paid.map(({ kind, value }) => ({
                    label: `除${kind}`,
                    value: `${formatPrice(value)} ${unit}`,
                  }))
                : []),
            ]}
          />
          <Suspense fallback={<div className="chart" />}>
            <PriceChart
              label={`${stock.name}（${stock.code}）${barName} K 線、均線與成交量，數值可切換到表格查看`}
              bars={bars}
              lines={lines}
              marks={marks}
              panes={panes}
              lotSize={lotSize}
              firstVisible={firstVisible}
              onHover={setHovered}
              theme={theme}
            />
          </Suspense>
          <PriceStats stock={stock} sources={sources} prices={original} />
        </>
      }
      table={() => (
        <DataTable
          headings={['日期', '開盤', '最高', '最低', '收盤', '漲跌', '成交量']}
          rows={original
            .slice(-TABLE_DAYS)
            .reverse()
            .map((price) => ({
              key: price.date,
              cells: [
                price.date,
                price.isEmerging ? '—' : formatPrice(price.open),
                formatPrice(price.high),
                formatPrice(price.low),
                formatPrice(price.close),
                <span className={directionOf(price.change)}>
                  {price.change === null ? '—' : formatChange(price.change, changePercent(price))}
                </span>,
                formatVolume(price.volume, lotSize),
              ],
            }))}
        />
      )}
      note={
        <>
          {noteOf(stock, useAdjusted ? prices[0]!.date : null)}
          {bars[firstVisible]!.from < listedOn &&
            `${listedOn} 以前是興櫃，沒有開盤價，K 線只畫出高低價和收盤價。`}
          {options.dividends && describeDividends(dividends, original, rangeStart, stock)}
        </>
      }
    />
  )
}

/** adjustedFrom 是還原價的第一天，顯示原價時是 null */
function noteOf({ market }: Stock, adjustedFrom: string | null): string {
  const candle = '空心是收漲，實心是收跌（與開盤相比）。'
  if (adjustedFrom) {
    return `${candle}目前是還原價，已把過去的配息和分割算進去，和當時的成交價不同。紀錄從 ${adjustedFrom} 起才完整，更早的不列出。`
  }
  return market === 'us'
    ? `${candle}日期是美東時間。股價已依分割調整，配息沒有還原。`
    : `${candle}股價未還原，除權息或分割時會跳空。`
}

/** 這段期間的除權息。同一天除權又除息的金額包含配股，不加進現金合計 */
function describeDividends(
  dividends: DividendRecord[],
  prices: DailyPrice[],
  start: string,
  { code, market }: Stock,
): string {
  const shown = dividendsBetween(dividends, start, prices.at(-1)!.date)
  if (shown.length === 0) return ''
  const cash = inCurrentShares(shown, prices).filter(({ kind }) => kind === '息')
  const total = cash.reduce((sum, { value }) => sum + value, 0)
  const others = shown.length - cash.length
  const isSplit = cash.some(({ value }, index) => value !== shown.filter(({ kind }) => kind === '息')[index]!.value)
  return [
    '虛線是除權息日。',
    cash.length > 0 &&
      `這段期間除息 ${cash.length} 次，合計 ${formatPrice(total)} ${unitOf(code)}${
        market === 'us' ? '，由還原價推算，是近似值' : isSplit ? '（已換算成分割後的股數）' : ''
      }。`,
    others > 0 && `另有除權或權息 ${others} 次。`,
  ]
    .filter(Boolean)
    .join('')
}

/** 比較少用的顯示項目 */
function DisplayMenu({ options, hasAdjusted }: { options: Settings; hasAdjusted: boolean }) {
  return (
    <Menu label="指標 ▾" title="技術指標和顯示方式">
      {(Object.keys(INDICATOR_LABELS) as IndicatorId[]).map((id) => (
        <MenuCheck
          key={id}
          label={INDICATOR_LABELS[id]}
          checked={options.indicators.includes(id)}
          onChange={(checked) =>
            updateSettings({
              indicators: checked
                ? [...options.indicators, id]
                : options.indicators.filter((item) => item !== id),
            })
          }
        />
      ))}
      <MenuCheck
        label="布林通道（20, 2）"
        checked={options.bollinger}
        onChange={(bollinger) => updateSettings({ bollinger })}
      />
      <hr />
      <MenuCheck
        label={hasAdjusted ? '還原價' : '還原價（沒有資料）'}
        checked={options.adjusted && hasAdjusted}
        disabled={!hasAdjusted}
        onChange={(adjusted) => updateSettings({ adjusted })}
      />
    </Menu>
  )
}

/** 圖表下方的重點數字。公司看估值，ETF 和美股看區間報酬 */
function PriceStats({ stock, sources, prices }: Props & { prices: DailyPrice[] }) {
  const latest = prices.at(-1)!
  const { highest, lowest } = yearRange(prices)
  const year = periodLabel(prices[0]!.date, latest.date, 12)
  const range = [
    { label: `${year}最高`, value: formatPrice(highest.high) },
    { label: `${year}最低`, value: formatPrice(lowest.low) },
  ]
  if (stock.market === 'us' || stock.kind === 'etf') {
    const growth = (['3m', '1y'] as const).map((period) =>
      returnSince(prices, periodStart(latest.date, period), false),
    )
    return (
      <Stats
        items={[
          ...range,
          { label: '近 3 個月', value: formatGrowth(growth[0]!), tone: directionOf(growth[0]!) },
          { label: '近 1 年', value: formatGrowth(growth[1]!), tone: directionOf(growth[1]!) },
          {
            label: `${year}最大回落`,
            value: formatGrowth(maxDrawdown(prices, periodStart(latest.date, '1y'))),
          },
        ]}
      />
    )
  }
  return (
    <Stats
      items={[
        ...range,
        {
          label: '本益比',
          value: describe(sources.valuations, (_, { per }) => formatPrice(per)),
        },
        {
          label: '股價淨值比',
          value: describe(sources.valuations, (_, { pbr }) => formatPrice(pbr)),
        },
        {
          label: '殖利率',
          value: describe(sources.valuations, (_, row) => formatPercent(row.dividendYield)),
        },
        {
          label: '近四季 EPS',
          value: describe(sources.eps, (rows) => formatPrice(trailingEps(rows, rows.length - 1))),
        },
      ]}
    />
  )
}
