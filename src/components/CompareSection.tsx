import { useMemo, useState } from 'react'
import { SLOT_COLORS } from '../lib/colors.ts'
import { monthsBefore } from '../lib/dates.ts'
import { stockOf, useUsNames, type Directory } from '../lib/directory.ts'
import { compareEtfs, startOf, type EtfSeries } from '../lib/etf.ts'
import { directionOf, formatAxisNumber, formatGrowth } from '../lib/format.ts'
import { comparablePart } from '../lib/performance.ts'
import { settings, updateSettings } from '../lib/settings.ts'
import { useStore } from '../lib/storage.ts'
import type { Stock } from '../lib/stocks.ts'
import { showToast } from '../lib/toast.ts'
import { useSeries } from '../lib/useSeries.ts'
import { ChoiceButtons } from './ChoiceButtons.tsx'
import { DataTable } from './DataTable.tsx'
import { Icon } from './Icon.tsx'
import { LineChart, type LineSeries } from './LineChart.tsx'
import { Readout } from './Readout.tsx'
import { StockSearch } from './StockSearch.tsx'
import { ToggleButton } from './ToggleButton.tsx'

const RANGES = [
  { label: '1 月', value: 1 },
  { label: '3 月', value: 3 },
  { label: '6 月', value: 6 },
  { label: '1 年', value: 12 },
  { label: '3 年', value: 36 },
  { label: '10 年', value: 120 },
]
/** 包含正在看的這一檔 */
const MAX = 5

/** 和其他股票比較走勢，台股和美股可以一起比 */
export function CompareSection({ stock, directory }: { stock: Stock; directory: Directory }) {
  const { compareWith, compareMonths, dividends: withDividends } = useStore(settings)
  const [selected, setSelected] = useState<number | null>(null)
  const others = compareWith.filter((code) => code !== stock.code).slice(0, MAX - 1)
  const codes = [stock.code, ...others]
  const { data, errors, loading, retry } = useSeries(codes)
  useUsNames(codes, directory)
  const key = codes.join()

  // 顏色依加入的順序，還沒載入的先留著位置
  const series = useMemo(
    () =>
      codes.flatMap((code, slot): (EtfSeries & { slot: number })[] => {
        const loaded = data.get(code)
        return loaded && loaded.prices.length > 0 && !(withDividends && loaded.incomplete)
          ? [{ code, name: stockOf(directory, code).name, slot, ...loaded }]
          : []
      }),
    [key, data, directory, withDividends],
  )
  const start = startOf(series, compareMonths)
  const { dates, lines, shortenedBy } = useMemo(() => compareEtfs(series, start), [series, start])
  const chart = useMemo(
    () =>
      lines.map(({ code, price, total }, order): LineSeries => ({
        key: code,
        name: series[order]!.name,
        color: SLOT_COLORS[series[order]!.slot]!,
        values: withDividends ? total : price,
      })),
    [lines, series, withDividends],
  )
  const index = selected !== null && selected < dates.length ? selected : dates.length - 1

  /** 表格：同樣從各期間的起點計算，和上方的圖表使用相同算法 */
  const table = useMemo(
    () =>
      series.map((item) => ({
        item,
        values: RANGES.map(({ value }) => {
          const latest = item.prices.at(-1)!.date
          const from = monthsBefore(latest, value)
          if (comparablePart(item.prices)[0]!.date > from) return null
          const line = compareEtfs([item], from).lines[0]!
          return (withDividends ? line.total : line.price).at(-1)!
        }),
      })),
    [series, withDividends],
  )

  return (
    <section className="window" aria-label="走勢比較">
      <div className="window-head">
        <ChoiceButtons
          label="顯示範圍"
          options={RANGES}
          value={compareMonths}
          onChange={(value) => updateSettings({ compareMonths: value })}
        />
        <ToggleButton
          pressed={withDividends}
          onChange={(value) => updateSettings({ dividends: value })}
        >
          含配息
        </ToggleButton>
      </div>
      <div className="chips">
        {others.map((code) => (
          <span key={code} className="chip">
            <span className="dot-label" style={{ background: SLOT_COLORS[codes.indexOf(code)] }} />
            {stockOf(directory, code).name}
            <button
              type="button"
              aria-label={`移除${stockOf(directory, code).name}`}
              onClick={() => updateSettings({ compareWith: others.filter((item) => item !== code) })}
            >
              <Icon name="close" />
            </button>
          </span>
        ))}
        {others.length < MAX - 1 && (
          <StockSearch
            directory={directory}
            label="加入比較的股票"
            placeholder="加入股票，例如 0050"
            onSelect={(code) => {
              if (codes.includes(code)) return showToast('這一檔已經在比較了。')
              updateSettings({ compareWith: [...others, code] })
            }}
          />
        )}
      </div>
      {errors.size > 0 && !loading && (
        <p className="notice" role="status">
          {[...errors.keys()].map((code) => stockOf(directory, code).name).join('、')}沒有載入。
          {[...errors.values()][0]}
          <button type="button" onClick={retry}>
            重新載入
          </button>
        </p>
      )}
      {dates.length < 2 ? (
        <p className="message">{loading ? '正在載入股價…' : '目前的股價不夠，畫不出走勢。'}</p>
      ) : (
        <>
          <Readout
            items={[
              { value: dates[index]! },
              ...chart.map(({ name, color, values }) => ({
                label: name,
                color,
                value: formatGrowth(values[index] ?? null),
              })),
            ]}
          />
          <LineChart
            label={`${chart.map(({ name }) => name).join('、')}從 ${dates[0]} 起的漲跌比較，數值在下方的表格`}
            dates={dates}
            series={chart}
            formatAxis={(value) => `${formatAxisNumber(value)}%`}
            selected={selected}
            onSelect={setSelected}
            showNames
          />
          {shortenedBy && (
            <p className="muted note">
              {shortenedBy.name}從 {shortenedBy.date} 才有完整的股價和還原資料，所以全部從這一天開始比較。
            </p>
          )}
          <DataTable
            flow
            headings={['股票', ...RANGES.map(({ label }) => label)]}
            rows={table.map(({ item, values }) => ({
              key: item.code,
              cells: [
                <>
                  {item.name} <span className="muted">{item.code}</span>
                </>,
                ...values.map((value) => (
                  <span className={directionOf(value)}>{formatGrowth(value)}</span>
                )),
              ],
            }))}
          />
        </>
      )}
      <p className="muted note">
        {withDividends ? '報酬含配息，假設除權息日用參考價買回，不扣稅費。' : '只看股價漲跌，股票分割已還原。'}
        以各自的幣別計算，沒有換算匯率。最多比較 {MAX} 檔。
      </p>
    </section>
  )
}
