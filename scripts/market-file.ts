// 大盤指數、類股和除權息預告。類股和預告只需要最新一份，所以每次覆蓋同一個檔。
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type {
  IndexCells,
  MarketFile,
  SectorChange,
  UpcomingDividend,
} from '../src/lib/siteFiles.ts'
import { listPeriods, readTable, writeSafely, type IndexDataset } from './store.ts'

export interface Snapshot {
  sectors?: { date: string; rows: SectorChange[] }
  /** 兩個市場分開存，其中一個下載失敗時保留原本的資料 */
  upcomingTwse?: { updated: string; rows: UpcomingDividend[] }
  upcomingTpex?: { updated: string; rows: UpcomingDividend[] }
}

const fileOf = (root: string) => join(root, 'market.json')

async function readOne(root: string): Promise<Snapshot> {
  try {
    return JSON.parse(await readFile(fileOf(root), 'utf8')) as Snapshot
  } catch {
    return {}
  }
}

export async function saveSnapshot(root: string, changes: Snapshot): Promise<void> {
  const saved = { ...(await readOne(root)), ...changes }
  await writeSafely(fileOf(root), `${JSON.stringify(saved, null, 1)}\n`)
}

const newest = <T>(items: (T | undefined)[], dateOf: (item: T) => string): T | undefined =>
  items
    .filter((item) => item !== undefined)
    .reduce<T | undefined>(
      (best, item) => (best === undefined || dateOf(item) > dateOf(best) ? item : best),
      undefined,
    )

/** 每一項採用幾個資料夾裡最新的一份 */
export async function readSnapshot(roots: string[]): Promise<Snapshot> {
  const all = await Promise.all(roots.map(readOne))
  return {
    sectors: newest(all.map((item) => item.sectors), ({ date }) => date),
    upcomingTwse: newest(all.map((item) => item.upcomingTwse), ({ updated }) => updated),
    upcomingTpex: newest(all.map((item) => item.upcomingTpex), ({ updated }) => updated),
  }
}

async function readIndex(roots: string[], dataset: IndexDataset): Promise<IndexCells[]> {
  const days = new Map<string, IndexCells>()
  for (const root of roots) {
    for (const period of await listPeriods(root, dataset)) {
      const table = await readTable<number[]>(root, dataset, period)
      for (const row of table!.rows) if (!days.has(row[0])) days.set(row[0], row as IndexCells)
    }
  }
  return [...days.values()].sort(([a], [b]) => (a < b ? -1 : 1))
}

export async function buildMarketFile(snapshot: Snapshot, roots: string[]): Promise<MarketFile> {
  const upcoming = [
    ...(snapshot.upcomingTwse?.rows ?? []),
    ...(snapshot.upcomingTpex?.rows ?? []),
  ].sort((a, b) => (a.date === b.date ? (a.code < b.code ? -1 : 1) : a.date < b.date ? -1 : 1))
  return {
    twse: await readIndex(roots, 'index-twse'),
    tpex: await readIndex(roots, 'index-tpex'),
    sectors: snapshot.sectors ?? null,
    upcoming,
  }
}
