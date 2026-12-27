// 不是每個版本都有的畫面。條件要直接寫在 import 前面，建置時才會整個移除。
// 有 VITE_PUBLIC_FINMIND 的，公開版打開 FinMind 的開關時也有，其他只有本機版才有。
import { lazy } from 'react'

export const EtfPage =
  import.meta.env.DEV || import.meta.env.VITE_PUBLIC_FINMIND === 'true'
  ? lazy(() => import('../components/EtfPage.tsx').then((module) => ({ default: module.EtfPage })))
  : null

export const EtfPanel =
  import.meta.env.DEV || import.meta.env.VITE_PUBLIC_FINMIND === 'true'
  ? lazy(() => import('../components/EtfPanel.tsx').then((module) => ({ default: module.EtfPanel })))
  : null

export const DividendPage = import.meta.env.DEV
  ? lazy(() =>
      import('../components/DividendPage.tsx').then((module) => ({ default: module.DividendPage })),
    )
  : null

export const RecurringPage = import.meta.env.DEV
  ? lazy(() =>
      import('../components/RecurringPage.tsx').then((module) => ({ default: module.RecurringPage })),
    )
  : null

export const PortfolioHome = import.meta.env.DEV
  ? lazy(() =>
      import('../components/PortfolioHome.tsx').then((module) => ({ default: module.PortfolioHome })),
    )
  : null

export const PortfolioPanel = import.meta.env.DEV
  ? lazy(() =>
      import('../components/PortfolioPanel.tsx').then((module) => ({ default: module.PortfolioPanel })),
    )
  : null

// 個股頁中需要歷史資料的分頁
export const MarginSection =
  import.meta.env.DEV || import.meta.env.VITE_PUBLIC_FINMIND === 'true'
  ? lazy(() =>
      import('../components/MarginSection.tsx').then((module) => ({ default: module.MarginSection })),
    )
  : null
export const DividendSection =
  import.meta.env.DEV || import.meta.env.VITE_PUBLIC_FINMIND === 'true'
  ? lazy(() =>
      import('../components/DividendSection.tsx').then((module) => ({
        default: module.DividendSection,
      })),
    )
  : null
export const FinancialSection =
  import.meta.env.DEV || import.meta.env.VITE_PUBLIC_FINMIND === 'true'
  ? lazy(() =>
      import('../components/FinancialSection.tsx').then((module) => ({
        default: module.FinancialSection,
      })),
    )
  : null
export const EtfProfileSection = import.meta.env.DEV
  ? lazy(() =>
      import('../components/EtfProfileSection.tsx').then((module) => ({
        default: module.EtfProfileSection,
      })),
    )
  : null
export const CompareSection = import.meta.env.DEV
  ? lazy(() =>
      import('../components/CompareSection.tsx').then((module) => ({
        default: module.CompareSection,
      })),
    )
  : null

/** 首頁的投資組合摘要 */
export const HomePortfolios = import.meta.env.DEV
  ? lazy(() =>
      import('../components/HomePortfolios.tsx').then((module) => ({ default: module.HomePortfolios })),
    )
  : null

/** 個股頁的「記錄交易」 */
export const QuickTrade = import.meta.env.DEV
  ? lazy(() =>
      import('../components/QuickTrade.tsx').then((module) => ({ default: module.QuickTrade })),
    )
  : null
