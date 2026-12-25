// 投資組合的本機備份，存在 local/backup。這個資料夾不提交到 git，也不會上傳。
import { mkdir, readdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { todayInTaipei } from '../src/lib/dates.ts'
import { parsePortfolioData, type PortfolioData } from '../src/lib/portfolioFile.ts'
import { writeSafely } from './store.ts'

export const BACKUP_FOLDER = fileURLToPath(new URL('../local/backup', import.meta.url))

/** 每天最後一次的內容各留一份，最多保留這麼多份 */
const KEEP = 60
const LATEST = 'portfolio.json'

const countTrades = ({ portfolios }: PortfolioData) =>
  portfolios.reduce((sum, { trades }) => sum + trades.length + 1, 0)

export async function readBackup(folder: string): Promise<PortfolioData | null> {
  try {
    return parsePortfolioData(JSON.parse(await readFile(join(folder, LATEST), 'utf8')))
  } catch {
    return null
  }
}

export async function writeBackup(
  folder: string,
  body: unknown,
  now: () => Date = () => new Date(),
): Promise<void> {
  const data = parsePortfolioData(body)
  const text = `${JSON.stringify(data, null, 1)}\n`
  await mkdir(folder, { recursive: true })
  const old = await readBackup(folder)
  // 交易變少可能是誤刪，或是換了一個還沒有資料的瀏覽器，先把舊的另外留一份
  if (old && countTrades(data) < countTrades(old)) {
    const time = now().toISOString().replaceAll(/[:.]/g, '-')
    await writeSafely(join(folder, `portfolio-before-${time}.json`), `${JSON.stringify(old, null, 1)}\n`)
  }
  await writeSafely(join(folder, LATEST), text)
  await writeSafely(join(folder, `portfolio-${todayInTaipei(now())}.json`), text)

  const daily = (await readdir(folder)).filter((name) => /^portfolio-\d{4}-\d{2}-\d{2}\.json$/.test(name))
  for (const name of daily.sort().slice(0, -KEEP)) await rm(join(folder, name))
}
