// scripts 產生、網站讀取的檔案格式。只放型別，兩邊才能共用而不互相依賴。

/** public/data/stocks.json：搜尋用的清單，由 scripts/update-stocks.ts 產生 */
export interface StockListFile {
  date: string
  twse: StockCells[]
  tpex: StockCells[]
}
/** 產業代碼對照在 industries.ts */
export type StockCells = [code: string, name: string, industry?: string]

/** public/data/quotes.json：每檔台股的最新報價，由 scripts/build-stock-files.ts 產生。鍵是代號 */
export interface QuotesFile {
  /** change 是 null 代表不計漲跌，例如除權息日。volume 是股數，amount 是成交金額 */
  [code: string]: [
    date: string,
    close: number,
    change: number | null,
    volume: number,
    amount: number,
  ]
}

/** public/data/screener.json：選股用的數字，只有公司，不含 ETF。鍵是代號 */
export interface ScreenerFile {
  /** 本益比等每日資料的日期 */
  date: string
  /** 月營收的月份 */
  month: string
  /** EPS 累計到哪一季，例如 2026Q3 */
  quarter: string
  /** 沒有數值時是 null。growth 是月營收年增率（%），eps 是年初以來的累計 */
  rows: Record<
    string,
    [
      per: number | null,
      pbr: number | null,
      dividendYield: number | null,
      growth: number | null,
      eps: number | null,
    ]
  >
}

/** 即將除權息的股票 */
export interface UpcomingDividend {
  code: string
  name: string
  date: string
  kind: '息' | '權' | '權息'
  /** 每股現金股利（元）。還沒公告時是 null */
  cash: number | null
  /** 每股無償配發幾股。還沒公告或沒有配股時是 null */
  stock: number | null
  /** 現金增資，每股可以認購幾股。沒有時是 null */
  rights: number | null
}

/** 類股指數 */
export interface SectorChange {
  name: string
  close: number
  percent: number
}

/** 大盤指數，依日期排序 */
export type IndexCells = [date: string, open: number, high: number, low: number, close: number]

/** public/data/market.json：大盤、類股和除權息預告，由 scripts/market-file.ts 產生 */
export interface MarketFile {
  twse: IndexCells[]
  tpex: IndexCells[]
  sectors: { date: string; rows: SectorChange[] } | null
  upcoming: UpcomingDividend[]
}
