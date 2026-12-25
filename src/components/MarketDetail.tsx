import type { Directory } from '../lib/directory.ts'
import type { DetailRoute } from '../lib/route.ts'
import { IndexPage } from './IndexPage.tsx'
import { RankingPage } from './RankingPage.tsx'
import { SectorPage, SectorsPage } from './SectorPage.tsx'
import { UpcomingPage } from './UpcomingPage.tsx'
import { WatchlistPage } from './WatchlistPage.tsx'

/** 從首頁各區塊點進來的詳細內容。點了才載入，首頁不會變慢 */
export function MarketDetail({ route, directory }: { route: DetailRoute; directory: Directory }) {
  switch (route.page) {
    case 'index':
      return <IndexPage id={route.id} directory={directory} />
    case 'ranking':
      return <RankingPage id={route.id} market={route.market} directory={directory} />
    case 'sectors':
      return route.name ? (
        <SectorPage key={route.name} name={route.name} directory={directory} />
      ) : (
        <SectorsPage directory={directory} />
      )
    case 'upcoming':
      return <UpcomingPage directory={directory} />
    case 'watchlist':
      return <WatchlistPage key={route.market} market={route.market} directory={directory} />
  }
}
