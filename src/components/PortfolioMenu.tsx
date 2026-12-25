import { useRef, useState } from 'react'
import type { Directory } from '../lib/directory.ts'
import type { Portfolio } from '../lib/portfolio.ts'
import {
  exportPortfolios,
  importPortfolios,
  removePortfolio,
  renamePortfolio,
} from '../lib/portfolioActions.ts'
import { portfolioStore } from '../lib/portfolioStore.ts'
import { updateSettings } from '../lib/settings.ts'
import { useStore } from '../lib/storage.ts'
import { showToast } from '../lib/toast.ts'
import { CsvDialog } from './CsvDialog.tsx'
import { Dialog } from './Dialog.tsx'
import { Menu, MenuButton } from './Menu.tsx'
import { NameDialog } from './NameDialog.tsx'

/** 投資組合的其他功能 */
export function PortfolioMenu({ portfolio, directory }: { portfolio: Portfolio; directory: Directory }) {
  const [dialog, setDialog] = useState<'rename' | 'fees' | 'csv' | null>(null)
  return (
    <>
      <Menu label="更多 ▾">
        <MenuButton onClick={() => setDialog('rename')}>重新命名</MenuButton>
        <MenuButton onClick={() => setDialog('fees')}>手續費設定</MenuButton>
        <MenuButton
          onClick={() => {
            updateSettings({ planTarget: `portfolio:${portfolio.id}` })
            location.hash = '#/recurring'
          }}
        >
          定期定額試算
        </MenuButton>
        <MenuButton
          onClick={() => {
            location.hash = '#/dividends'
          }}
        >
          股利行事曆
        </MenuButton>
        <hr />
        <MenuButton onClick={() => setDialog('csv')}>匯入交易（CSV）</MenuButton>
        <MenuButton onClick={exportPortfolios}>匯出全部組合</MenuButton>
        <ImportButton />
        <hr />
        <MenuButton onClick={() => removePortfolio(portfolio.id)}>刪除「{portfolio.name}」</MenuButton>
      </Menu>
      {dialog === 'rename' && (
        <NameDialog
          title="重新命名"
          initial={portfolio.name}
          onSave={(name) => renamePortfolio(portfolio.id, name)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'fees' && <FeeDialog onClose={() => setDialog(null)} />}
      {dialog === 'csv' && (
        <CsvDialog portfolio={portfolio} directory={directory} onClose={() => setDialog(null)} />
      )}
    </>
  )
}

/** 選擇匯出的檔案並匯入 */
export function ImportButton({ className = 'menu-item' }: { className?: string }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button type="button" className={className} onClick={() => input.current?.click()}>
        匯入備份檔
      </button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          // 清空後，選同一個檔案才會再觸發
          event.target.value = ''
          if (!file) return
          importPortfolios(file).catch((error: unknown) =>
            showToast(error instanceof Error ? error.message : '匯入失敗。'),
          )
        }}
      />
    </>
  )
}

function FeeDialog({ onClose }: { onClose: () => void }) {
  const { fees } = useStore(portfolioStore)
  const [discount, setDiscount] = useState(String(Number((fees.discount * 10).toFixed(2))))
  const [minimum, setMinimum] = useState(String(fees.minimum))
  const values = { discount: Number(discount) / 10, minimum: Number(minimum) }
  const isValid = values.discount > 0 && values.discount <= 1 && values.minimum >= 0 && minimum !== ''
  return (
    <Dialog title="手續費設定" onClose={onClose}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          if (!isValid) return
          portfolioStore.set((data) => ({ ...data, fees: values, updatedAt: new Date().toISOString() }))
          showToast('已儲存，之後記錄的台股交易會使用新的設定。')
          onClose()
        }}
      >
        <p className="muted">
          台股手續費是成交金額的 0.1425% 乘上折扣。交易稅由賣方支付：股票 0.3%、ETF 0.1%，債券 ETF 到
          2026 年底免稅。已經記錄的交易不會改變。
        </p>
        <div className="fields">
          <label className="field">
            <span>折扣（折）</span>
            <input
              type="number"
              min="0.1"
              max="10"
              step="0.01"
              inputMode="decimal"
              value={discount}
              onChange={(event) => setDiscount(event.target.value)}
            />
            <small>例如 6 折填 6，沒有折扣填 10</small>
          </label>
          <label className="field">
            <span>每筆最低（元）</span>
            <input
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              value={minimum}
              onChange={(event) => setMinimum(event.target.value)}
            />
            <small>多數券商整股是 20 元，零股可能是 1 元</small>
          </label>
        </div>
        <div className="form-actions">
          <button type="button" className="button" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="button primary" disabled={!isValid}>
            儲存
          </button>
        </div>
      </form>
    </Dialog>
  )
}
