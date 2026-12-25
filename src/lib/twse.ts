// 載入存在專案裡的檔案，一檔股票一個檔。沒有這檔股票的檔案時是 null。
import type { HistoryFile } from './historyFile.ts'
import type { StockFile } from './stockFile.ts'

function createFileLoader<T>(folder: string): (code: string) => Promise<T | null> {
  const cache = new Map<string, Promise<T | null>>()
  return (code) => {
    let file = cache.get(code)
    if (!file) {
      file = requestFile<T>(`${import.meta.env.BASE_URL}${folder}/${code}.json`)
      cache.set(code, file)
      // 失敗的結果不保留，按「重新載入」時才會再查詢
      file.catch(() => cache.delete(code))
    }
    return file
  }
}

/** 累積的證交所開放資料 */
export const loadStockFile = createFileLoader<StockFile>('data/twse')

/**
 * 存在專案 history 資料夾的 FinMind 歷史資料，只在本機使用。
 * 這個資料夾刻意不放在 public，建置公開版時才不會被複製進去。開發伺服器可以直接讀取。
 */
export const loadHistoryFile = createFileLoader<HistoryFile>('history')

async function requestFile<T>(url: string): Promise<T | null> {
  const response = await fetch(url).catch((error: unknown) => {
    throw new Error('資料載入失敗，請檢查網路連線後再試一次。', { cause: error })
  })
  // 開發伺服器找不到檔案時，會改為回傳首頁的 HTML
  const isMissing = response.headers.get('Content-Type')?.includes('text/html')
  if (response.status === 404 || isMissing) return null
  if (!response.ok) throw new Error(`資料載入失敗（HTTP ${response.status}）。`)
  return response.json()
}
