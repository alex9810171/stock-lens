// 從 GitHub 的 data 分支取得累積的資料，再轉成網站讀取的格式。啟動本機網站時會自動執行。
// 沒有網路或還沒有 data 分支時，使用電腦上原有的資料，不影響網站啟動。
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSiteData } from './build-stock-files.ts'

const project = fileURLToPath(new URL('..', import.meta.url))
const data = join(project, 'data')

const git = (...args: string[]) =>
  execFileSync('git', args, {
    cwd: project,
    stdio: ['ignore', 'ignore', 'pipe'],
    timeout: 60_000,
    // 需要登入時直接失敗，不要跳出視窗或停下來等待輸入
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
  })

try {
  if (existsSync(join(data, '.git'))) {
    git('-C', data, 'pull', '--ff-only', '--quiet')
  } else if (!existsSync(data)) {
    git('fetch', '--quiet', 'origin', 'data')
    git('worktree', 'prune')
    // data 分支放在自己的資料夾，不必切換 main。本機還沒有這個分支時，git 會從 origin/data 建立
    git('worktree', 'add', '--quiet', data, 'data')
  }
} catch (error) {
  const lines = String((error as { stderr?: unknown }).stderr ?? error).trim().split('\n')
  const reason = lines.find((line) => line.startsWith('fatal:')) ?? lines[0]
  console.warn(`沒有更新累積的資料，使用電腦上原有的資料：${reason}`)
}

try {
  await buildSiteData()
} catch (error) {
  console.warn(error instanceof Error ? error.message : error)
}
