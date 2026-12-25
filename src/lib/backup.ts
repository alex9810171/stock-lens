// 本機版把投資組合另外備份成檔案，清除瀏覽器資料後還能救回來。備份只存在這台電腦。
import { parsePortfolioData, type PortfolioData } from './portfolioFile.ts'
import { portfolioStore } from './portfolioStore.ts'

const URL = '/api/portfolio'
/** 連續修改時，停下來一段時間才備份一次 */
const DELAY = 1500

let timer: ReturnType<typeof setTimeout> | undefined
let started = false

/** 存檔失敗不影響使用，下次修改時再試 */
const save = () =>
  fetch(URL, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(portfolioStore.get()),
  }).catch(() => undefined)

export function startBackup() {
  if (started) return
  started = true
  portfolioStore.subscribe(() => {
    clearTimeout(timer)
    timer = setTimeout(() => void save(), DELAY)
  })
}

/** 讀取這台電腦上的備份。沒有備份，或備份裡沒有投資組合時是 null */
export async function loadBackup(): Promise<PortfolioData | null> {
  const response = await fetch(URL).catch(() => null)
  if (!response?.ok || !response.headers.get('Content-Type')?.includes('json')) return null
  const data = parsePortfolioData(await response.json())
  return data.portfolios.length > 0 ? data : null
}
