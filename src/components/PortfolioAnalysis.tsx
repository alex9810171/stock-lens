import { useMemo, useState } from 'react'
import { stockOf, useDirectory, type Directory } from '../lib/directory.ts'
import { directionOf, formatAmount, formatPercent, formatSignedAmount } from '../lib/format.ts'
import { isUsCode } from '../lib/markets.ts'
import { contributions, groupHoldings, type GroupBy } from '../lib/portfolioAnalysis.ts'
import type { PortfolioSummary } from '../lib/usePortfolio.ts'
import { ChoiceButtons } from './ChoiceButtons.tsx'
import { DataTable } from './DataTable.tsx'

const GROUPS: { value: GroupBy; label: string }[] = [
  { value: 'industry', label: '產業' },
  { value: 'market', label: '市場' },
  { value: 'currency', label: '幣別' },
]

/** 占比和每檔的損益貢獻 */
export function PortfolioAnalysis({ summary, directory }: {
  summary: PortfolioSummary
  directory: Directory
}) {
  const [by, setBy] = useState<GroupBy>('industry')
  const { holdings, positions, total } = summary
  // 產業分類在完整的美股清單裡
  const { usStatus } = useDirectory(positions.some(({ code }) => isUsCode(code)))
  const nameOf = (code: string) => stockOf(directory, code).name
  const groups = useMemo(
    () => groupHoldings(holdings, (code) => stockOf(directory, code), by),
    [holdings, directory, by],
  )
  const rows = useMemo(() => contributions(positions, holdings), [positions, holdings])
  const largest = Math.max(...rows.map((row) => Math.abs(row.total)), 1)
  const gain = total.unrealized + total.realized + total.dividends

  return (
    <>
      <div className="window-head">
        <h2>持股占比</h2>
        <ChoiceButtons label="分類方式" options={GROUPS} value={by} onChange={setBy} />
      </div>
      <ul className="shares">
        {groups.map(({ name, value, percent, codes }) => (
          <li key={name}>
            <span>
              <b>{name}</b> <span className="muted">{codes.map(nameOf).join('、')}</span>
            </span>
            <span className="share-bar">
              <span style={{ width: `${percent}%` }} />
            </span>
            <span>
              {formatPercent(percent)}
              <span className="muted"> {formatAmount(value)}</span>
            </span>
          </li>
        ))}
      </ul>
      {by === 'industry' && usStatus === 'loading' && <p className="muted">正在載入美股的產業分類…</p>}

      <div className="window-head">
        <h2>每檔的損益貢獻</h2>
        <span className="muted">
          合計 <span className={directionOf(Math.round(gain))}>{formatSignedAmount(gain)}</span> 元
        </span>
      </div>
      <DataTable
        flow
        headings={['股票', '總貢獻', '', '未實現', '已實現', '股利', '占總損益']}
        rows={rows.map((row) => {
          const amount = (value: number) => (
            <span className={directionOf(Math.round(value))}>{formatSignedAmount(value)}</span>
          )
          return {
            key: row.code,
            cells: [
              <>
                {nameOf(row.code)} <span className="muted">{row.code}</span>
              </>,
              amount(row.total),
              <span className="sector-bar wide" aria-hidden="true">
                <span
                  className={row.total < 0 ? 'negative' : ''}
                  style={{ width: `${(Math.abs(row.total) / largest) * 50}%` }}
                />
              </span>,
              amount(row.unrealized),
              amount(row.realized),
              formatAmount(row.dividends),
              row.percent === null ? '—' : formatPercent(row.percent),
            ],
          }
        })}
      />
      <p className="muted note">
        金額都是台幣，包含匯率影響。貢獻是未實現損益、已實現損益和已領股利的合計，已經賣完的股票也會列出。
        有賺有賠時不計算占比。ETF 本身就分散在許多產業，所以單獨一類。美股的產業由細項合併成大類。
      </p>
    </>
  )
}
