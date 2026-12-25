import { useMemo, useState } from 'react'
import { SLOT_COLORS } from '../lib/colors.ts'
import { formatAxisNumber, formatMoney, formatPercent, formatQuarter } from '../lib/format.ts'
import type { FinancialQuarter } from '../lib/statements.ts'
import type { Stock } from '../lib/stocks.ts'
import type { StockSource } from '../lib/useStockData.ts'
import { DataTable } from './DataTable.tsx'
import { LineChart, type LineSeries } from './LineChart.tsx'
import { LoadedData } from './LoadedData.tsx'
import { Readout } from './Readout.tsx'
import { SectionFrame } from './SectionFrame.tsx'
import { Stats } from './Stats.tsx'

const QUARTERS = 8

interface Props {
  stock: Stock
  source: StockSource<FinancialQuarter[]>
}

export const FinancialSection = ({ stock, source }: Props) => (
  <LoadedData source={source} name="財報" emptyText="這檔股票沒有財報資料。">
    {(rows) => <Details isUs={stock.market === 'us'} rows={rows.slice(-QUARTERS)} />}
  </LoadedData>
)

type Key = Exclude<keyof FinancialQuarter, 'date'>

const RATIOS: { key: Key; label: string }[] = [
  { key: 'grossMargin', label: '毛利率' },
  { key: 'operatingMargin', label: '營益率' },
  { key: 'netMargin', label: '淨利率' },
  { key: 'roe', label: 'ROE' },
]

const TABLE: { key: Key; label: string; isRatio?: boolean }[] = [
  { key: 'revenue', label: '營業收入' },
  { key: 'grossProfit', label: '營業毛利' },
  { key: 'operatingIncome', label: '營業利益' },
  { key: 'preTaxIncome', label: '稅前淨利' },
  { key: 'netIncome', label: '稅後淨利' },
  { key: 'parentIncome', label: '歸屬母公司淨利' },
  { key: 'grossMargin', label: '毛利率', isRatio: true },
  { key: 'operatingMargin', label: '營益率', isRatio: true },
  { key: 'netMargin', label: '淨利率', isRatio: true },
  { key: 'assets', label: '資產總額' },
  { key: 'liabilities', label: '負債總額' },
  { key: 'equity', label: '母公司權益' },
  { key: 'debtRatio', label: '負債比率', isRatio: true },
  { key: 'roe', label: 'ROE（近四季）', isRatio: true },
]

const formatRatio = (value: number | null) => (value === null ? '—' : formatPercent(value))
const formatValue = (value: number | null) => (value === null ? '—' : formatMoney(value))

function Details({ isUs, rows }: { isUs: boolean; rows: FinancialQuarter[] }) {
  const [selected, setSelected] = useState<number | null>(null)
  const latest = rows.at(-1)!
  const index = selected !== null && rows[selected] ? selected : rows.length - 1
  const shown = rows[index]!
  // 金融業沒有毛利和營業利益，整項都沒有數字時不畫
  const ratios = RATIOS.map((item, slot) => ({ ...item, color: SLOT_COLORS[slot]! })).filter(({ key }) =>
    rows.some((row) => row[key] !== null),
  )
  const series = useMemo(
    () =>
      ratios.map(({ key, label, color }): LineSeries => ({
        key,
        name: label,
        color,
        values: rows.map((row) => row[key]),
      })),
    [rows],
  )
  // 橫軸只需要年份，每季的日期已經在讀數列
  const dates = useMemo(() => rows.map(({ date }) => date), [rows])

  return (
    <SectionFrame
      label="財報"
      lead={
        <>
          <h2>營業收入</h2>
          <p className="headline">
            <strong>{formatValue(latest.revenue)}</strong>
            <span className="muted">{formatQuarter(latest.date)} 單季</span>
          </p>
        </>
      }
      chart={
        <>
          <Readout
            items={[
              { value: formatQuarter(shown.date) },
              ...ratios.map(({ key, label, color }) => ({ label, value: formatRatio(shown[key]), color })),
            ]}
          />
          {series.length > 0 ? (
            <LineChart
              label={`最近 ${rows.length} 季的獲利比率，數值可切換到表格查看`}
              dates={dates}
              series={series}
              formatAxis={(value) => `${formatAxisNumber(value)}%`}
              selected={selected}
              onSelect={setSelected}
            />
          ) : (
            <p className="message">這檔股票的財報沒有可以計算的比率。</p>
          )}
          <Stats
            items={[
              { label: isUs ? '稅後淨利' : '母公司淨利', value: formatValue(latest.parentIncome ?? latest.netIncome) },
              { label: '毛利率', value: formatRatio(latest.grossMargin) },
              { label: '營益率', value: formatRatio(latest.operatingMargin) },
              { label: 'ROE（近四季）', value: formatRatio(latest.roe) },
              { label: '負債比率', value: formatRatio(latest.debtRatio) },
            ]}
          />
        </>
      }
      table={() => (
        <DataTable
          headings={[isUs ? '財報幣別' : '新台幣', ...rows.map(({ date }) => formatQuarter(date))]}
          rows={TABLE.filter(({ key }) => !isUs || key !== 'parentIncome').map(({ key, label, isRatio }) => ({
            key,
            cells: [label, ...rows.map((row) => (isRatio ? formatRatio(row[key]) : formatValue(row[key])))],
          }))}
        />
      )}
      note={
        isUs
          ? '單季數字，金額是公司財報的幣別，美國公司是美元。季度以結束的月份標示，和公司的會計年度不一定相同。ROE 是近四季淨利，除以這一季和去年同季的平均權益。資料來源：Alpha Vantage。'
          : '單季數字，第四季由全年推算。金融業沒有毛利和營業利益。ROE 是近四季歸屬母公司的淨利，除以這一季和去年同季的平均權益。'
      }
    />
  )
}

