// 累積資料的存檔規則。資料放在 data 資料夾，每個期間一個檔，存好後不必再改寫舊檔案。
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { sortByCode, type StockRow, type Table } from './parse-twse.ts'

export type Dataset = 'prices' | 'valuations' | 'revenue' | 'eps' | 'institutional' | IndexDataset
/** 大盤指數，每月一個檔，一天一行 */
export type IndexDataset = 'index-twse' | 'index-tpex'
export type SaveResult = 'added' | 'updated' | 'unchanged'

type Cells = readonly unknown[]

/** 每日資料一年約 245 個檔，所以再依年份分資料夾 */
const DAILY: Dataset[] = ['prices', 'valuations', 'institutional']
const fileOf = (root: string, dataset: Dataset, period: string) =>
  DAILY.includes(dataset)
    ? join(root, dataset, period.slice(0, 4), `${period}.json`)
    : join(root, dataset, `${period}.json`)

/** 一檔股票一行，方便在 git 裡看出改了什麼 */
const serialize = ({ period, rows }: Table<Cells>) =>
  `{"period":${JSON.stringify(period)},"rows":[\n${rows.map((row) => JSON.stringify(row)).join(',\n')}\n]}\n`

const isNested = (value: unknown) => typeof value === 'object' && value !== null

function toLines(value: unknown): string {
  if (!isNested(value) || !Object.values(value as object).some(isNested)) return JSON.stringify(value)
  if (Array.isArray(value)) {
    return `[\n${value.map((item) => JSON.stringify(item) ?? 'null').join(',\n')}\n]`
  }
  const entries = Object.entries(value as object).filter(([, item]) => item !== undefined)
  return `{\n${entries.map(([key, item]) => `${JSON.stringify(key)}:${toLines(item)}`).join(',\n')}\n}`
}
/** 其他資料檔的格式：內容和 JSON.stringify 相同，但是一檔股票或一天的資料一行 */
export const toText = (value: object) => `${toLines(value)}\n`

export async function listPeriods(root: string, dataset: Dataset): Promise<string[]> {
  const names = await readdir(join(root, dataset), { recursive: true }).catch(() => [])
  return names
    .filter((name) => name.endsWith('.json'))
    .map((name) => name.replace(/^.*[\\/]/, '').replace(/\.json$/, ''))
    .sort()
}

export async function readTable<C extends Cells>(
  root: string,
  dataset: Dataset,
  period: string,
): Promise<Table<C> | null> {
  try {
    return JSON.parse(await readFile(fileOf(root, dataset, period), 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

/** 先寫到暫存檔再改名，中途中斷也不會留下寫到一半的檔案 */
export async function writeSafely(file: string, text: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true })
  await writeFile(`${file}.tmp`, text)
  await rename(`${file}.tmp`, file)
}

async function save(root: string, dataset: Dataset, table: Table<Cells>, old: Table<Cells> | null) {
  const text = serialize(table)
  if (old && serialize(old) === text) return 'unchanged'
  await writeSafely(fileOf(root, dataset, table.period), text)
  return old ? 'updated' : 'added'
}

interface DailyRule<C extends Cells> {
  today: string
  /** 至少要有幾檔有數值 */
  minimum: number
  /** 這一筆有沒有數值，例如當天沒有成交價的股票不算 */
  isFilled: (row: StockRow<C>) => boolean
  /** 主要來源可以更正同一天的資料，備用來源只補還沒有的日期 */
  overwrite: boolean
}

/** 存一天的資料。日期或筆數不合理時丟出錯誤，原本的檔案不會改變。 */
export async function saveDaily<C extends Cells>(
  root: string,
  dataset: Dataset,
  table: Table<C>,
  { today, minimum, isFilled, overwrite }: DailyRule<C>,
): Promise<SaveResult> {
  const { period } = table
  if (period > today) throw new Error(`資料日期 ${period} 比今天還晚`)

  const old = await readTable<C>(root, dataset, period)
  if (old && !overwrite) return 'unchanged'

  // 和同一天或前一次存的資料相比，少了一成以上就當成不完整
  const periods = await listPeriods(root, dataset)
  const before = old ?? (await readTable<C>(root, dataset, periods.findLast((p) => p < period) ?? ''))
  const count = table.rows.filter(isFilled).length
  const required = Math.max(minimum, Math.ceil((before?.rows.filter(isFilled).length ?? 0) * 0.9))
  if (count < required) {
    throw new Error(`${period} 只有 ${count} 檔有數值，至少要 ${required} 檔，資料可能不完整`)
  }
  return save(root, dataset, table, old)
}

/**
 * 合併一個月或一季的資料。公司會陸續公布，所以逐檔加入，不刪除已經存好的公司。
 * overwrite 為 false 時只補還沒有的公司。
 */
export async function mergePeriod<C extends Cells>(
  root: string,
  dataset: Dataset,
  { period, rows }: Table<C>,
  overwrite: boolean,
): Promise<SaveResult> {
  const old = await readTable<C>(root, dataset, period)
  const [first, second] = overwrite ? [old?.rows ?? [], rows] : [rows, old?.rows ?? []]
  const merged = new Map([...first, ...second].map((row) => [row[0], row]))
  return save(root, dataset, { period, rows: sortByCode([...merged.values()]) }, old)
}
