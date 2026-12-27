import type { Directory } from '../lib/directory.ts'
import { IS_LOCAL, USES_FINMIND } from '../lib/source.ts'

// 名稱和編號依照政府資料開放平臺。授權條款要求標明來源，不能移除
const TWSE_DATA = [
  { id: 11549, name: '個股日成交資訊' },
  { id: 11764, name: '個股日本益比、殖利率及股價淨值比' },
  { id: 18420, name: '上市公司每月營業收入彙總表' },
  { id: 20756, name: '上市公司各產業EPS統計資訊' },
  { id: 18419, name: '上市公司基本資料' },
  { id: 11755, name: '發行量加權股價指數歷史資料' },
  { id: 11555, name: '每日收盤行情-大盤統計資訊' },
  { id: 89748, name: '上市股票除權除息預告表' },
]
const TPEX_DATA = [
  { id: 11371, name: '上櫃股票收盤行情' },
  { id: 11373, name: '上櫃股票個股本益比、殖利率、股價淨值比' },
  { id: 56510, name: '上櫃公司每月營業收入彙總表' },
  { id: 20757, name: '上櫃公司各產業EPS統計資訊' },
  { id: 11856, name: '上櫃股票三大法人買賣明細資訊' },
  { id: 25036, name: '上櫃公司基本資料' },
  { id: 11391, name: '櫃買指數歷史資料' },
  { id: 11634, name: '上櫃股票除權除息預告表' },
]

const DataLinks = ({ items }: { items: { id: number; name: string }[] }) =>
  items.map(({ id, name }) => (
    <span key={id}>
      「<a href={`https://data.gov.tw/dataset/${id}`}>{name}</a>」
    </span>
  ))

/** 免責聲明、資料來源和授權文字 */
export function About({ directory }: { directory: Directory }) {
  const year = (directory.date ?? '2026').slice(0, 4)
  return (
    <footer className="about">
      <p>只整理公開資料，不構成投資建議。</p>
      <details>
        <summary>資料來源與授權</summary>
        <p>股價和財務數字以證券交易所、櫃檯買賣中心和公司公告為準。</p>
        <p>
          臺灣證券交易所 {year} 年
          <DataLinks items={TWSE_DATA} />、證券櫃檯買賣中心 {year} 年
          <DataLinks items={TPEX_DATA} />
          。此開放資料依<a href="https://data.gov.tw/license">政府資料開放授權條款第 1 版</a>
          進行公眾釋出，使用者於遵守本條款各項規定之前提下，得利用之。
        </p>
        {USES_FINMIND && (
          <p>
            {IS_LOCAL ? '歷史數據、三大法人和美股' : '歷史股價和財務數據、股利、財報、融資融券和美股'}：
            <a href="https://finmindtrade.com/">FinMind</a>
            {IS_LOCAL && '（僅供本機使用）'}
          </p>
        )}
      </details>
      <p>
        TradingView Lightweight Charts™ Copyright © 2025 TradingView, Inc.{' '}
        <a href="https://www.tradingview.com/">https://www.tradingview.com/</a>
      </p>
    </footer>
  )
}
