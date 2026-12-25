import { useState, type FormEvent, type ReactNode } from 'react'
import { todayInTaipei } from '../lib/dates.ts'
import { stockOf, type Directory } from '../lib/directory.ts'
import { estimateFees } from '../lib/fees.ts'
import { formatPrice, formatShares, formatSigned } from '../lib/format.ts'
import { isUsCode, unitOf } from '../lib/markets.ts'
import {
  findProblem,
  TRADE_NAMES,
  type Portfolio,
  type Trade,
  type TradeKind,
} from '../lib/portfolio.ts'
import { sharesBefore, US_DIVIDEND_TAX } from '../lib/portfolioSuggestions.ts'
import { changeTrades, newId, portfolioStore } from '../lib/portfolioStore.ts'
import { useStore } from '../lib/storage.ts'
import { showToast } from '../lib/toast.ts'
import { useRates } from '../lib/useRates.ts'
import { useSeries } from '../lib/useSeries.ts'
import { ChoiceButtons } from './ChoiceButtons.tsx'
import { Dialog } from './Dialog.tsx'
import { StockSearch } from './StockSearch.tsx'

const KINDS = (Object.keys(TRADE_NAMES) as TradeKind[]).map((value) => ({
  value,
  label: TRADE_NAMES[value],
}))

interface Props {
  portfolio: Portfolio
  directory: Directory
  /** 修改既有的交易。新增時省略 */
  trade?: Trade
  /** 新增時預先選好的股票 */
  code?: string
  onClose: () => void
}

/** 還沒填的欄位是 undefined，會改用自動帶入的數字 */
interface Draft {
  shares?: string
  price?: string
  amount?: string
  ratio?: string
  fee?: string
  tax?: string
  rate?: string
  note?: string
}

function toDraft(trade: Trade | undefined): Draft {
  if (!trade) return {}
  const text = (value: number) => String(value)
  const common = { rate: text(trade.rate), note: trade.note ?? '' }
  switch (trade.kind) {
    case 'buy':
    case 'sell':
      return {
        ...common,
        shares: text(trade.shares),
        price: text(trade.price),
        fee: text(trade.fee),
        tax: text(trade.tax),
      }
    case 'cash':
      return { ...common, amount: text(trade.amount), tax: text(trade.tax) }
    case 'stock':
      return { ...common, shares: text(trade.shares) }
    case 'split':
      return { ...common, ratio: text(trade.ratio) }
  }
}

const toNumber = (text: string) => (text.trim() === '' ? NaN : Number(text.replaceAll(',', '')))
const round = (value: number, digits: number) => String(Number(value.toFixed(digits)))

export function TradeDialog({ portfolio, directory, trade, code: initialCode, onClose }: Props) {
  const { fees } = useStore(portfolioStore)
  const [code, setCode] = useState(trade?.code ?? initialCode ?? '')
  const [kind, setKind] = useState<TradeKind>(trade?.kind ?? 'buy')
  const [date, setDate] = useState(trade?.date ?? todayInTaipei())
  const [draft, setDraft] = useState<Draft>(() => toDraft(trade))
  const [problem, setProblem] = useState<string | null>(null)

  const isUs = isUsCode(code)
  const unit = unitOf(code)
  const { data } = useSeries(code ? [code] : [])
  const rates = useRates(isUs)
  const series = data.get(code)
  const others = portfolio.trades.filter((item) => item.id !== trade?.id)
  const held = code ? sharesBefore(others, code, date) : 0

  // 自動帶入的數字：當天收盤價、除息紀錄、手續費、稅和匯率。使用者改過的欄位不再變動
  const close = series?.prices.findLast((price) => price.date <= date)
  const dividend = series?.dividends.findLast((row) => row.date <= date && row.kind !== '權')
  const guess: Draft = {
    price: close ? round(close.close, 2) : '',
    amount: dividend && held > 0 ? round(held * dividend.value, 2) : '',
    rate: isUs ? round(rates.on(date) ?? NaN, 4).replace('NaN', '') : '1',
  }
  const valueOf = (name: keyof Draft) => draft[name] ?? guess[name] ?? ''
  const shares = toNumber(valueOf('shares'))
  const price = toNumber(valueOf('price'))
  const amount = toNumber(valueOf('amount'))
  if (kind === 'buy' || kind === 'sell') {
    const estimate = estimateFees({ code, date, kind, amount: shares * price }, fees)
    guess.fee = String(estimate.fee)
    guess.tax = String(estimate.tax)
  } else {
    guess.tax = isUs && amount > 0 ? round(amount * US_DIVIDEND_TAX, 2) : '0'
  }

  const change = (name: keyof Draft) => (value: string) => {
    setDraft((current) => ({ ...current, [name]: value }))
    setProblem(null)
  }

  function buildTrade(): Trade | string {
    if (!code) return '請先選擇股票。'
    if (!date) return '請填寫日期。'
    if (date > todayInTaipei()) return '日期不能比今天晚。'
    const rate = toNumber(valueOf('rate'))
    if (!(rate > 0)) return '請填寫匯率。'
    const note = draft.note?.trim()
    const base = { id: trade?.id ?? newId(), date, code, rate, ...(note && { note }) }
    const fee = toNumber(valueOf('fee') || '0')
    const tax = toNumber(valueOf('tax') || '0')
    if (!(fee >= 0 && tax >= 0)) return '手續費和稅不能是負數。'
    switch (kind) {
      case 'buy':
      case 'sell':
        if (!(shares > 0)) return '請填寫股數。'
        if (!(price >= 0)) return '請填寫價格。'
        // 買進沒有交易稅。先選賣出、填了稅再改成買進時，不能把那筆稅算進成本
        return { ...base, kind, shares, price, fee, tax: kind === 'sell' ? tax : 0 }
      case 'cash':
        if (!(amount > 0)) return '請填寫股利金額。'
        if (tax > amount) return '扣稅不能超過股利金額。'
        return { ...base, kind, amount, tax }
      case 'stock':
        return shares > 0 ? { ...base, kind, shares } : '請填寫配發的股數。'
      case 'split': {
        const ratio = toNumber(valueOf('ratio'))
        return ratio > 0 ? { ...base, kind, ratio } : '請填寫 1 股變成幾股。'
      }
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const built = buildTrade()
    if (typeof built === 'string') return setProblem(built)
    const trades = [...others, built]
    const conflict = findProblem(trades)
    if (conflict) return setProblem(conflict)
    changeTrades(portfolio.id, () => trades)
    showToast(trade ? '已修改交易。' : '已記錄交易。')
    onClose()
  }

  const field = (name: keyof Draft, label: ReactNode, hint?: string, step = 'any') => (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        inputMode="decimal"
        min="0"
        step={step}
        value={valueOf(name)}
        onChange={(event) => change(name)(event.target.value)}
      />
      {hint && <small>{hint}</small>}
    </label>
  )

  const isOrder = kind === 'buy' || kind === 'sell'
  const costs =
    toNumber(valueOf('fee') || '0') + (kind === 'sell' ? toNumber(valueOf('tax') || '0') : 0)
  const total = kind === 'buy' ? -(shares * price + costs) : kind === 'sell' ? shares * price - costs : amount - toNumber(valueOf('tax') || '0')

  return (
    <Dialog title={trade ? '修改交易' : '記錄交易'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        {code ? (
          <p className="picked">
            <b>{stockOf(directory, code).name}</b> <span className="code">{code}</span>
            {!trade && (
              <button
                type="button"
                className="link"
                onClick={() => {
                  setCode('')
                  setDraft({})
                }}
              >
                換一檔
              </button>
            )}
            {held > 0 && <span className="muted">當天開盤前持有 {formatShares(held)} 股</span>}
          </p>
        ) : (
          <StockSearch directory={directory} onSelect={setCode} label="選擇股票" />
        )}
        <ChoiceButtons
          label="交易種類"
          options={KINDS}
          value={kind}
          onChange={(value) => {
            setKind(value)
            setProblem(null)
          }}
        />
        <div className="fields">
          <label className="field">
            <span>{kind === 'cash' ? '發放日' : '日期'}</span>
            <input
              type="date"
              required
              max={todayInTaipei()}
              value={date}
              onChange={(event) => {
                setDate(event.target.value)
                setProblem(null)
              }}
            />
          </label>
          {isOrder && (
            <>
              {field('shares', '股數', isUs ? undefined : '1 張是 1000 股')}
              {field('price', `每股價格（${unit}）`, close && `${close.date} 收盤 ${formatPrice(close.close)}${isUs ? '（已依分割調整）' : ''}`)}
              {field('fee', `手續費（${unit}）`, isUs ? '依券商收費填寫' : '自動計算，可以修改')}
              {kind === 'sell' && field('tax', `交易稅（${unit}）`, isUs ? undefined : '自動計算，可以修改')}
            </>
          )}
          {kind === 'cash' && (
            <>
              {field(
                'amount',
                `股利總額（${unit}）`,
                dividend && `${dividend.date} 除息，每股 ${formatPrice(dividend.value)}`,
              )}
              {field('tax', `扣稅（${unit}）`, isUs ? '預設 30%' : '二代健保補充保費等')}
            </>
          )}
          {kind === 'stock' && field('shares', '配發股數')}
          {kind === 'split' && field('ratio', '1 股變成幾股', '反分割填小於 1 的數字')}
          {isUs && field('rate', '1 美元等於多少台幣', '當天即期匯率中間價')}
          <label className="field wide">
            <span>備註（可以不填）</span>
            <input
              type="text"
              maxLength={100}
              value={draft.note ?? ''}
              onChange={(event) => change('note')(event.target.value)}
            />
          </label>
        </div>
        {problem && (
          <p className="form-problem" role="alert">
            {problem}
          </p>
        )}
        <div className="form-actions">
          {Number.isFinite(total) && total !== 0 && (kind === 'cash' || isOrder) && (
            <span>
              {total < 0 ? '付出' : '收到'} <b>{formatSigned(total).slice(1)}</b> {unit}
            </span>
          )}
          <button type="button" className="button" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="button primary">
            儲存
          </button>
        </div>
      </form>
    </Dialog>
  )
}
