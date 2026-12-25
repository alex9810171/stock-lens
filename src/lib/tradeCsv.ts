// 投資組合的 CSV 匯入。先逐列檢查並預覽，使用者確認後才寫入。
import { estimateFees, type FeeSettings } from './fees.ts'
import { formatShares } from './format.ts'
import { isUsCode } from './markets.ts'
import { compareTrades, findProblem, TRADE_NAMES, type Trade, type TradeKind } from './portfolio.ts'

export const CSV_COLUMNS = [
  '日期',
  '代號',
  '種類',
  '股數',
  '價格',
  '手續費',
  '交易稅',
  '股利總額',
  '分割比例',
  '匯率',
  '備註',
] as const
type Column = (typeof CSV_COLUMNS)[number]

/** 範本附上每一種交易的例子，日期和數字都是示範 */
export const CSV_TEMPLATE = `\uFEFF${CSV_COLUMNS.join(',')}
2026-01-05,2330,買進,1000,1050,1496,,,,,範例：這幾列請刪除
2026-01-06,AAPL,買進,10,250.5,1,,,,31.5,美股要填匯率，留空會用當天的匯率
2026-03-20,2330,賣出,500,1100,783,1650,,,,手續費和交易稅留空會自動計算
2026-04-16,2330,現金股利,,,,,2500,,,股利總額是稅前金額，扣稅填在交易稅
2026-08-20,2330,股票股利,50,,,,,,,股數是配發的股數
2026-09-01,2330,股票分割,,,,,,4,,1 股變 4 股
`

export interface CsvRow {
  /** 檔案裡的第幾列，標題是第 1 列 */
  line: number
  cells: Partial<Record<Column, string>>
  trade?: Trade
  /** 有問題時的說明，可能不只一個 */
  problems: string[]
  /** 自動補上的內容，讓使用者知道哪些不是檔案裡的數字 */
  notes: string[]
}

export interface CsvPreview {
  rows: CsvRow[]
  valid: Trade[]
}

/** 解析 CSV。Excel 存的檔案可能用逗號、分號或 Tab 分隔 */
export function parseTable(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '')
  const firstLine = source.slice(0, source.search(/\r?\n|$/))
  const separator = [',', '\t', ';'].reduce((best, item) =>
    firstLine.split(item).length > firstLine.split(best).length ? item : best,
  )
  const rows: string[][] = [[]]
  let cell = ''
  let quoted = false
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index]!
    if (quoted) {
      if (character !== '"') cell += character
      else if (source[index + 1] === '"') {
        cell += '"'
        index += 1
      } else quoted = false
    } else if (character === '"' && cell === '') quoted = true
    else if (character === separator || character === '\n') {
      rows.at(-1)!.push(cell.trim())
      cell = ''
      if (character === '\n') rows.push([])
    } else if (character !== '\r') cell += character
  }
  rows.at(-1)!.push(cell.trim())
  return rows.filter((row) => row.some((value) => value !== ''))
}

/** 接受 2026-01-05、2026/1/5 和民國 115/01/05 */
export function parseDate(text: string): string | null {
  const match = /^(\d{2,4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/.exec(text.trim())
  if (!match) return null
  const [, year = '', month = '', day = ''] = match
  const full = year.length === 4 ? Number(year) : Number(year) + 1911
  const date = `${full}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
  // 排除 2 月 30 日這類不存在的日期
  const parsed = new Date(`${date}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date) ? date : null
}

const KINDS = new Map<string, TradeKind>([
  ...(Object.entries(TRADE_NAMES) as [TradeKind, string][]).map(([kind, name]): [string, TradeKind] => [name, kind]),
  ['買', 'buy'],
  ['賣', 'sell'],
  ['股利', 'cash'],
  ['配息', 'cash'],
  ['除息', 'cash'],
  ['配股', 'stock'],
  ['分割', 'split'],
  ['buy', 'buy'],
  ['sell', 'sell'],
  ['dividend', 'cash'],
  ['split', 'split'],
])

/** 空白是 undefined，不是數字時是 NaN。接受千分位逗號 */
const toNumber = (text: string | undefined) =>
  text === undefined || text === '' ? undefined : Number(text.replaceAll(',', '').replace(/^\$/, ''))

interface Context {
  today: string
  fees: FeeSettings
  /** 查得到名稱的代號。查不到時提醒，但仍然可以匯入 */
  isKnown: (code: string) => boolean
  /** 某一天的匯率，查不到時是 undefined */
  rateOn: (date: string) => number | undefined
  newId: () => string
  /** 投資組合原本的交易，用來檢查賣出時的股數和重複的紀錄 */
  existing: Trade[]
}

const sameTrade = (a: Trade, b: Trade) =>
  JSON.stringify({ ...a, id: '', note: '' }) === JSON.stringify({ ...b, id: '', note: '' })

function readRow(row: CsvRow, context: Context) {
  const { cells, problems, notes } = row
  const { today, fees, isKnown, rateOn, newId } = context

  const date = parseDate(cells.日期 ?? '')
  if (!date) problems.push(cells.日期 ? `日期「${cells.日期}」看不懂，請用 2026-01-05 的格式` : '沒有填日期')
  else if (date > today) problems.push('日期比今天晚')

  // Excel 會把 0050 變成 50，00878 變成 878
  let code = (cells.代號 ?? '').toUpperCase().replace(/^'/, '')
  if (/^\d{2,3}$/.test(code)) {
    const restored = [`${'0'.repeat(4 - code.length)}${code}`, `00${code}`].find(isKnown)
    if (restored) {
      notes.push(`代號 ${code} 當成 ${restored}`)
      code = restored
    }
  }
  if (!code) problems.push('沒有填代號')
  else if (!/^[A-Z0-9^][A-Z0-9.^-]*$/.test(code)) problems.push(`代號「${code}」格式不正確`)
  else if (!isKnown(code)) notes.push('清單裡沒有這個代號，請確認有沒有打錯')

  const kind = KINDS.get((cells.種類 ?? '').toLowerCase())
  if (!kind) problems.push(cells.種類 ? `種類「${cells.種類}」看不懂` : '沒有填種類')

  const numbers = {
    shares: toNumber(cells.股數),
    price: toNumber(cells.價格),
    fee: toNumber(cells.手續費),
    tax: toNumber(cells.交易稅),
    amount: toNumber(cells.股利總額),
    ratio: toNumber(cells.分割比例),
    rate: toNumber(cells.匯率),
  }
  const names: Record<keyof typeof numbers, Column> = {
    shares: '股數',
    price: '價格',
    fee: '手續費',
    tax: '交易稅',
    amount: '股利總額',
    ratio: '分割比例',
    rate: '匯率',
  }
  for (const [key, value] of Object.entries(numbers) as [keyof typeof numbers, number | undefined][]) {
    if (value !== undefined && !(value >= 0)) problems.push(`${names[key]}「${cells[names[key]]}」不是有效的數字`)
  }
  const need = (key: keyof typeof numbers) => {
    if (!(numbers[key]! > 0) && !Number.isNaN(numbers[key])) problems.push(`${kind ? TRADE_NAMES[kind] : ''}要填${names[key]}`)
  }
  if (kind === 'buy' || kind === 'sell') {
    need('shares')
    if (numbers.price === undefined) problems.push(`${TRADE_NAMES[kind]}要填價格`)
  }
  if (kind === 'cash') need('amount')
  if (kind === 'stock') need('shares')
  if (kind === 'split') need('ratio')
  if (problems.length > 0 || !date || !kind) return

  let rate = isUsCode(code) ? numbers.rate : 1
  if (rate === undefined) {
    rate = rateOn(date)
    if (rate === undefined) {
      problems.push('沒有填匯率，也查不到當天的匯率')
      return
    }
    notes.push(`匯率用 ${rate.toFixed(3)}`)
  }
  if (!(rate > 0)) {
    problems.push('匯率要大於 0')
    return
  }

  const note = cells.備註
  const base = { id: newId(), date, code, rate, ...(note && { note }) }
  const { shares = 0, price = 0, amount = 0, ratio = 0 } = numbers
  if (kind === 'buy' || kind === 'sell') {
    const estimate = estimateFees({ code, date, kind, amount: shares * price }, fees)
    if (numbers.fee === undefined && estimate.fee > 0) notes.push(`手續費用 ${estimate.fee}`)
    if (numbers.tax === undefined && estimate.tax > 0) notes.push(`交易稅用 ${estimate.tax}`)
    const { fee = estimate.fee, tax = estimate.tax } = numbers
    row.trade = { ...base, kind, shares, price, fee, tax }
  } else if (kind === 'cash') {
    if ((numbers.tax ?? 0) > amount) problems.push('扣稅超過股利總額')
    else row.trade = { ...base, kind, amount, tax: numbers.tax ?? 0 }
  } else if (kind === 'stock') row.trade = { ...base, kind, shares }
  else row.trade = { ...base, kind, ratio }
}

/** 檔案本身不能用時丟出錯誤；個別的列有問題時，寫在該列的 problems */
export function previewCsv(text: string, context: Context): CsvPreview {
  const [header, ...body] = parseTable(text)
  const columns = (header ?? []).map((name) => name.replace(/（.*）$/, '').trim())
  const missing = (['日期', '代號', '種類'] as const).filter((name) => !columns.includes(name))
  if (missing.length > 0) {
    throw new Error(`第一列找不到「${missing.join('、')}」欄位，請使用範本的標題。如果文字是亂碼，請在 Excel 另存成「CSV UTF-8」。`)
  }
  if (body.length === 0) throw new Error('檔案裡沒有交易。')

  const rows = body.map((values, index): CsvRow => {
    const cells = Object.fromEntries(
      columns.flatMap((name, column) =>
        CSV_COLUMNS.includes(name as Column) ? [[name, values[column] ?? '']] : [],
      ),
    )
    const row: CsvRow = { line: index + 2, cells, problems: [], notes: [] }
    readRow(row, context)
    return row
  })

  for (const row of rows) {
    if (row.trade && context.existing.some((trade) => sameTrade(trade, row.trade!))) {
      row.problems.push('和已經記錄的交易完全相同')
      delete row.trade
    }
  }
  // 依計算損益的順序加入，找出賣出超過持股等只有合在一起才看得出來的問題
  const accepted: Trade[] = []
  const ordered = rows
    .filter(({ trade }) => trade)
    .sort((a, b) => compareTrades(a.trade!, b.trade!) || a.line - b.line)
  for (const row of ordered) {
    const conflict = findProblem([...context.existing, ...accepted, row.trade!])
    if (!conflict) {
      accepted.push(row.trade!)
      continue
    }
    row.problems.push(conflict)
    delete row.trade
  }
  return { rows, valid: rows.flatMap(({ trade }) => trade ?? []) }
}

/** 預覽表格用的內容摘要 */
export function describeTrade(trade: Trade): string {
  switch (trade.kind) {
    case 'buy':
    case 'sell':
      return `${formatShares(trade.shares)} 股 × ${trade.price}`
    case 'cash':
      return `共 ${trade.amount}`
    case 'stock':
      return `${formatShares(trade.shares)} 股`
    case 'split':
      return `1 股變 ${formatShares(trade.ratio)} 股`
  }
}
