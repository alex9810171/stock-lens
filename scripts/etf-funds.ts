// 台股 ETF 的淨值、費用率和前十大持股，來自投信投顧公會的公開查詢頁，另加證交所開放資料的基本資料。
// 只在本機版使用，不能放進公開版。公會的頁面一次回傳所有基金，所以每天只需要查幾次，結果存在 local/etf。
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { daysBefore, todayInTaipei } from '../src/lib/dates.ts'
import type { EtfDetails, EtfFees, EtfHolding, EtfNav, EtfTable } from '../src/lib/etfFacts.ts'
import { ServiceError } from './finmind-cache.ts'
import { toText, writeSafely } from './store.ts'

const SITCA = 'https://www.sitca.org.tw/ROC/Industry'
const FUND_LIST = 'https://openapi.twse.com.tw/v1/opendata/t187ap47_L'
const FIELD = 'ctl00$ContentPlaceHolder1$'
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const GAP = 600

export const ETF_FOLDER = fileURLToPath(new URL('../local/etf', import.meta.url))

/** 指數股票型和主動式 ETF 的類型代號，其他是一般基金 */
const isEtfType = (type: string) => /^A[HL]\d/.test(type)

/** 類型代號的第一個數字，1 是國內投資，2 是跨國投資 */
const isForeign = (type: string) => type[2] === '2'

/** 表格每一列的文字 */
export function parseRows(html: string): string[][] {
  return [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(([, row]) =>
    [...row!.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(([, cell]) =>
      cell!
        .replace(/<[^>]+>|&nbsp;/g, ' ')
        .replaceAll('&amp;', '&')
        .replace(/\s+/g, ' ')
        .trim(),
    ),
  )
}

const numberOf = (text: string | undefined): number | null => {
  const value = Number(text?.replace(/[,%]/g, ''))
  return text?.trim() && Number.isFinite(value) ? value : null
}

export interface FundNav {
  code: string
  /** 基金統一編號 */
  id: string
  name: string
  type: string
  currency: string
  nav: number
  previous: number | null
}

/** 每日淨值：類型、公司代號、公司、受益憑證代號、統編、名稱、幣別、淨值、前一日淨值、漲跌 */
export const parseNavs = (html: string): FundNav[] =>
  parseRows(html).flatMap(([type = '', , , code = '', id = '', name = '', currency = '', nav, previous]) => {
    const value = numberOf(nav)
    if (!isEtfType(type) || !code || value === null || value <= 0) return []
    return [{ code, id, name, type, currency, nav: value, previous: numberOf(previous) }]
  })

/** 費用：前三欄是類型、統編、名稱，後面八項各有金額和比率 */
export function parseFees(html: string): Record<string, Omit<EtfFees, 'year'>> {
  const funds = parseRows(html).flatMap((cells): [string, Omit<EtfFees, 'year'>][] => {
    if (cells.length !== 19 || !isEtfType(cells[0]!)) return []
    const [commission, tax, refund, manage, custody, guarantee, other, total] = Array.from(
      { length: 8 },
      (_, index) => numberOf(cells[4 + index * 2]) ?? 0,
    ) as [number, number, number, number, number, number, number, number]
    const round = (value: number) => Math.round(value * 100) / 100
    return [
      [cells[1]!, { manage, custody, other: round(guarantee + other), trading: round(commission + tax - refund), total }],
    ]
  })
  return Object.fromEntries(funds)
}

/** 名稱後面的警語在各頁不一定相同，比對時去掉 */
export const plainName = (name: string) => name.replace(/[（(].*$/, '').replace(/\s/g, '')

/** 前十大持股。基金名稱只出現在第一列，後面九列沒有 */
export function parseHoldings(html: string): Record<string, EtfHolding[]> {
  const funds: Record<string, EtfHolding[]> = {}
  let current: EtfHolding[] | null = null
  for (const cells of parseRows(html)) {
    const isFirst = cells.length === 10 && cells[1] === '1'
    if (!isFirst && !(cells.length === 9 && /^\d+$/.test(cells[0]!))) continue
    if (isFirst) funds[plainName(cells[0]!)] = current = []
    const [, kind = '', code = '', name = '', , , , , percent] = isFirst ? cells.slice(1) : cells
    const value = numberOf(percent)
    if (value !== null) current?.push({ kind, code, name, percent: value })
  }
  return funds
}

interface FundInfo {
  index: string
  started: string
  units: number
}

/** 證交所開放資料的基本資料，只有上市的 ETF。民國日期 0920630 → 2003-06-30 */
export function parseFundList(rows: Record<string, string>[]): Record<string, FundInfo> {
  return Object.fromEntries(
    rows.map((row) => {
      const started = row['上市日期'] ?? ''
      const date = /^\d{7}$/.test(started)
        ? `${Number(started.slice(0, 3)) + 1911}-${started.slice(3, 5)}-${started.slice(5)}`
        : ''
      const units = Number(row['發行單位數/轉換數']) || 0
      return [row['基金代號'] ?? '', { index: row['標的指數/追蹤指數名稱'] ?? '', started: date, units }]
    }),
  )
}

interface Options {
  folder: string
  fetch?: typeof globalThis.fetch
  now?: () => number
  wait?: (ms: number) => Promise<unknown>
}

export function createEtfFacts({
  folder,
  fetch = globalThis.fetch,
  now = Date.now,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: Options) {
  let queue: Promise<unknown> = Promise.resolve()

  /** 一次只送一個查詢，中間留間隔，不增加對方的負擔 */
  async function request(url: string, body?: URLSearchParams): Promise<string> {
    const response = await fetch(url, {
      ...(body && { method: 'POST', body }),
      headers: { 'User-Agent': 'stock-lens' },
      signal: AbortSignal.timeout(40_000),
    }).catch(() => null)
    await wait(GAP)
    if (!response?.ok) throw new ServiceError(502, '投信投顧公會的網站暫時沒有回應，請稍後再試。')
    return response.text()
  }

  /** 查詢頁要附上頁面裡的隱藏欄位，所以先打開頁面再送出 */
  const submit = (page: string, html: string, fields: Record<string, string>) => {
    const body = new URLSearchParams(
      [...html.matchAll(/<input type="hidden" name="([^"]+)"[^>]*value="([^"]*)"/g)].map(([, name, value]) => [
        name!,
        value!,
      ]),
    )
    for (const [name, value] of Object.entries(fields)) body.set(FIELD + name, value)
    body.set(`${FIELD}BtnQuery`, '查詢')
    return request(`${SITCA}/${page}.aspx`, body)
  }
  // 頁面的隱藏欄位短時間內可以重複使用，連續查幾天的淨值時不必每次重新打開
  const pages = new Map<string, { time: number; html: string }>()
  async function openPage(page: string): Promise<string> {
    const known = pages.get(page)
    if (known && now() - known.time < 10 * MINUTE) return known.html
    const html = await request(`${SITCA}/${page}.aspx`)
    pages.set(page, { time: now(), html })
    return html
  }

  /** 存檔還新就直接使用；更新失敗時，有舊的就先用舊的 */
  async function cached<T>(name: string, hours: number, load: () => Promise<T>): Promise<T> {
    const file = join(folder, `${name}.json`)
    const read = () =>
      readFile(file, 'utf8').then((text) => JSON.parse(text) as { checkedAt: number; data: T }).catch(() => null)
    const saved = await read()
    if (saved && now() - saved.checkedAt < hours * HOUR) return saved.data
    const task = queue.then(async () => {
      const newer = await read()
      if (newer && now() - newer.checkedAt < hours * HOUR) return newer.data
      const data = await load()
      await mkdir(folder, { recursive: true })
      await writeSafely(file, toText({ checkedAt: now(), data }))
      return data
    })
    queue = task.catch(() => null)
    return task.catch((error: unknown) => {
      if (saved) return saved.data
      throw error
    })
  }

  const today = () => todayInTaipei(new Date(now()))

  /** 當天的淨值傍晚到隔天陸續公布，過了三天就不會再變 */
  const readNavs = (date: string) =>
    cached(`nav-${date}`, date < daysBefore(today(), 3) ? 24 * 365 : 3, async () =>
      parseNavs(
        await submit('IN2106', await openPage('IN2106'), {
          txtQ_Date: date.replaceAll('-', ''),
          ddlQ_Comid: '',
        }),
      ),
    )

  const RECENT_DAYS = 10
  /** 最近幾天的平日，由新到舊。連假時往前多找幾天 */
  const recentDays = () =>
    Array.from({ length: RECENT_DAYS }, (_, index) => daysBefore(today(), index)).filter(
      (date) => ![0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay()),
    )

  /** 投資國外的 ETF 晚一天公布，所以每檔各自採用最新的一天 */
  async function latestNavs(isEnough: (found: Map<string, FundNav & { date: string }>, days: number) => boolean) {
    const found = new Map<string, FundNav & { date: string }>()
    let days = 0
    for (const date of recentDays()) {
      const navs = await readNavs(date)
      if (navs.length > 0) days += 1
      for (const fund of navs) if (!found.has(fund.code)) found.set(fund.code, { ...fund, date })
      if (isEnough(found, days)) break
    }
    return found
  }

  /** 去年全年的費用率。頁面要先切到那一年，第二次送出才是全年的合計 */
  const readFees = (year: number) =>
    cached(`fees-${year}`, 24 * 30, async () => {
      const fields = { ddlQ_Y: String(year), ddlQ_M: 'Year', ddlQ_Comid: '' }
      const first = await submit('IN2211', await openPage('IN2211'), fields)
      const fees = parseFees(await submit('IN2211', first, fields))
      if (Object.keys(fees).length === 0) throw new ServiceError(502, '公會還沒有公布費用率。')
      return fees
    })

  /** 最近一個月底的前十大持股，每個月更新一次 */
  const readHoldings = (type: string) =>
    cached(`holdings-${type}`, 24 * 3, async () => {
      const page = await openPage('IN2629')
      const months = page.match(/name="[^"]*ddlQ_YM"[\s\S]*?<\/select>/)?.[0] ?? ''
      const month = [...months.matchAll(/value="(\d{6})"/g)].at(-1)?.[1]
      if (!month) throw new ServiceError(502, '公會的持股頁面格式改變了，暫時讀不到。')
      const html = await submit('IN2629', page, { ddlQ_YM: month, rdo1: 'rbClass', ddlQ_Class: type })
      return { month: `${month.slice(0, 4)}-${month.slice(4)}`, funds: parseHoldings(html) }
    })

  const readList = () =>
    cached('list', 24 * 7, async () =>
      parseFundList(JSON.parse(await request(FUND_LIST)) as Record<string, string>[]),
    )

  const lastYear = () => Number(today().slice(0, 4)) - 1

  async function findFund(code: string) {
    if (!/^00[0-9A-Z]{2,4}$/.test(code)) throw new ServiceError(400, `代號格式不正確：${code}`)
    const fund = (await latestNavs((found) => found.has(code))).get(code)
    if (!fund) throw new ServiceError(404, '公會最近沒有這檔 ETF 的淨值。')
    return fund
  }

  return {
    async nav(code: string): Promise<EtfNav> {
      const { date, nav, previous, currency, type } = await findFund(code)
      const info = (await readList().catch(() => null))?.[code] ?? null
      return { date, nav, previous, currency, isForeign: isForeign(type), info }
    },
    /** 費用率和持股。其中一項讀不到時是 null，另一項照常顯示 */
    async details(code: string): Promise<EtfDetails> {
      const fund = await findFund(code)
      const year = lastYear()
      const [fees, holdings] = await Promise.all([
        readFees(year).catch(() => null),
        readHoldings(fund.type).catch(() => null),
      ])
      const own = holdings?.funds[plainName(fund.name)]
      return {
        fees: fees?.[fund.id] ? { year, ...fees[fund.id]! } : null,
        holdings: own && own.length > 0 ? { month: holdings.month, rows: own } : null,
      }
    },
    /** 所有 ETF 的淨值和總費用率，給比較表格使用 */
    async table(): Promise<EtfTable> {
      // 兩個交易日就包含投資國外的 ETF
      const [navs, fees] = [await latestNavs((_, days) => days >= 2), await readFees(lastYear()).catch(() => null)]
      return Object.fromEntries(
        [...navs.values()].map(({ code, id, date, nav, type }) => [
          code,
          [date, nav, fees?.[id]?.total ?? null, isForeign(type)],
        ]),
      )
    },
  }
}
