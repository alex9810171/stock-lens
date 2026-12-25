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

const local = (hash) => parseRoute(hash, true)
const stock = (code, view = 'overview') => ({ page: 'stock', code, view })
const idsOf = (item, isLocal, hasUsData) => viewsFor(item, isLocal, hasUsData).map(({ id }) => id)
const TWSE = { market: 'twse', kind: 'stock' }

test('網址記錄股票代號和分頁，舊網址繼續可用', () => {
  assert.deepEqual(local(''), { page: 'home' })
  assert.deepEqual(local('#/unknown'), { page: 'home' })
  assert.deepEqual(local('#%E0%A4%A'), { page: 'home' })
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
  assert.deepEqual(parseRoute('#/index/tpex', false), { page: 'index', id: 'tpex' })
  assert.deepEqual(parseRoute('#/index/sp500', false), { page: 'home' })
  assert.deepEqual(parseRoute('#/index/usdtwd', false), { page: 'home' })
  assert.deepEqual(parseRoute('#/watchlist/us', false), { page: 'watchlist', market: 'tw' })
})

test('公開版的網址不能打開美股、ETF 表現和投資組合', () => {
  for (const hash of ['#AAPL', '#/etf', '#/portfolio', '#/recurring', '#/dividends']) {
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
    'profile',
    'compare',
  ])
  assert.ok(!idsOf({ market: 'twse', kind: 'etf' }, false).includes('profile'))
  // 上櫃股票的三大法人有開放資料，公開版也能顯示
  assert.ok(idsOf({ market: 'tpex', kind: 'stock' }, false).includes('institutional'))
  assert.deepEqual(idsOf({ market: 'us', kind: 'stock' }, true), ['overview', 'dividends', 'compare'])
  assert.deepEqual(idsOf({ market: 'us', kind: 'stock' }, false), ['overview'])
})

test('美股的本益比、EPS 和財報，設定 key 後才顯示', () => {
  const us = (kind, code) => ({ market: 'us', kind, code })
  assert.deepEqual(idsOf(us('stock', 'AAPL'), true, false), ['overview', 'dividends', 'compare'])
  assert.deepEqual(idsOf(us('stock', 'AAPL'), true, true), [
    'overview',
    'valuation',
    'eps',
    'dividends',
    'financials',
    'compare',
  ])
  assert.deepEqual(idsOf(us('etf', 'QQQ'), true, true), ['overview', 'dividends', 'profile', 'compare'])
  assert.deepEqual(idsOf(us('stock', '^GSPC'), true, true), ['overview', 'dividends', 'compare'])
})

test('每個功能都有不重複的建議問題', () => {
  const views = idsOf(TWSE, true)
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
  const ask = (stock, isLocal) => suggestionsFor(stock, 'overview', idsOf(stock, isLocal))[0].question
  assert.match(ask(TWSE, true), /本益比、營收、EPS、三大法人、配息/)
  assert.doesNotMatch(ask(TWSE, false), /三大法人|配息/)
  assert.match(ask({ market: 'us', kind: 'stock' }, true), /依序說明股價與均線、配息，/)
})
