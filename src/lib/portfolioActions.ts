import { toExport, readExport, type PortfolioData } from './portfolioFile.ts'
import { changePortfolios, newId, portfolioStore } from './portfolioStore.ts'
import { updateSettings } from './settings.ts'
import { todayInTaipei } from './dates.ts'
import { showToast } from './toast.ts'

/** 讓瀏覽器下載一個檔案 */
export function downloadFile(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  // 等瀏覽器開始下載後才能釋放
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function exportPortfolios() {
  const name = `stock-lens-投資組合-${todayInTaipei()}.json`
  downloadFile(name, toExport(portfolioStore.get()), 'application/json')
}

/** 加入檔案裡的投資組合。編號相同的視為同一個，用檔案的內容取代 */
export function mergePortfolios(incoming: PortfolioData) {
  const before = portfolioStore.get()
  const ids = new Set(incoming.portfolios.map(({ id }) => id))
  const replaced = before.portfolios.filter(({ id }) => ids.has(id)).length
  changePortfolios((current) => [...current.filter(({ id }) => !ids.has(id)), ...incoming.portfolios])
  updateSettings({ portfolio: incoming.portfolios[0]?.id ?? null })
  const detail = replaced > 0 ? `，其中 ${replaced} 個取代了原本的內容` : ''
  showToast(`已匯入 ${incoming.portfolios.length} 個投資組合${detail}。`, () => portfolioStore.set(before))
}

export async function importPortfolios(file: File): Promise<void> {
  mergePortfolios(readExport(await file.text()))
}

export function addPortfolio(name: string) {
  const id = newId()
  changePortfolios((all) => [...all, { id, name, trades: [] }])
  updateSettings({ portfolio: id })
}

export const renamePortfolio = (id: string, name: string) =>
  changePortfolios((all) => all.map((item) => (item.id === id ? { ...item, name } : item)))

export function removePortfolio(id: string) {
  const before = portfolioStore.get()
  const name = before.portfolios.find((item) => item.id === id)?.name
  changePortfolios((all) => all.filter((item) => item.id !== id))
  showToast(`已刪除「${name}」。`, () => portfolioStore.set(before))
}
