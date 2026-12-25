// 投資組合的檔案格式：瀏覽器儲存、匯出檔和本機備份都使用同一種。
import { DEFAULT_FEES, type FeeSettings } from './fees.ts'
import { findProblem, type Portfolio, type Trade } from './portfolio.ts'
import { asRecord } from './json.ts'

export interface PortfolioData {
  version: 1
  portfolios: Portfolio[]
  fees: FeeSettings
  /** 最後一次修改的時間 */
  updatedAt: string
}

const isDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value))
const isPositive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0
const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0

/** 檢查一筆交易的欄位，內容不完整時是 null */
export function parseTrade(value: unknown): Trade | null {
  const row = asRecord(value)
  if (typeof row.id !== 'string' || !isDate(row.date)) return null
  if (typeof row.code !== 'string' || !row.code || !isPositive(row.rate)) return null
  const base = {
    id: row.id,
    date: row.date,
    code: row.code,
    rate: row.rate,
    ...(typeof row.note === 'string' && row.note && { note: row.note }),
  }
  const tax = row.tax ?? 0
  const fee = row.fee ?? 0
  if (!isAmount(tax) || !isAmount(fee)) return null
  switch (row.kind) {
    case 'buy':
    case 'sell':
      return isPositive(row.shares) && isAmount(row.price)
        ? { ...base, kind: row.kind, shares: row.shares, price: row.price, fee, tax }
        : null
    case 'cash':
      return isPositive(row.amount) ? { ...base, kind: 'cash', amount: row.amount, tax } : null
    case 'stock':
      return isPositive(row.shares) ? { ...base, kind: 'stock', shares: row.shares } : null
    case 'split':
      return isPositive(row.ratio) ? { ...base, kind: 'split', ratio: row.ratio } : null
    default:
      return null
  }
}

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

function parsePortfolio(value: unknown): Portfolio | null {
  const { id, name, trades } = asRecord(value)
  if (typeof id !== 'string' || typeof name !== 'string') return null
  return { id, name, trades: list(trades).flatMap((row) => parseTrade(row) ?? []) }
}

export function parsePortfolioData(value: unknown): PortfolioData {
  const record = asRecord(value)
  const { discount, minimum } = asRecord(record.fees)
  return {
    version: 1,
    portfolios: list(record.portfolios).flatMap((row) => parsePortfolio(row) ?? []),
    fees: {
      discount: isPositive(discount) && discount <= 1 ? discount : DEFAULT_FEES.discount,
      minimum: isAmount(minimum) ? minimum : DEFAULT_FEES.minimum,
    },
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : '',
  }
}

const countTrades = (portfolios: unknown[]) =>
  portfolios.reduce<number>((sum, item) => sum + list(asRecord(item).trades).length, 0)

/** 讀取匯出的檔案。內容不對時丟出錯誤，不能只匯入一部分卻沒有說明 */
export function readExport(text: string): PortfolioData {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw new Error('這不是 stock-lens 匯出的檔案。')
  }
  const { version, portfolios } = asRecord(value)
  if (version !== 1 || !Array.isArray(portfolios)) {
    throw new Error('這不是 stock-lens 匯出的檔案，或是較新版本的格式。')
  }
  const data = parsePortfolioData(value)
  const lost = countTrades(portfolios) - countTrades(data.portfolios)
  if (lost > 0 || data.portfolios.length < portfolios.length) {
    throw new Error(`檔案裡有 ${Math.max(lost, 1)} 筆內容不完整，沒有匯入任何資料。`)
  }
  for (const { name, trades } of data.portfolios) {
    const problem = findProblem(trades)
    if (problem) throw new Error(`「${name}」的交易紀錄有問題：${problem}沒有匯入任何資料。`)
  }
  return data
}

export const toExport = (data: PortfolioData) => `${JSON.stringify(data, null, 2)}\n`
