/** 民國年日期轉西元，例如 1151223 → 2026-12-23。 */
export function rocToIso(roc) {
  const match = /^(\d{2,3})(\d{2})(\d{2})$/.exec(roc)
  if (!match) throw new Error(`無法辨識的民國年日期：${roc}`)
  const [, year, month, day] = match
  return `${Number(year) + 1911}-${month}-${day}`
}

/** 把證交所 STOCK_DAY_ALL 的回應整理成搜尋用的清單。 */
export function parseStockList(rows) {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('證交所沒有回傳資料')
  const stocks = rows
    .map((row) => [String(row.Code).trim(), String(row.Name).trim()])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return { date: rocToIso(rows[0].Date), stocks }
}
