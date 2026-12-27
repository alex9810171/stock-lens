import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

/** 實際建置一次公開版，檢查瀏覽器會下載到的所有程式 */
async function buildPublic(folder, env) {
  const saved = process.env.VITE_PUBLIC_FINMIND
  if (env === undefined) delete process.env.VITE_PUBLIC_FINMIND
  else process.env.VITE_PUBLIC_FINMIND = env
  try {
    await build({
      root: fileURLToPath(new URL('..', import.meta.url)),
      logLevel: 'error',
      publicDir: false,
      build: { outDir: folder, emptyOutDir: true },
    })
  } finally {
    if (saved === undefined) delete process.env.VITE_PUBLIC_FINMIND
    else process.env.VITE_PUBLIC_FINMIND = saved
  }
  const files = await readdir(join(folder, 'assets'))
  const texts = await Promise.all(files.map((name) => readFile(join(folder, 'assets', name), 'utf8')))
  return { files, text: texts.join('\n') }
}

let folder
before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'stock-lens-build-'))
})
after(() => rm(folder, { recursive: true }))

/** 只有本機版才能有的程式：美股、投資組合、本機資料服務，以及沒有授權公開的資料 */
const LOCAL_ONLY = {
  美股資料: ['USStockPrice', 'USStockInfo', 'Vanguard'],
  定期定額試算和股利行事曆: ['每月投入', '全年股利'],
  投資組合: ['stock-lens:portfolios', '記錄交易', '未實現損益', 'XIRR'],
  本機資料服務: ['/api/finmind', '/api/portfolio', '/api/saved', '/api/services'],
  需要個人key的服務: ['etf-details', 'INCOME_STATEMENT', '先前的問答', '投信投顧公會', '前十大持股'],
  需要授權的資料: [
    'TaiwanStockDividendResult',
    'TaiwanStockBalanceSheet',
    'TaiwanStockMarginPurchaseShortSale',
    'TaiwanExchangeRate',
  ],
}

for (const [name, env] of [
  ['預設', undefined],
  ['打開 FinMind 開關', 'true'],
]) {
  test(`公開版（${name}）不含美股、投資組合和沒有授權公開的資料`, async () => {
    const { files, text } = await buildPublic(folder, env)
    assert.ok(files.length > 3)
    // 確認真的讀到程式內容，不是因為檔案是空的才通過
    assert.ok(text.includes('市場總覽') && text.includes('政府資料開放授權條款'))
    for (const [kind, words] of Object.entries(LOCAL_ONLY)) {
      for (const word of words) assert.ok(!text.includes(word), `${kind}出現在公開版：${word}`)
    }
    // 分割紀錄用來換算歷史股價，只有打開開關時才查詢
    assert.equal(text.includes('TaiwanStockSplitPrice'), env === 'true')
  })
}
