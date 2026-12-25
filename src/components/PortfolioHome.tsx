import { useEffect, useState } from 'react'
import { loadBackup, startBackup } from '../lib/backup.ts'
import type { Directory } from '../lib/directory.ts'
import { addPortfolio, mergePortfolios } from '../lib/portfolioActions.ts'
import type { PortfolioData } from '../lib/portfolioFile.ts'
import { NameDialog } from './NameDialog.tsx'
import { ImportButton } from './PortfolioMenu.tsx'
import { PortfolioPage } from './PortfolioPage.tsx'
import { useActivePortfolio } from './PortfolioPanel.tsx'

// 進入投資組合之後才會修改，所以在這裡開始備份就夠了
startBackup()

/** 還沒有投資組合時的說明，有的話顯示選中的那一個 */
export function PortfolioHome({ directory, asking, onCloseAssistant }: {
  directory: Directory
  asking: boolean
  onCloseAssistant: () => void
}) {
  const active = useActivePortfolio()
  const [adding, setAdding] = useState(false)
  const [backup, setBackup] = useState<PortfolioData | null>(null)
  const isEmpty = active === undefined

  useEffect(() => {
    if (isEmpty) void loadBackup().then(setBackup)
  }, [isEmpty])

  if (active) {
    return (
      <PortfolioPage
        key={active.id}
        portfolio={active}
        directory={directory}
        asking={asking}
        onCloseAssistant={onCloseAssistant}
      />
    )
  }
  return (
    <main className="stage">
      <div className="message empty">
        <h1>投資組合</h1>
        <p>記錄台股和美股的交易，就能看到台幣合計的市值、損益、股利和年化報酬率。</p>
        <p className="muted">資料只存在這個瀏覽器，並備份在這台電腦的 local/backup 資料夾，不會上傳。</p>
        <div className="empty-actions">
          <button type="button" className="button primary" onClick={() => setAdding(true)}>
            ＋ 新增投資組合
          </button>
          <ImportButton className="button" />
        </div>
        {backup && (
          <p className="notice">
            這台電腦有 {backup.updatedAt.slice(0, 10) || '先前'} 的備份，共 {backup.portfolios.length}{' '}
            個投資組合。
            <button type="button" onClick={() => mergePortfolios(backup)}>
              從備份還原
            </button>
          </p>
        )}
      </div>
      {adding && (
        <NameDialog title="新增投資組合" onSave={addPortfolio} onClose={() => setAdding(false)} />
      )}
    </main>
  )
}
