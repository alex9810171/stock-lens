// 櫃買中心開放資料特有的格式。欄位名稱相同的部分沿用 parse-twse.ts。
import type { SourceRow } from './parse-twse.ts'

/**
 * 股票、ETF 和特別股。收盤行情也包含一萬多檔權證和牛熊證，網站不提供。
 * 股票是 4 碼數字，特別股多一個英文字母，ETF 以 00 開頭。
 */
export const isListed = (row: SourceRow) =>
  /^(\d{4}[A-Z]?|00\w{2,4})$/.test(String(row.SecuritiesCompanyCode ?? row['代號'] ?? '').trim())
