import type { ReactNode } from 'react'
import { useCallback } from 'react'
import { premiumOn, type EtfDetails, type EtfNav } from '../lib/etfFacts.ts'
import type { Directory } from '../lib/directory.ts'
import { directionOf, formatGrowth, formatMoney, formatMonth, formatPercent, formatPrice } from '../lib/format.ts'
import { requestLocalApi } from '../lib/localApi.ts'
import { CURRENCY_UNITS } from '../lib/markets.ts'
import type { DailyPrice } from '../lib/prices.ts'
import { routeTo } from '../lib/route.ts'
import type { Stock } from '../lib/stocks.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import type { StockSource } from '../lib/useStockData.ts'
import { fetchEtfProfile } from '../lib/usFundamentals.ts'
import { DataTable } from './DataTable.tsx'
import { Stats } from './Stats.tsx'

interface Props {
  stock: Stock
  prices: StockSource<DailyPrice[]>
  directory: Directory
}

/** ETF 的淨值、折溢價、費用率和主要持股。台股和美股的來源不同 */
export const EtfProfileSection = (props: Props) =>
  props.stock.market === 'us' ? <UsProfile {...props} /> : <TwProfile {...props} />

const Loading = ({ children }: { children: ReactNode }) => (
  <p className="muted" role="status">
    {children}
  </p>
)

function TwProfile({ stock: { code }, prices, directory }: Props) {
  const loadNav = useCallback(() => requestLocalApi<EtfNav>(`etf?code=${code}`), [code])
  const loadDetails = useCallback(() => requestLocalApi<EtfDetails>(`etf-details?code=${code}`), [code])
  const { data: nav, problem } = useLoaded(loadNav)
  const { data: details, problem: detailProblem } = useLoaded(loadDetails)

  return (
    <div className="window">
      <h2>淨值和折溢價</h2>
      {problem ? (
        <p className="notice">{problem}</p>
      ) : nav ? (
        <NavStats nav={nav} prices={prices} />
      ) : (
        <Loading>正在查詢淨值，每天第一次大約要 15 秒…</Loading>
      )}
      <p className="muted note">
        {nav?.isForeign
          ? '這檔 ETF 投資國外，淨值用當地的收盤價計算，和台股收盤有時差，直接相比會誤把之後的漲跌當成折溢價，所以不計算。估計的折溢價請看'
          : '折溢價是同一天的收盤價和基金淨值相比：正數是溢價，代表市價比淨值貴。盤中的即時折溢價請看'}
        <a href="https://mis.twse.com.tw/stock/etf_nav.jsp?ex=tse" target="_blank" rel="noreferrer">
          證交所的 ETF 淨值揭露
        </a>
        。
      </p>

      <h2>費用率</h2>
      {details?.fees ? (
        <>
          <Stats
            items={[
              { label: `${details.fees.year} 年總費用率`, value: formatPercent(details.fees.total) },
              { label: '經理費', value: formatPercent(details.fees.manage) },
              { label: '保管費', value: formatPercent(details.fees.custody) },
              { label: '其他費用', value: formatPercent(details.fees.other) },
              { label: '交易成本', value: formatPercent(details.fees.trading) },
            ]}
          />
          <p className="muted note">
            全年實際從基金資產扣除的費用，已經反映在淨值裡，不必另外付。上市不滿一年的只計算上市後的部分。
          </p>
        </>
      ) : details ? (
        <p className="muted">沒有去年全年的費用率，通常是今年才上市。</p>
      ) : detailProblem ? (
        <p className="notice">{detailProblem}</p>
      ) : (
        <Loading>正在查詢費用率和持股，每個月第一次大約要半分鐘…</Loading>
      )}

      {details && (
        <>
          <h2>前十大持股</h2>
          {details.holdings ? (
            <>
              <Holdings rows={details.holdings.rows} directory={directory} />
              <p className="muted note">
                {formatMonth(details.holdings.month)}底的資料，每個月更新一次，前十大合計{' '}
                {formatPercent(details.holdings.rows.reduce((sum, { percent }) => sum + percent, 0))}
                。完整的成分股請看發行公司的網站。
              </p>
            </>
          ) : (
            <p className="muted">公會沒有這檔 ETF 的持股資料。</p>
          )}
        </>
      )}
      <p className="muted note">資料來源：投信投顧公會。追蹤指數和發行單位數來自證交所開放資料。</p>
    </div>
  )
}

function NavStats({ nav, prices: { state } }: { nav: EtfNav; prices: StockSource<DailyPrice[]> }) {
  const unit = nav.currency === 'TWD' ? '元' : nav.currency === 'USD' ? CURRENCY_UNITS.USD : nav.currency
  const premium = state.status === 'ready' ? premiumOn(state.data, nav) : null
  const { info } = nav
  return (
    <>
      <Stats
        items={[
          ...(nav.isForeign
            ? []
            : [{ label: '折溢價', value: formatGrowth(premium), tone: directionOf(premium) }]),
          { label: `淨值（${nav.date}）`, value: `${formatPrice(nav.nav)} ${unit}` },
          { label: '前一日淨值', value: nav.previous === null ? '—' : `${formatPrice(nav.previous)} ${unit}` },
          ...(info && info.units > 0 ? [{ label: '基金規模', value: `${formatMoney(info.units * nav.nav)}${unit}` }] : []),
          ...(info?.started ? [{ label: '上市日期', value: info.started }] : []),
        ]}
      />
      {info && info.index !== '不適用' && <p>追蹤指數：{info.index}</p>}
    </>
  )
}

function Holdings({ rows, directory }: {
  rows: { code: string; name: string; percent: number }[]
  directory: Directory
}) {
  return (
    <DataTable
      flow
      headings={['持股', '占比']}
      rows={rows.map(({ code, name, percent }, index) => {
        // 國外股票和債券的代號是 ISIN，網站沒有對應的頁面
        const known = directory.find(code)
        return {
          key: `${code}${index}`,
          cells: [
            known ? (
              <>
                <a href={routeTo(code)}>{known.name}</a> <span className="muted">{code}</span>
              </>
            ) : (
              <>
                {name} <span className="muted">{code}</span>
              </>
            ),
            formatPercent(percent),
          ],
        }
      })}
    />
  )
}

/** 美股 ETF 可能有幾百檔持股，只列最大的 */
const US_HOLDINGS = 15

function UsProfile({ stock: { code }, directory }: Props) {
  const load = useCallback(() => fetchEtfProfile(code), [code])
  const { data: profile, problem } = useLoaded(load)
  if (problem) return <p className="notice">{problem}</p>
  if (!profile) return <Loading>載入中…</Loading>
  const holdings = profile.holdings.slice(0, US_HOLDINGS)
  return (
    <div className="window">
      <h2>基本資料</h2>
      <Stats
        items={[
          { label: '費用率（每年）', value: profile.fee === null ? '—' : formatPercent(profile.fee) },
          { label: '基金規模', value: profile.assets === null ? '—' : `${formatMoney(profile.assets)}美元` },
          { label: '殖利率', value: profile.dividendYield === null ? '—' : formatPercent(profile.dividendYield) },
          { label: '成立日期', value: profile.started ?? '—' },
        ]}
      />
      {holdings.length > 0 && (
        <>
          <h2>主要持股</h2>
          <Holdings rows={holdings} directory={directory} />
          <p className="muted note">
            {profile.holdings.length > holdings.length && `共 ${profile.holdings.length} 檔，只列最大的 ${holdings.length} 檔，`}
            合計 {formatPercent(holdings.reduce((sum, { percent }) => sum + percent, 0))}。
          </p>
        </>
      )}
      {profile.sectors.length > 0 && (
        <>
          <h2>產業分布</h2>
          <DataTable
            flow
            headings={['產業', '占比']}
            rows={profile.sectors.map(({ name, percent }) => ({ key: name, cells: [name, formatPercent(percent)] }))}
          />
        </>
      )}
      <p className="muted note">
        資料來源：Alpha Vantage，每 30 天更新一次。美股 ETF 沒有淨值資料，所以不列折溢價。
      </p>
    </div>
  )
}
