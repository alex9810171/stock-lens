import { useState } from 'react'
import { todayInTaipei } from '../lib/dates.ts'
import { loadUs, stockOf, type Directory } from '../lib/directory.ts'
import { TRADE_NAMES, type Portfolio } from '../lib/portfolio.ts'
import { downloadFile } from '../lib/portfolioActions.ts'
import { changeTrades, newId, portfolioStore } from '../lib/portfolioStore.ts'
import { useStore } from '../lib/storage.ts'
import { showToast } from '../lib/toast.ts'
import { CSV_TEMPLATE, describeTrade, previewCsv, type CsvPreview } from '../lib/tradeCsv.ts'
import { useRates } from '../lib/useRates.ts'
import { DataTable } from './DataTable.tsx'
import { Dialog } from './Dialog.tsx'

interface Props {
  portfolio: Portfolio
  directory: Directory
  onClose: () => void
}

/** Excel 另存的 CSV 可能是 Big5，不是 UTF-8 時改用 Big5 讀取 */
async function readText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer()
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    return new TextDecoder('big5').decode(buffer)
  }
}

/** 匯入 CSV：選擇檔案 → 預覽並標出有問題的列 → 確認後才寫入 */
export function CsvDialog({ portfolio, directory, onClose }: Props) {
  const { fees } = useStore(portfolioStore)
  const rates = useRates(true)
  const [preview, setPreview] = useState<CsvPreview | null>(null)
  const [fileName, setFileName] = useState('')
  const [problem, setProblem] = useState<string | null>(null)

  async function open(file: File) {
    setProblem(null)
    setPreview(null)
    setFileName(file.name)
    loadUs()
    try {
      const text = await readText(file)
      setPreview(
        previewCsv(text, {
          today: todayInTaipei(),
          fees,
          isKnown: (code) => directory.find(code) !== undefined,
          rateOn: rates.on,
          newId,
          existing: portfolio.trades,
        }),
      )
    } catch (error) {
      setProblem(error instanceof Error ? error.message : '檔案讀取失敗。')
    }
  }

  function save() {
    if (!preview) return
    const before = portfolio.trades
    changeTrades(portfolio.id, (trades) => [...trades, ...preview.valid])
    showToast(`已匯入 ${preview.valid.length} 筆交易。`, () => changeTrades(portfolio.id, () => before))
    onClose()
  }

  const rejected = preview ? preview.rows.length - preview.valid.length : 0
  return (
    <Dialog title={`匯入 CSV 到「${portfolio.name}」`} onClose={onClose} wide>
      <div className="form">
        <p className="muted">
          先下載範本，用 Excel 或 Google 試算表填好後存成 CSV。選擇檔案後會先預覽，按下匯入才會寫入。
        </p>
        <div className="csv-actions">
          <button
            type="button"
            className="button"
            onClick={() => downloadFile('stock-lens-交易範本.csv', CSV_TEMPLATE, 'text/csv')}
          >
            下載範本
          </button>
          <label className={rates.loading ? 'button file-button disabled' : 'button file-button primary'}>
            選擇 CSV 檔案
            <input
              type="file"
              accept=".csv,text/csv,text/plain"
              disabled={rates.loading}
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) void open(file)
              }}
            />
          </label>
          {fileName && <span className="muted">{fileName}</span>}
        </div>
        {problem && (
          <p className="form-problem" role="alert">
            {problem}
          </p>
        )}
        {preview && (
          <>
            <p role="status">
              共 {preview.rows.length} 列，可以匯入 <b>{preview.valid.length}</b> 列
              {rejected > 0 && `，有問題的 ${rejected} 列不會匯入`}。
            </p>
            <div className="csv-preview">
              <DataTable
                headings={['列', '日期', '股票', '種類', '內容', '費用和稅', '說明']}
                rows={preview.rows.map(({ line, cells, trade, problems, notes }) => ({
                  key: String(line),
                  className: trade ? undefined : 'rejected',
                  cells: [
                    line,
                    trade?.date ?? cells.日期 ?? '',
                    trade ? `${stockOf(directory, trade.code).name} ${trade.code}` : cells.代號,
                    trade ? TRADE_NAMES[trade.kind] : cells.種類,
                    trade ? describeTrade(trade) : '',
                    trade && 'fee' in trade ? trade.fee + trade.tax : trade && 'tax' in trade ? trade.tax : '',
                    <span className="csv-notes">
                      {problems.length > 0 ? `✕ ${problems.join('；')}` : notes.join('；')}
                    </span>,
                  ],
                }))}
              />
            </div>
          </>
        )}
        <div className="form-actions">
          <button type="button" className="button" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="button primary"
            disabled={!preview || preview.valid.length === 0}
            onClick={save}
          >
            {preview ? `匯入 ${preview.valid.length} 筆` : '匯入'}
          </button>
        </div>
      </div>
    </Dialog>
  )
}
