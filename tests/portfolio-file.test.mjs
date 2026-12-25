import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { readBackup, writeBackup } from '../scripts/portfolio-backup.ts'
import { parsePortfolioData, readExport, toExport } from '../src/lib/portfolioFile.ts'
import { sharesBefore, splitRatio, suggestTrades } from '../src/lib/portfolioSuggestions.ts'

let id = 0
const newId = () => String((id += 1))
const trade = (date, code, kind, fields) => ({ id: newId(), date, code, kind, rate: 1, ...fields })
const buy = (date, code, shares, price = 100, extra) =>
  trade(date, code, 'buy', { shares, price, fee: 0, tax: 0, ...extra })
const data = (...trades) => ({
  version: 1,
  portfolios: [{ id: 'a', name: '存股', trades }],
  fees: { discount: 0.6, minimum: 1 },
  updatedAt: '2026-12-25T00:00:00.000Z',
})

test('匯出後再匯入，內容完全相同', () => {
  const original = data(
    buy('2026-01-05', '2330', 1000, 100, { note: '第一筆' }),
    trade('2026-02-05', '2330', 'cash', { amount: 5000, tax: 105 }),
    trade('2026-03-05', '2330', 'stock', { shares: 10 }),
    trade('2026-04-05', '2330', 'split', { ratio: 4 }),
  )
  assert.deepEqual(readExport(toExport(original)), original)
})

test('匯入的檔案有問題時整份拒絕並說明，不會只匯入一部分', () => {
  assert.throws(() => readExport('不是 JSON'), /不是 stock-lens 匯出的檔案/)
  assert.throws(() => readExport('{"version":2,"portfolios":[]}'), /較新版本/)
  const broken = data(buy('2026-01-05', '2330', 1000), buy('2026-13-45', '2330', 1000))
  assert.throws(() => readExport(JSON.stringify(broken)), /有 1 筆內容不完整/)
  const oversold = data(trade('2026-01-05', '2330', 'sell', { shares: 5, price: 1, fee: 0, tax: 0 }))
  assert.throws(() => readExport(JSON.stringify(oversold)), /「存股」的交易紀錄有問題/)
})

test('瀏覽器裡的內容損毀時使用預設值', () => {
  for (const value of [undefined, null, 'x', { portfolios: 'x', fees: { discount: 5 } }]) {
    const parsed = parsePortfolioData(value)
    assert.deepEqual([parsed.portfolios, parsed.fees], [[], { discount: 1, minimum: 20 }])
  }
})

test('本機備份：保留每天一份，交易變少時另外留下舊的', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'stock-lens-'))
  const at = (text) => () => new Date(text)
  assert.equal(await readBackup(folder), null)
  const full = data(buy('2026-01-05', '2330', 1), buy('2026-01-06', '2330', 1))
  await writeBackup(folder, full, at('2026-12-24T10:00:00+08:00'))
  await writeBackup(folder, full, at('2026-12-25T10:00:00+08:00'))
  assert.deepEqual((await readdir(folder)).sort(), [
    'portfolio-2026-12-24.json',
    'portfolio-2026-12-25.json',
    'portfolio.json',
  ])
  await writeBackup(folder, data(), at('2026-12-25T11:00:00+08:00'))
  const kept = (await readdir(folder)).find((name) => name.startsWith('portfolio-before-'))
  assert.ok(kept)
  assert.equal((await readBackup(folder)).portfolios[0].trades.length, 0)
  await rm(folder, { recursive: true })
})

const dividend = (date, value, kind = '息', before = 100) => ({ date, kind, before, after: before - value, value })
const events = (code, dividends, splits = []) => new Map([[code, { dividends, splits }]])
const suggest = (trades, map, rate = () => 30) =>
  suggestTrades(trades, map, rate, newId).map(({ id: _, ...rest }) => rest)

test('找出還沒記錄的配息和分割，股數用除息前一天的持股', () => {
  const trades = [buy('2026-01-05', '2330', 1000), buy('2026-06-16', '2330', 500)]
  const map = events(
    '2330',
    [dividend('2025-12-16', 5), dividend('2026-03-16', 5), dividend('2026-06-16', 6)],
    [{ date: '2026-09-01', before: 100, after: 25 }],
  )
  assert.deepEqual(suggest(trades, map), [
    { date: '2026-03-16', code: '2330', rate: 1, kind: 'cash', amount: 5000, tax: 0 },
    // 除息當天才買的 500 股沒有這次股利
    { date: '2026-06-16', code: '2330', rate: 1, kind: 'cash', amount: 6000, tax: 0 },
    { date: '2026-09-01', code: '2330', rate: 1, kind: 'split', ratio: 4 },
  ])
})

test('分割比例由四捨五入過的參考價還原成整數', () => {
  // 2025 到 2026 年實際的分割、反分割和面額變更
  const cases = [
    [188.65, 47.16, 4],
    [443.15, 20.14, 22],
    [109.5, 27.38, 4],
    [90.6, 36.24, 2.5],
    [214.75, 26.84, 8],
    [3.28, 22.96, 0.142857],
    [2.04, 12.23, 0.166667],
    [245.3, 35.04, 7],
  ]
  for (const [before, after, ratio] of cases) assert.equal(splitRatio(before, after), ratio, `${before} → ${after}`)
})

test('台股現金股利捨去到元，美股到分', () => {
  const trades = [buy('2026-01-05', '2330', 200)]
  const [cash] = suggest(trades, events('2330', [dividend('2026-03-17', 6.00003573)]))
  assert.equal(cash.amount, 1200)
})

test('已經記錄的不再建議，一筆紀錄只對應一次配息', () => {
  const trades = [
    buy('2026-01-05', '00878', 1000),
    trade('2026-04-10', '00878', 'cash', { amount: 400, tax: 0 }),
  ]
  const map = events('00878', [dividend('2026-03-16', 0.4), dividend('2026-04-16', 0.4)])
  assert.deepEqual(suggest(trades, map).map(({ date }) => date), ['2026-04-16'])
})

test('分割之後的配息用分割後的股數，配股換算成股數', () => {
  const trades = [buy('2026-01-05', '0050', 100)]
  const map = events('0050', [dividend('2026-07-01', 1), dividend('2026-08-03', 10, '權', 110)], [
    { date: '2026-06-18', before: 188, after: 47 },
  ])
  assert.deepEqual(suggest(trades, map).map(({ kind, amount, shares, ratio }) => [kind, amount ?? shares ?? ratio]), [
    ['split', 4],
    ['cash', 400],
    // 參考價 110 → 100，每股配 0.1 股
    ['stock', 40],
  ])
})

test('美股配息先扣 30% 稅並附上匯率，查不到匯率或已經賣光時不建議', () => {
  const trades = [buy('2026-01-05', 'AAPL', 10, 200, { rate: 31 })]
  const map = events('AAPL', [dividend('2026-05-11', 0.26)])
  assert.deepEqual(suggest(trades, map), [
    { date: '2026-05-11', code: 'AAPL', rate: 30, kind: 'cash', amount: 2.6, tax: 0.78 },
  ])
  assert.deepEqual(suggest(trades, map, () => undefined), [])
  const sold = [...trades, trade('2026-02-05', 'AAPL', 'sell', { shares: 10, price: 210, fee: 0, tax: 0 })]
  assert.deepEqual(suggest(sold, map), [])
  assert.equal(sharesBefore(sold, 'AAPL', '2026-02-05'), 10)
  assert.equal(sharesBefore(sold, 'AAPL', '2026-02-06'), 0)
})
