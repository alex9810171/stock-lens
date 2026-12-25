// 抽查已經存檔的資料：缺漏、異常漲跌、分割和除權息前後的報酬，並和官方開放資料比對。
// 只讀取這台電腦上的檔案，不查詢 FinMind。用法：npm run audit，或加上檔數和亂數種子，例如 npm run audit 100 7
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  inferUsDividends,
  unexplainedHalts,
  withAdjustedCloses,
  type SplitRecord,
} from '../src/lib/dividends.ts'
import { parseSplits } from '../src/lib/finmind.ts'
import { parseUsPrices } from '../src/lib/finmindUs.ts'
import {
  savedDividends,
  savedPrices,
  savedReductions,
  savedRevenue,
  savedStatements,
  savedValuations,
  type HistoryFile,
} from '../src/lib/historyFile.ts'
import { isTwEtf } from '../src/lib/markets.ts'
import { markEmerging, toDailyPrices, type DailyPrice } from '../src/lib/prices.ts'
import { storedPrices, storedRevenue, storedValuations } from '../src/lib/stockFile.ts'
import { collectStocks, DATA_FOLDERS } from './build-stock-files.ts'
import { CACHE_FOLDER } from './finmind-cache.ts'

const HISTORY = fileURLToPath(new URL('../history', import.meta.url))

export interface Issue {
  code: string
  kind: string
  detail: string
}

const readJson = async <T>(file: string): Promise<T> => JSON.parse(await readFile(file, 'utf8')) as T

const listCodes = async (folder: string) =>
  (await readdir(folder).catch(() => []))
    .filter((name) => name.endsWith('.json'))
    .map((name) => name.replace(/\.json$/, ''))

/** 固定種子的亂數抽樣，重新執行會抽到相同的股票 */
export function sample<T>(items: T[], count: number, seed: number): T[] {
  let state = seed
  const next = () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648
    return state / 2_147_483_648
  }
  return items
    .map((item) => ({ item, order: next() }))
    .sort((a, b) => a.order - b.order)
    .slice(0, count)
    .map(({ item }) => item)
}

/** 開高低收互相矛盾 */
export const invalidBars = (prices: DailyPrice[]) =>
  prices.filter(
    ({ open, high, low, close }) =>
      high < low || close > high + 0.011 || close < low - 0.011 || open > high + 0.011 || open < low - 0.011,
  )

/** 台股漲跌幅限制：2015-06-01 起 10%，之前 7%。多留一點給價格跳動單位 */
const dailyLimit = (date: string) => (date >= '2015-06-01' ? 0.107 : 0.077)
/** 新上市前 5 天沒有漲跌幅限制 */
const FREE_DAYS = 6

/** 還原後仍然超過漲跌幅限制的日子，代表可能漏了除權息、分割或減資 */
export const abnormalMoves = (prices: DailyPrice[], limitOf: (date: string) => number) =>
  prices.flatMap((price, index) => {
    const previous = prices[index - 1]
    // 興櫃沒有漲跌幅限制，轉上市櫃後的前幾天也沒有
    const isFree = index < FREE_DAYS || prices[index - FREE_DAYS]!.isEmerging
    if (!previous?.adjClose || !price.adjClose || isFree) return []
    const change = price.adjClose / previous.adjClose - 1
    return Math.abs(change) > limitOf(price.date) ? [{ date: price.date, previous: previous.date, change }] : []
  })

/** 大部分股票都有資料的日子就是交易日 */
export function tradingCalendar(series: DailyPrice[][]): string[] {
  const counts = new Map<string, number>()
  for (const prices of series) for (const { date } of prices) counts.set(date, (counts.get(date) ?? 0) + 1)
  const active = (date: string) =>
    series.filter((prices) => prices[0]!.date <= date && prices.at(-1)!.date >= date).length
  return [...counts]
    .filter(([date, count]) => count >= active(date) * 0.5)
    .map(([date]) => date)
    .sort()
}

/** 連續缺少的交易日。停牌也會出現在這裡，要搭配減資或分割紀錄判斷 */
export function missingRuns(prices: DailyPrice[], calendar: string[]) {
  const dates = new Set(prices.map(({ date }) => date))
  const [first, last] = [prices[0]!.date, prices.at(-1)!.date]
  const runs: { from: string; to: string; days: number }[] = []
  let open = false
  for (const date of calendar) {
    if (date < first || date > last) continue
    if (dates.has(date)) {
      open = false
      continue
    }
    if (open) {
      const run = runs.at(-1)!
      run.to = date
      run.days += 1
    } else runs.push({ from: date, to: date, days: 1 })
    open = true
  }
  return runs
}

const percent = (value: number) => `${(value * 100).toFixed(1)}%`

async function auditTaiwan(codes: string[]): Promise<Issue[]> {
  const issues: Issue[] = []
  const splitRows = await readJson<{ rows: Parameters<typeof parseSplits>[0] }>(
    join(CACHE_FOLDER, 'TaiwanStockSplitPrice', 'all.json'),
  )
  const official = await collectStocks(...DATA_FOLDERS)
  const files = new Map<string, HistoryFile>()
  for (const code of codes) files.set(code, await readJson(join(HISTORY, `${code}.json`)))

  const raw = new Map([...files].map(([code, file]) => [code, markEmerging(toDailyPrices(savedPrices(file)))]))
  const calendar = tradingCalendar([...raw.values()].filter((prices) => prices.length > 0))
  const counts = { dividends: 0, splits: 0, reductions: 0, compared: 0, days: 0 }

  for (const [code, file] of files) {
    const report = (kind: string, detail: string) => issues.push({ code, kind, detail })
    const prices = raw.get(code)!
    const dividends = savedDividends(file)
    const splits: SplitRecord[] = [...parseSplits(splitRows.rows, code), ...savedReductions(file)]
    counts.days += prices.length
    counts.dividends += dividends.length
    counts.splits += splits.filter(({ isReduction }) => !isReduction).length
    counts.reductions += savedReductions(file).length

    if (!file.dividends || !file.reductions) report('檔案不完整', '還沒補上除權息或減資')
    for (const bar of invalidBars(prices)) report('開高低收矛盾', JSON.stringify(bar))
    const duplicated = prices.length - new Set(prices.map(({ date }) => date)).size
    if (duplicated > 0) report('日期重複', `${duplicated} 天`)

    const eventDates = new Set([...dividends, ...splits].map(({ date }) => date))
    for (const run of missingRuns(prices, calendar)) {
      if (run.days < 5) continue
      const next = prices.find(({ date }) => date > run.to)
      // 興櫃和冷門股可能好幾天沒有成交
      if (next && !next.isEmerging && !eventDates.has(next.date)) report('缺少交易日', `${run.from} 到 ${run.to}，共 ${run.days} 天`)
    }
    // 這一天以前的還原價不完整，網站不會顯示
    for (const date of unexplainedHalts(prices, dividends, splits)) {
      report('停牌後沒有參考價（還原價從這天開始）', date)
    }

    // ETF 追蹤國外市場或有槓桿時沒有 10% 的限制，改用較寬的標準
    const adjusted = withAdjustedCloses(prices, dividends, splits)
    // 除權息日的漲跌停用減除股利的參考價計算，和除權息參考價略有不同
    const limitOf = isTwEtf(code)
      ? () => 0.25
      : (date: string) => dailyLimit(date) + (eventDates.has(date) ? 0.02 : 0)
    for (const { date, previous, change } of abnormalMoves(adjusted, limitOf)) {
      report('還原後漲跌異常', `${previous} → ${date} ${percent(change)}`)
    }

    // 和證交所、櫃買中心的開放資料比對
    const stock = official.get(code)
    if (!stock) continue
    const own = new Map(savedPrices(file).map((row) => [row.date, row]))
    for (const row of storedPrices(stock)) {
      const saved = own.get(row.date)
      if (!saved || row.close === 0) continue
      counts.compared += 1
      if (Math.abs(saved.close - row.close) > 0.001) {
        report('收盤價和官方不同', `${row.date} ${saved.close} / 官方 ${row.close}`)
      }
      if (Math.abs(saved.volume - row.volume) > Math.max(1000, row.volume * 0.01)) {
        report('成交量和官方不同', `${row.date} ${saved.volume} / 官方 ${row.volume}`)
      }
    }
    const valuations = new Map(savedValuations(file).map((row) => [row.date, row]))
    for (const row of storedValuations(stock)) {
      const saved = valuations.get(row.date)
      if (saved && (saved.per !== row.per || saved.pbr !== row.pbr)) {
        report('本益比和官方不同', `${row.date} ${saved.per}/${saved.pbr}，官方 ${row.per}/${row.pbr}`)
      }
    }
    const revenue = new Map(savedRevenue(file).map((row) => [row.month, row.revenue]))
    for (const row of storedRevenue(stock)) {
      const saved = revenue.get(row.month)
      if (saved !== undefined && Math.abs(saved - row.revenue) > Math.abs(row.revenue) * 0.001 + 1000) {
        report('月營收和官方不同', `${row.month} ${saved} / 官方 ${row.revenue}`)
      }
    }

    // 三個月的月營收加總，應該接近該季損益表的營業收入
    for (const { date, revenue: total } of savedStatements(file).slice(-8)) {
      if (total === null || total <= 0) continue
      const [year, month] = date.split('-').map(Number) as [number, number]
      const months = [2, 1, 0].map((back) => revenue.get(`${year}-${String(month - back).padStart(2, '0')}`))
      if (months.some((value) => value === undefined)) continue
      const sum = months.reduce<number>((all, value) => all + value!, 0)
      if (Math.abs(sum / total - 1) > 0.1) {
        report('季營收和月營收合計不同', `${date} 損益表 ${total} / 月營收 ${sum}（${percent(sum / total - 1)}）`)
      }
    }
  }
  console.log(
    `台股 ${codes.length} 檔、${counts.days} 個交易日，除權息 ${counts.dividends} 筆、分割 ${counts.splits} 筆、減資 ${counts.reductions} 筆，和官方比對 ${counts.compared} 筆收盤價`,
  )
  return issues
}

async function auditUs(codes: string[]): Promise<Issue[]> {
  const issues: Issue[] = []
  const series = new Map<string, DailyPrice[]>()
  for (const code of codes) {
    const { rows } = await readJson<{ rows: Parameters<typeof parseUsPrices>[0] }>(
      join(CACHE_FOLDER, 'USStockPrice', `${code}.json`),
    )
    series.set(code, toDailyPrices(parseUsPrices(rows)))
  }
  const calendar = tradingCalendar([...series.values()])
  let dividends = 0
  for (const [code, prices] of series) {
    const report = (kind: string, detail: string) => issues.push({ code, kind, detail })
    // 早期的資料只有 2 位小數，換算分割後誤差較大，只檢查近 15 年
    const recent = prices.filter(({ date }) => date >= '2011-01-01')
    for (const bar of invalidBars(recent)) report('開高低收矛盾', JSON.stringify(bar))
    for (const run of missingRuns(recent, calendar)) {
      if (run.days >= 2) report('缺少交易日', `${run.from} 到 ${run.to}，共 ${run.days} 天`)
    }
    // 分割沒有調整的話，會出現 −50% 或 +100% 這種漲跌
    for (const { date, previous, change } of abnormalMoves(recent, () => 0.35)) {
      report('漲跌異常', `${previous} → ${date} ${percent(change)}`)
    }
    for (const price of recent) {
      if (price.adjClose! > price.close * 1.0005) report('還原價高於收盤價', `${price.date}`)
    }
    const latest = prices.at(-1)!
    if (Math.abs(latest.adjClose! - latest.close) > 0.001) report('最新還原價和收盤價不同', latest.date)
    const paid = inferUsDividends(recent)
    dividends += paid.length
    for (const { date, value, before } of paid) {
      if (value / before > 0.1) report('推算的配息過大', `${date} ${value.toFixed(2)}（${percent(value / before)}）`)
    }
  }
  console.log(`美股 ${codes.length} 檔，推算配息 ${dividends} 筆`)
  return issues
}

async function main() {
  const [count = 100, seed = 20261225] = process.argv.slice(2).map(Number)
  const tw = sample((await listCodes(HISTORY)).sort(), count, seed)
  const us = sample((await listCodes(join(CACHE_FOLDER, 'USStockPrice'))).sort(), 30, seed)
  const issues = [...(await auditTaiwan(tw)), ...(await auditUs(us))]
  const kinds = Map.groupBy(issues, ({ kind }) => kind)
  for (const [kind, list] of kinds) {
    console.log(`\n${kind}：${list.length} 筆，${new Set(list.map(({ code }) => code)).size} 檔`)
    for (const { code, detail } of list.slice(0, 12)) console.log(`  ${code} ${detail}`)
    if (list.length > 12) console.log(`  …還有 ${list.length - 12} 筆`)
  }
  if (issues.length === 0) console.log('沒有發現問題')
}

if (import.meta.main) await main()
