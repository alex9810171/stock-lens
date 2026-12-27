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

/** 只有本機版才能有的程式：投資組合、本機資料服務、個人的 key，以及沒有授權公開的資料 */
const LOCAL_ONLY = {
  定期定額試算和股利行事曆: ['每月投入', '全年股利'],
  投資組合: ['stock-lens:portfolios', '記錄交易', '未實現損益', 'XIRR'],
  本機資料服務: ['/api/finmind', '/api/portfolio', '/api/saved', '/api/services'],
  需要個人key的服務: ['etf-details', 'INCOME_STATEMENT', '先前的問答', '投信投顧公會', '前十大持股'],
  匯率: ['TaiwanExchangeRate'],
}

/** 使用者決定打開 FinMind 的開關後，公開版才能有的程式。沒有打開時不能包含 */
const NEEDS_SWITCH = {
  分割和減資: ['TaiwanStockSplitPrice', 'TaiwanStockCapitalReductionReferencePrice'],
  股利: ['TaiwanStockDividendResult', '近 1 年現金股利'],
  財報: ['TaiwanStockBalanceSheet', '資產總額'],
  融資融券: ['TaiwanStockMarginPurchaseShortSale', '可能不能信用交易'],
  美股: ['USStockPrice', 'USStockInfo', 'Vanguard'],
  ETF比較: ['請在左側勾選要比較的'],
}

for (const [name, env, isOpen] of [
  ['預設', undefined, false],
  // 只有寫成 true 才算打開
  ['開關寫成 1', '1', false],
  ['打開 FinMind 開關', 'true', true],
]) {
  test(`公開版（${name}）只包含可以公開的資料`, async () => {
    const { files, text } = await buildPublic(folder, env)
    assert.ok(files.length > 3)
    // 確認真的讀到程式內容，不是因為檔案是空的才通過
    assert.ok(text.includes('市場總覽') && text.includes('政府資料開放授權條款'))
    for (const [kind, words] of Object.entries(LOCAL_ONLY)) {
      for (const word of words) assert.ok(!text.includes(word), `${kind}出現在公開版：${word}`)
    }
    for (const [kind, words] of Object.entries(NEEDS_SWITCH)) {
      for (const word of words) assert.equal(text.includes(word), isOpen, `${kind}：${word}`)
    }
  })
}
