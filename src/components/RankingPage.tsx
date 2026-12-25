import { useMemo } from 'react'
import type { Directory } from '../lib/directory.ts'
import { latestStocks, RANKINGS, rankStocks, type RankingId } from '../lib/marketFile.ts'
import { loadQuotesFile } from '../lib/quotes.ts'
import { routeToRanking, type RankingMarket } from '../lib/route.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { ChoiceButtons } from './ChoiceButtons.tsx'
import { QuoteTable } from './QuoteTable.tsx'
import { MARKETS } from './ScreenerPage.tsx'

interface Props {
  id: RankingId
  market: RankingMarket
  directory: Directory
}

/** 完整的台股排行。選擇的排行和市場記在網址，重新整理或返回時不變 */
export function RankingPage({ id, market, directory }: Props) {
  const { data: quotes } = useLoaded(loadQuotesFile)
  const day = useMemo(
    () => (quotes && directory.status !== 'loading' ? latestStocks(quotes, directory.find) : null),
    [quotes, directory],
  )
  const rows = useMemo(
    () =>
      rankStocks(
        (day?.rows ?? []).filter(({ stock }) => market === 'all' || stock.market === market),
        id,
      ),
    [day, id, market],
  )
  // 用取代的方式換網址，按上一頁才會直接回到首頁
  const show = (nextId: RankingId, nextMarket: RankingMarket) =>
    location.replace(routeToRanking(nextId, nextMarket))

  return (
    <main className="stage">
      <div className="quote">
        <h1>台股排行</h1>
        {day && <span className="muted">{day.date} 收盤</span>}
        <div className="actions">
          <a className="button" href="#">
            ← 市場總覽
          </a>
        </div>
      </div>
      <div className="view">
        <div className="window">
          <div className="window-head">
            <ChoiceButtons
              label="排行種類"
              options={RANKINGS.map(({ id: value, label }) => ({ value, label }))}
              value={id}
              onChange={(value) => show(value, market)}
            />
            <ChoiceButtons
              label="市場"
              options={MARKETS}
              value={market}
              onChange={(value) => show(id, value)}
            />
          </div>
          {rows.length === 0 ? (
            <p className="muted">{day ? '目前沒有符合的股票。' : '載入中…'}</p>
          ) : (
            <>
              <p role="status">
                共 <b>{rows.length}</b> 檔，由{id === 'down' ? '跌幅' : ''}大到小
              </p>
              <QuoteTable key={`${id}/${market}`} rows={rows} />
            </>
          )}
          <p className="muted note">
            {id === 'up' || id === 'down'
              ? '只看普通股，不含 ETF、特別股和存託憑證。成交金額未滿 1,000 萬元的不列入，因為少數幾張就能拉動股價。'
              : '包含股票和 ETF。'}
            只列出數字，不代表建議買賣。
          </p>
        </div>
      </div>
    </main>
  )
}
