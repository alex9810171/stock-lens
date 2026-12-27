// FinMind 的查詢額度以 IP 計算，背景下載和本機網站要合起來算，才不會超過每小時 300 次。
// 兩個程式各寫各的紀錄檔，再互相讀取，不會同時改寫同一個檔案。
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const MINUTE = 60_000
const HOUR = 60 * MINUTE

/** 上限是 300 次，留幾次給重新整理等情況 */
export const TOTAL_PER_HOUR = 292

/** 額度用完或 IP 被封鎖後，至少要停多久才能再查詢 */
export const BLOCK_MINUTES = 30

interface UsageRecord {
  /** 最近一小時送出查詢的時間 */
  sent: number[]
  /** 額度用完或被封鎖時，在這之前不能再查詢 */
  blockedUntil: number
}

export interface Usage {
  /** 所有程式最近一小時送出的時間，由舊到新 */
  recent: () => number[]
  /** 還要等多久才能送出下一次查詢，0 代表可以馬上送出 */
  waitTime: () => number
  record: () => void
  block: () => void
}

export const USAGE_FOLDER = fileURLToPath(new URL('../local/usage', import.meta.url))

export function createUsage(folder: string, name: string, now: () => number = Date.now): Usage {
  const own = join(folder, `${name}.json`)

  function read(file: string): UsageRecord {
    try {
      const { sent, blockedUntil } = JSON.parse(readFileSync(file, 'utf8')) as UsageRecord
      return { sent: sent.filter((time) => time > now() - HOUR), blockedUntil }
    } catch {
      // 還沒有紀錄，或另一個程式正在寫入
      return { sent: [], blockedUntil: 0 }
    }
  }

  function readAll(): UsageRecord[] {
    try {
      return readdirSync(folder)
        .filter((file) => file.endsWith('.json'))
        .map((file) => read(join(folder, file)))
    } catch {
      return []
    }
  }

  function write(record: UsageRecord) {
    mkdirSync(folder, { recursive: true })
    writeFileSync(own, `${JSON.stringify(record, null, 1)}\n`)
  }

  const recent = () =>
    readAll()
      .flatMap(({ sent }) => sent)
      .sort((a, b) => a - b)

  return {
    recent,
    waitTime() {
      const blocked = Math.max(0, ...readAll().map(({ blockedUntil }) => blockedUntil - now()))
      const oldest = recent().at(-TOTAL_PER_HOUR)
      return Math.max(blocked, oldest === undefined ? 0 : oldest + HOUR - now(), 0)
    },
    record() {
      const { sent, blockedUntil } = read(own)
      write({ sent: [...sent, now()], blockedUntil })
    },
    block() {
      write({ ...read(own), blockedUntil: now() + BLOCK_MINUTES * MINUTE })
    },
  }
}
