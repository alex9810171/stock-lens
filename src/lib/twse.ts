import type { StockFile } from './stockFile.ts'

const cache = new Map<string, Promise<StockFile | null>>()

/** 載入一檔股票累積的證交所開放資料。沒有這檔股票的資料時是 null。 */
export function loadStockFile(code: string): Promise<StockFile | null> {
  let file = cache.get(code)
  if (!file) {
    file = requestStockFile(`${import.meta.env.BASE_URL}data/twse/${code}.json`)
    cache.set(code, file)
    // 失敗的結果不保留，按「重新載入」時才會再查詢
    file.catch(() => cache.delete(code))
  }
  return file
}

async function requestStockFile(url: string): Promise<StockFile | null> {
  const response = await fetch(url).catch((error: unknown) => {
    throw new Error('資料載入失敗，請檢查網路連線後再試一次。', { cause: error })
  })
  // 開發伺服器找不到檔案時，會改為回傳首頁的 HTML
  const isMissing = response.headers.get('Content-Type')?.includes('text/html')
  if (response.status === 404 || isMissing) return null
  if (!response.ok) throw new Error(`資料載入失敗（HTTP ${response.status}）。`)
  return response.json()
}
