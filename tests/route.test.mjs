import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ETF_SUGGESTIONS,
  PORTFOLIO_SUGGESTIONS,
  suggestionsFor,
} from '../src/lib/questions.ts'
import {
  isDetail,
  modeOf,
  parseRoute,
  routeTo,
  routeToRanking,
  routeToSector,
  viewsFor,
} from '../src/lib/route.ts'

const local = (hash) => parseRoute(hash, 'local')
const stock = (code, view = 'overview') => ({ page: 'stock', code, view })
const idsOf = (item, edition, hasUsData) => viewsFor(item, edition, hasUsData).map(({ id }) => id)
const TWSE = { market: 'twse', kind: 'stock' }

test('網址記錄股票代號和分頁，舊網址繼續可用', () => {
  assert.deepEqual(local(''), { page: 'home' })
  assert.deepEqual(local('#/unknown'), { page: 'home' })
  assert.deepEqual(local('#%E0%A4%A'), { page: 'home' })
  assert.deepEqual(local('#2330/revenue'), stock('2330', 'revenue'))
  assert.deepEqual(local('#00400a'), stock('00400A'))
  assert.deepEqual(local('#2317/unknown'), stock('2317'))
  assert.deepEqual(local('#brk.b'), stock('BRK.B'))
  for (const { id } of viewsFor(TWSE, 'local')) {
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

test('首頁各區塊的詳細內容有自己的網址，不認得的部分使用預設值', () => {
  assert.deepEqual(local('#/index/twse'), { page: 'index', id: 'twse' })
  assert.deepEqual(local('#/index/unknown'), { page: 'home' })
  assert.deepEqual(local(routeToRanking('down')), { page: 'ranking', id: 'down', market: 'all' })
  assert.deepEqual(local(routeToRanking('amount', 'tpex')), { page: 'ranking', id: 'amount', market: 'tpex' })
  assert.deepEqual(local('#/ranking/x?market=us'), { page: 'ranking', id: 'up', market: 'all' })
  assert.deepEqual(local('#/sectors'), { page: 'sectors', name: null })
  assert.deepEqual(local(routeToSector('半導體')), { page: 'sectors', name: '半導體' })
  assert.deepEqual(local('#/sectors/%E0%A4%A'), { page: 'sectors', name: null })
  assert.deepEqual(local('#/upcoming'), { page: 'upcoming' })
  assert.deepEqual(local('#/watchlist/us'), { page: 'watchlist', market: 'us' })
  assert.equal(modeOf(local('#/watchlist/us')), 'us')
  assert.equal(modeOf(local('#/sectors')), 'home')
  assert.ok(isDetail(local('#/upcoming')) && !isDetail(local('')) && !isDetail(local('#2330')))
})

test('公開版可以打開台股的詳細內容，美股指數和匯率不行', () => {
  assert.deepEqual(parseRoute('#/index/tpex', 'public'), { page: 'index', id: 'tpex' })
  assert.deepEqual(parseRoute('#/index/sp500', 'public'), { page: 'home' })
  assert.deepEqual(parseRoute('#/index/usdtwd', 'public'), { page: 'home' })
  assert.deepEqual(parseRoute('#/watchlist/us', 'public'), { page: 'watchlist', market: 'tw' })
})

test('沒有打開 FinMind 的公開版，網址不能打開美股、ETF 比較和投資組合', () => {
  for (const hash of ['#AAPL', '#/etf', '#/portfolio', '#/recurring', '#/dividends']) {
    assert.deepEqual(parseRoute(hash, 'public'), { page: 'home' }, hash)
  }
  assert.equal(parseRoute('#0050?from=portfolio', 'public').from, undefined)
})

test('每種股票只顯示有資料的分頁，上市三大法人只在本機版', () => {
  assert.deepEqual(idsOf(TWSE, 'local'), [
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
  assert.deepEqual(idsOf(TWSE, 'public'), ['overview', 'valuation', 'revenue', 'eps'])
  assert.deepEqual(idsOf({ market: 'twse', kind: 'etf' }, 'local'), [
    'overview',
    'institutional',
    'margin',
    'dividends',
    'profile',
    'compare',
  ])
  assert.ok(!idsOf({ market: 'twse', kind: 'etf' }, 'public').includes('profile'))
  // 上櫃股票的三大法人有開放資料，公開版也能顯示
  assert.ok(idsOf({ market: 'tpex', kind: 'stock' }, 'public').includes('institutional'))
  assert.deepEqual(idsOf({ market: 'us', kind: 'stock' }, 'local'), ['overview', 'dividends', 'compare'])
  assert.deepEqual(idsOf({ market: 'us', kind: 'stock' }, 'public'), ['overview'])
})

test('打開 FinMind 的公開版有美股和 ETF 比較，沒有投資組合和美股指數', () => {
  const open = (hash) => parseRoute(hash, 'open')
  assert.deepEqual(open('#AAPL'), stock('AAPL'))
  assert.deepEqual(open('#/etf'), { page: 'etf' })
  assert.deepEqual(open('#/watchlist/us'), { page: 'watchlist', market: 'us' })
  assert.equal(open('#0050?from=etf').from, 'etf')
  assert.equal(open('#0050?from=portfolio').from, undefined)
  for (const hash of ['#/portfolio', '#/recurring', '#/dividends', '#/index/sp500', '#/index/usdtwd', '#%5EGSPC']) {
    assert.deepEqual(open(hash), { page: 'home' }, hash)
  }
})

test('打開 FinMind 的公開版多了融資融券、股利和財報，美股只有走勢圖', () => {
  assert.deepEqual(idsOf(TWSE, 'open'), [
    'overview',
    'valuation',
    'revenue',
    'eps',
    'margin',
    'dividends',
    'financials',
  ])
  assert.ok(idsOf({ market: 'tpex', kind: 'stock' }, 'open').includes('institutional'))
  assert.deepEqual(idsOf({ market: 'twse', kind: 'etf' }, 'open'), ['overview', 'margin', 'dividends'])
  for (const kind of ['stock', 'etf']) {
    assert.deepEqual(idsOf({ market: 'us', kind, code: 'VOO' }, 'open', true), ['overview'])
  }
})

test('美股的本益比、EPS 和財報，設定 key 後才顯示', () => {
  const us = (kind, code) => ({ market: 'us', kind, code })
  assert.deepEqual(idsOf(us('stock', 'AAPL'), 'local', false), ['overview', 'dividends', 'compare'])
  assert.deepEqual(idsOf(us('stock', 'AAPL'), 'local', true), [
    'overview',
    'valuation',
    'eps',
    'dividends',
    'financials',
    'compare',
  ])
  assert.deepEqual(idsOf(us('etf', 'QQQ'), 'local', true), ['overview', 'dividends', 'profile', 'compare'])
  assert.deepEqual(idsOf(us('stock', '^GSPC'), 'local', true), ['overview', 'dividends', 'compare'])
})

test('每個功能都有不重複的建議問題', () => {
  const views = idsOf(TWSE, 'local')
  const lists = [
    ...views.map((id) => suggestionsFor(TWSE, id, views)),
    ETF_SUGGESTIONS,
    PORTFOLIO_SUGGESTIONS,
  ]
  for (const list of lists) {
    const labels = list.map(({ label }) => label)
    assert.ok(labels.length >= 2)
    assert.equal(new Set(labels).size, labels.length)
  }
})

test('「整理近況重點」只要求說明有資料的項目', () => {
  const ask = (stock, edition) => suggestionsFor(stock, 'overview', idsOf(stock, edition))[0].question
  assert.match(ask(TWSE, 'local'), /本益比、營收、EPS、三大法人、配息/)
  assert.doesNotMatch(ask(TWSE, 'public'), /三大法人|配息/)
  assert.match(ask({ market: 'us', kind: 'stock' }, 'local'), /依序說明股價與均線、配息，/)
})
