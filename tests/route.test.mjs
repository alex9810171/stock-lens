import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SUGGESTIONS } from '../src/lib/questions.ts'
import { modeOf, parseRoute, routeTo, viewsFor } from '../src/lib/route.ts'

const local = (hash) => parseRoute(hash, true)
const stock = (code, view = 'overview') => ({ page: 'stock', code, view })
const idsOf = (item, isLocal) => viewsFor(item, isLocal).map(({ id }) => id)
const TWSE = { market: 'twse', kind: 'stock' }

test('網址記錄股票代號和分頁，舊網址繼續可用', () => {
  assert.deepEqual(local(''), { page: 'home' })
  assert.deepEqual(local('#/unknown'), { page: 'home' })
  assert.deepEqual(local('#2330/revenue'), stock('2330', 'revenue'))
  assert.deepEqual(local('#00400a'), stock('00400A'))
  assert.deepEqual(local('#2317/unknown'), stock('2317'))
  assert.deepEqual(local('#brk.b'), stock('BRK.B'))
  for (const { id } of viewsFor(TWSE, true)) {
    assert.deepEqual(local(routeTo('2317', id)), stock('2317', id))
  }
})

test('記得從哪個畫面點進來，左側維持原本的清單', () => {
  const route = local(routeTo('0050', 'overview', 'etf'))
  assert.deepEqual(route, { ...stock('0050'), from: 'etf' })
  assert.equal(modeOf(route), 'etf')
  assert.equal(modeOf(local('#0050')), 'tw')
  assert.equal(modeOf(local('#AAPL')), 'us')
  assert.equal(modeOf(local('#/portfolio')), 'portfolio')
  assert.deepEqual(local(routeTo('^GSPC')), stock('^GSPC'))
})

test('公開版的網址不能打開美股、ETF 表現和投資組合', () => {
  for (const hash of ['#AAPL', '#/etf', '#/portfolio']) {
    assert.deepEqual(parseRoute(hash, false), { page: 'home' }, hash)
  }
  assert.equal(parseRoute('#0050?from=portfolio', false).from, undefined)
})

test('每種股票只顯示有資料的分頁，上市三大法人只在本機版', () => {
  assert.deepEqual(idsOf(TWSE, true), [
    'overview',
    'valuation',
    'revenue',
    'eps',
    'institutional',
    'margin',
    'dividends',
    'financials',
    'compare',
  ])
  assert.deepEqual(idsOf(TWSE, false), ['overview', 'valuation', 'revenue', 'eps'])
  assert.deepEqual(idsOf({ market: 'twse', kind: 'etf' }, true), [
    'overview',
    'institutional',
    'margin',
    'dividends',
    'compare',
  ])
  // 上櫃股票的三大法人有開放資料，公開版也能顯示
  assert.ok(idsOf({ market: 'tpex', kind: 'stock' }, false).includes('institutional'))
  assert.deepEqual(idsOf({ market: 'us', kind: 'stock' }, true), ['overview', 'dividends', 'compare'])
  assert.deepEqual(idsOf({ market: 'us', kind: 'stock' }, false), ['overview'])
})

test('每個功能都有不重複的建議問題', () => {
  for (const { id } of viewsFor(TWSE, true)) {
    const labels = SUGGESTIONS[id].map(({ label }) => label)
    assert.ok(labels.length >= 2, id)
    assert.equal(new Set(labels).size, labels.length, id)
  }
})
