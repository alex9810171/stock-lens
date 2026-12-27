import { lazy, Suspense, useMemo, useState } from 'react'
import { etfTopic } from '../lib/aiTopics.ts'
import { AVERAGES, SLOT_COLORS } from '../lib/colors.ts'
import type { Directory } from '../lib/directory.ts'
import {
  alignCharts,
  compareEtfs,
  describeEtfs,
  dividendGain,
  ETF_PERIODS,
  paidDividends,
  startOf,
  summarizeEtf,
  type EtfRow,
  type EtfSeries,
} from '../lib/etf.ts'
import { premiumOn, type EtfTable as EtfFactTable } from '../lib/etfFacts.ts'
import { etfOptions, updateEtf } from '../lib/etfStore.ts'
import {
  directionOf,
  formatAxisNumber,
  formatGrowth,
  formatPercent,
  formatPrice,
} from '../lib/format.ts'
import { requestLocalApi } from '../lib/localApi.ts'
import { lotSizeOf, unitOf } from '../lib/markets.ts'
import type { PeriodId } from '../lib/performance.ts'
import { routeTo } from '../lib/route.ts'
import { settings, updateSettings } from '../lib/settings.ts'
import { IS_LOCAL } from '../lib/source.ts'
import { useStore } from '../lib/storage.ts'
import { useChartTheme } from '../lib/theme.ts'
import { ETF_MONTHS, useEtfList } from '../lib/useEtfList.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { useSeries } from '../lib/useSeries.ts'
import { AssistantSlot } from './AssistantSlot.tsx'
import { ChoiceButtons } from './ChoiceButtons.tsx'
import { DataTable } from './DataTable.tsx'
import { LineChart, type LineSeries } from './LineChart.tsx'
import type { ChartGroup } from './PriceChart.tsx'
import { Readout } from './Readout.tsx'
import { ToggleButton } from './ToggleButton.tsx'

const PriceChart = lazy(() =>
  import('./PriceChart.tsx').then((module) => ({ default: module.PriceChart })),
)

const KINDS = [
  { value: 'compare' as const, label: '漲跌比較' },
  { value: 'candles' as const, label: 'K 線圖' },
]

/** 選中的一檔，slot 決定顏色 */
type Selected = EtfSeries & { slot: number }

interface PageProps {
  directory: Directory
  asking: boolean
  onCloseAssistant: () => void
}

export function EtfPage({ directory, asking, onCloseAssistant }: PageProps) {
  const { slots, kind, period } = useStore(etfOptions)
  const { dividends: withDividends } = useStore(settings)
  const list = useEtfList(directory, slots)
  const codes = useMemo(() => list.filter(({ loaded }) => loaded).map(({ code }) => code), [list])
  const { data, errors, loading, retry } = useSeries(codes, ETF_MONTHS)

  const all = useMemo(
    () =>
      list.flatMap(({ code, name }): EtfSeries[] => {
        const series = data.get(code)
        // 缺少除權息或分割紀錄時，報酬和回落都會算錯，所以不列出
        if (!series || series.incomplete || series.prices.length === 0) return []
        return [{ code, name, ...series }]
      }),
    [list, data],
  )
  const incomplete = [...data.values()].filter((series) => series.incomplete).length
  const selected = useMemo(
    () =>
      slots.flatMap((code, slot): Selected[] => {
        const series = all.find((item) => item.code === code)
        return series ? [{ ...series, slot }] : []
      }),
    [all, slots],
  )
  const rows = useMemo(() => all.flatMap((series) => summarizeEtf(series) ?? []), [all])
  const { label: periodLabel, months } = ETF_PERIODS.find(({ id }) => id === period)!
  const start = startOf(selected, months)
  const topic = useMemo(
    () =>
      etfTopic({
        rows,
        selected: selected.map(({ code }) => code),
        period: { id: period, label: periodLabel },
        date: startOf(all, 0),
      }),
    [rows, selected, period, periodLabel, all],
  )

  return (
    <>
      <main className="stage">
        <div className="quote">
          <h1>{IS_LOCAL ? 'ETF 近期表現' : 'ETF 比較'}</h1>
          <div className="actions">
            <ChoiceButtons
              label="圖表種類"
              options={KINDS}
              value={kind}
              onChange={(value) => updateEtf({ kind: value })}
            />
          </div>
        </div>
        <div className="view">
          <div className="window">
            <div className="window-head">
              <ChoiceButtons
                label="期間"
                options={ETF_PERIODS.map(({ id, label }) => ({ value: id, label }))}
                value={period}
                onChange={(value) => updateEtf({ period: value })}
              />
              <div className="tools">
                <span className="muted">
                  {kind === 'candles'
                    ? withDividends && '虛線是除息日'
                    : withDividends
                      ? '實線是股價，虛線是含配息'
                      : '只看股價漲跌'}
                </span>
                <ToggleButton
                  pressed={withDividends}
                  onChange={(value) => updateSettings({ dividends: value })}
                >
                  顯示配息
                </ToggleButton>
              </div>
            </div>
            {selected.length === 0 ? (
              <p className="message">
                {loading || list.length === 0
                  ? '正在載入 ETF 的股價…'
                  : slots.some((code) => code !== null)
                    ? '選中的 ETF 還沒有完整的股價和除權息紀錄，請稍後再試。'
                    : '請在左側勾選要比較的 ETF。'}
              </p>
            ) : kind === 'compare' ? (
              <CompareChart series={selected} start={start} withDividends={withDividends} />
            ) : (
              <CandleCharts series={selected} start={start} withDividends={withDividends} />
            )}
            <Notes rows={rows} period={period} label={periodLabel} withDividends={withDividends} />
            <EtfTable
              rows={rows}
              series={all}
              period={period}
              label={periodLabel}
              withDividends={withDividends}
            />
            {errors.size + incomplete > 0 && !loading && (
              <p className="notice" role="status">
                {errors.size + incomplete} 檔的股價或除權息紀錄沒有載入，表格沒有列出。
                {[...errors.values()][0]}
                <button type="button" onClick={retry}>
                  重新載入
                </button>
              </p>
            )}
            <p className="muted note">
              {withDividends
                ? '報酬含配息，假設在除息日用配息買回同一檔，不扣稅費。配息貢獻是含息報酬減去股價漲跌，單位是百分點。'
                : '報酬只看股價。'}
              報酬以各自的幣別計算，沒有換算匯率。
              {IS_LOCAL &&
                '折溢價和費用率來自投信投顧公會，只有台股 ETF 有。投資國外的有時差，不計算折溢價。費用率是去年全年實際扣除的。'}
              最大回落是近 1 年股價從高點跌到低點的幅度，有 * 的上市不到 1 年。美股配息由還原價推算，是近似值。
              {IS_LOCAL
                ? '台股 ETF 列出已經存檔、成交金額較大的 40 檔，其他的在左側勾選後也會列入。'
                : '表格只列出勾選的 ETF。'}
              過去表現不代表未來。
            </p>
          </div>
        </div>
      </main>
      <AssistantSlot topic={topic} open={asking} onClose={onCloseAssistant} />
    </>
  )
}

interface ChartProps {
  series: Selected[]
  start: string
  withDividends: boolean
}

function CompareChart({ series, start, withDividends }: ChartProps) {
  const [selected, setSelected] = useState<number | null>(null)
  const { dates, lines, shortenedBy } = useMemo(() => compareEtfs(series, start), [series, start])
  const chart = useMemo(
    () =>
      lines.map(({ price, total }, index): LineSeries => {
        const { code, slot } = series[index]!
        return {
          key: code,
          name: code,
          color: SLOT_COLORS[slot]!,
          values: price,
          ...(withDividends && { withDividends: total }),
        }
      }),
    [lines, series, withDividends],
  )
  const index = selected !== null && selected < dates.length ? selected : dates.length - 1
  if (dates.length < 2) return <p className="message">這段期間的股價不夠，畫不出走勢。</p>
  return (
    <>
      <Readout
        items={[
          { value: dates[index]! },
          ...lines.map(({ code, price, total }, order) => ({
            label: code,
            color: SLOT_COLORS[series[order]!.slot],
            value: `${formatGrowth(price[index]!)}${withDividends ? `，含息 ${formatGrowth(total[index]!)}` : ''}`,
          })),
        ]}
      />
      <LineChart
        label={`${series.map(({ name }) => name).join('、')}從 ${dates[0]} 起的漲跌比較，數值在下方的表格`}
        dates={dates}
        series={chart}
        formatAxis={(value) => `${formatAxisNumber(value)}%`}
        selected={selected}
        onSelect={setSelected}
        showNames
      />
      {shortenedBy && (
        <p className="muted note">
          {shortenedBy.name}從 {shortenedBy.date} 才有完整的股價，所以全部從這一天開始比較。
        </p>
      )}
    </>
  )
}

function CandleCharts({ series, start, withDividends }: ChartProps) {
  const theme = useChartTheme()
  const [hovered, setHovered] = useState<number | null>(null)
  // 上下排列的圖表用同一個 group 同步游標和縮放
  const group = useMemo((): ChartGroup => new Map(), [])
  const { dates, charts } = useMemo(
    () => alignCharts(series, start, AVERAGES.map(({ period }) => period)),
    [series, start],
  )
  const parts = useMemo(
    () =>
      series.map((item, order) => ({
        lines: AVERAGES.map(({ color }, index) => ({ color, values: charts[order]!.averages[index]! })),
        marks: withDividends
          ? item.dividends.flatMap(({ date, kind, value }) => {
              // 除息日遇到休市時，標在下一個交易日
              const index = date > start ? dates.findIndex((day) => day >= date) : -1
              return index < 0 ? [] : [{ index, text: `${kind} ${formatPrice(value)}` }]
            })
          : [],
      })),
    [series, charts, dates, start, withDividends],
  )
  const index = hovered !== null && hovered < dates.length ? hovered : null

  return (
    <div className="stacked-charts">
      {series.map((item, order) => {
        const { code, name, slot } = item
        const { bars, averages } = charts[order]!
        // 沒有移動游標時，顯示各自最新的交易日
        const at = index ?? bars.findLastIndex((bar) => 'close' in bar)
        const bar = bars[at]
        const paid = paidDividends(item, start)
        const comparison = compareEtfs([item], start).lines[0]
        return (
          <section key={code} aria-label={name}>
            <h3>
              <span className="dot-label" style={{ background: SLOT_COLORS[slot] }} />
              {name} <span className="muted">{code}</span>
              {comparison && (
                <span className="muted">
                  股價 {formatGrowth(comparison.price.at(-1)!)}
                  {withDividends &&
                    `　含息 ${formatGrowth(comparison.total.at(-1)!)}　除息 ${paid.count} 次${
                      paid.count > 0 ? `，共 ${formatPrice(paid.amount)} ${unitOf(code)}` : ''
                    }`}
                </span>
              )}
            </h3>
            <Readout
              items={[
                { value: dates[at] ?? '' },
                ...(bar && 'close' in bar
                  ? [
                      { label: '開', value: formatPrice(bar.open) },
                      { label: '高', value: formatPrice(bar.high) },
                      { label: '低', value: formatPrice(bar.low) },
                      { label: '收', value: formatPrice(bar.close) },
                      ...AVERAGES.map(({ period, color }, line) => ({
                        label: `${period} 日`,
                        value: formatPrice(averages[line]![at]),
                        color,
                      })),
                    ]
                  : [{ value: '休市' }]),
              ]}
            />
            <Suspense fallback={<div className="chart" />}>
              <PriceChart
                label={`${name}的日 K 線、均線與成交量`}
                bars={bars}
                lines={parts[order]!.lines}
                marks={parts[order]!.marks}
                lotSize={lotSizeOf(code)}
                firstVisible={0}
                onHover={setHovered}
                group={group}
                hideTime={order < series.length - 1}
                theme={theme}
              />
            </Suspense>
          </section>
        )
      })}
    </div>
  )
}

interface TableProps {
  rows: EtfRow[]
  period: PeriodId
  label: string
  withDividends: boolean
}

function Notes({ rows, period, label, withDividends }: TableProps) {
  const lines = useMemo(() => describeEtfs(rows, period, withDividends), [rows, period, withDividends])
  if (lines.length === 0) return null
  return (
    <section className="notes">
      <h2>
        近 {label}重點（{withDividends ? '含配息' : '只看股價'}，比較表格中的 {rows.length} 檔）
      </h2>
      <ul>
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </section>
  )
}

const COLUMNS: PeriodId[] = ['1w', '1m', '3m', '1y']
const COLUMN_LABELS: Record<string, string> = { '1w': '1 週', '1m': '1 個月', '3m': '3 個月', '1y': '1 年' }

/** 折溢價和費用率只有本機版才有 */
const loadEtfTable = IS_LOCAL
  ? () => requestLocalApi<EtfFactTable>('etf-table')
  : (): Promise<EtfFactTable> => Promise.resolve({})

/** 可以排序的表格，預設依目前期間的報酬由高到低 */
function EtfTable({ rows, series, period, withDividends }: TableProps & { series: EtfSeries[] }) {
  const { data: facts } = useLoaded(loadEtfTable)
  // 折溢價要用淨值那一天的收盤價
  const premiums = useMemo(
    () =>
      new Map(
        series.map(({ code, prices }) => {
          const fact = facts?.[code]
          return [code, fact ? premiumOn(prices, { date: fact[0], nav: fact[1], isForeign: fact[3] }) : null]
        }),
      ),
    [series, facts],
  )
  const [sort, setSort] = useState<{ key: string; descending: boolean } | null>(null)
  const valueOf = (row: EtfRow, key: string): number | null => {
    if (key === 'gain') return dividendGain(row, period)
    if (key === 'yield') return row.dividendYield
    if (key === 'premium') return premiums.get(row.code) ?? null
    if (key === 'fee') return facts?.[row.code]?.[2] ?? null
    if (key === 'drawdown') return row.drawdown
    return (withDividends ? row.total : row.price)[key as PeriodId]
  }
  const { key, descending } = sort ?? { key: period, descending: true }
  const sorted = rows.toSorted((a, b) => {
    const [first, second] = [valueOf(a, key), valueOf(b, key)]
    // 沒有數值的一律排最後
    if (first === null || second === null) return (first === null ? 1 : 0) - (second === null ? 1 : 0)
    return descending ? second - first : first - second
  })
  const heading = (id: string, label: string) => (
    <button
      type="button"
      className="sort"
      aria-label={`依${label}排序`}
      onClick={() => setSort({ key: id, descending: id === key ? !descending : true })}
    >
      {label}
      <span aria-hidden="true">{id === key ? (descending ? ' ↓' : ' ↑') : ''}</span>
    </button>
  )
  const growth = (value: number | null) => (
    <span className={directionOf(value)}>{formatGrowth(value)}</span>
  )
  // 表格沒有 6 個月這一欄，選了 6 個月時才加上
  const columns: PeriodId[] = period === '6m' ? ['1w', '1m', '3m', '6m', '1y'] : COLUMNS
  if (rows.length === 0) return null
  return (
    <DataTable
      flow
      headings={[
        'ETF',
        ...columns.map((id) => heading(id, COLUMN_LABELS[id] ?? '6 個月')),
        ...(withDividends ? [heading('gain', '配息貢獻')] : []),
        heading('yield', '殖利率'),
        ...(IS_LOCAL ? [heading('premium', '折溢價'), heading('fee', '費用率')] : []),
        heading('drawdown', '最大回落'),
      ]}
      rows={sorted.map((row) => {
        const gain = dividendGain(row, period)
        return {
          key: row.code,
          cells: [
            <>
              <a href={routeTo(row.code, 'overview', 'etf')}>{row.name}</a>{' '}
              <span className="muted">{row.code}</span>
            </>,
            ...columns.map((id) => growth(valueOf(row, id))),
            ...(withDividends ? [gain === null ? '—' : formatPrice(Math.max(gain, 0))] : []),
            row.dividendYield === null ? '—' : formatPercent(row.dividendYield),
            ...(IS_LOCAL
              ? [
                  growth(valueOf(row, 'premium')),
                  valueOf(row, 'fee') === null ? '—' : formatPercent(valueOf(row, 'fee')!),
                ]
              : []),
            <>
              {growth(row.drawdown)}
              {row.isYoung && ' *'}
            </>,
          ],
        }
      })}
    />
  )
}
