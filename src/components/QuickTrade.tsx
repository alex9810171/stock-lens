import { useState } from 'react'
import type { Directory } from '../lib/directory.ts'
import { addPortfolio } from '../lib/portfolioActions.ts'
import { startBackup } from '../lib/backup.ts'
import { NameDialog } from './NameDialog.tsx'
import { useActivePortfolio } from './PortfolioPanel.tsx'
import { TradeDialog } from './TradeDialog.tsx'

startBackup()

/** 從個股頁記錄交易，存進目前選擇的投資組合。還沒有組合時先建立一個 */
export function QuickTrade({ code, directory }: { code: string; directory: Directory }) {
  const portfolio = useActivePortfolio()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        className="button"
        title={portfolio && `存進「${portfolio.name}」`}
        onClick={() => setOpen(true)}
      >
        ＋ 記錄交易
      </button>
      {open &&
        (portfolio ? (
          <TradeDialog
            portfolio={portfolio}
            directory={directory}
            code={code}
            onClose={() => setOpen(false)}
          />
        ) : (
          // 存檔後 portfolio 會出現，畫面接著換成記錄交易的視窗
          <NameDialog
            title="先建立一個投資組合"
            initial="我的投資組合"
            onSave={addPortfolio}
            onClose={() => setOpen(portfolio !== undefined)}
          />
        ))}
    </>
  )
}
