import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { buildFollowUp, buildPrompt, DATA_NAMES, type PromptData } from '../lib/aiPrompt.ts'
import { todayInTaipei } from '../lib/dates.ts'
import { loadPromptData } from '../lib/promptData.ts'
import { SUGGESTIONS } from '../lib/questions.ts'
import type { ViewId } from '../lib/route.ts'
import type { Stock } from '../lib/stocks.ts'
import { Icon } from './Icon.tsx'

const AI_TOOLS = [
  { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  { name: 'Claude', url: 'https://claude.ai/new' },
  { name: 'Gemini', url: 'https://gemini.google.com/app' },
]

interface Turn {
  id: number
  question: string
  /** 要貼給 AI 的文字。資料全部載入失敗時是空的。 */
  text: string
  withData: boolean
  missing: string[]
  copied: boolean
}

interface Props {
  stock: Stock
  view: ViewId
  /** 是否展開。收合時保留對話 */
  open: boolean
  onClose: () => void
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/** 整理問題和數據，交給使用者自己的 AI 工具回答 */
export function Assistant({ stock, view, open, onClose }: Props) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState('')
  const [withData, setWithData] = useState(true)
  const [busy, setBusy] = useState(false)
  const close = useRef<HTMLButtonElement>(null)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // 從右側滑出時，把鍵盤焦點移進來。不放在輸入框，手機才不會馬上跳出鍵盤。寬螢幕沒有這個按鈕，焦點不變
    if (open) close.current?.focus()
  }, [open])

  useEffect(() => {
    if (turns.length > 0) end.current?.scrollIntoView({ block: 'nearest' })
  }, [turns.length])

  async function ask(label: string, question = label) {
    if (busy || !label.trim()) return
    setBusy(true)
    let text = buildFollowUp(stock, question.trim())
    let missing: string[] = []
    if (withData) {
      const today = todayInTaipei()
      const data = await loadPromptData(stock.code, today)
      const names = (Object.keys(DATA_NAMES) as (keyof PromptData)[]).filter(
        (name) => data[name] !== undefined,
      )
      const failed = names.filter((name) => data[name] === null)
      missing = failed.map((name) => DATA_NAMES[name])
      text = failed.length === names.length ? '' : buildPrompt(stock, data, today, question.trim())
    }
    const copied = text !== '' && (await copyText(text))
    setTurns((list) => [
      ...list,
      { id: list.length, question: label.trim(), text, withData, missing, copied },
    ])
    if (text) {
      setDraft('')
      // 同一個 AI 對話裡追問時，不必每次都重貼整份數據
      setWithData(false)
    }
    setBusy(false)
  }

  async function copyAgain(turn: Turn) {
    const copied = await copyText(turn.text)
    setTurns((list) => list.map((item) => (item.id === turn.id ? { ...item, copied } : item)))
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // 注音等輸入法選字時的 Enter，不是要送出
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    void ask(draft)
  }

  const asked = new Set(turns.map((turn) => turn.question))
  const suggestions = SUGGESTIONS[view].filter(({ label }) => !asked.has(label))

  return (
    <>
      {open && <div className="backdrop" onClick={onClose} />}
      <aside className={open ? 'assistant open' : 'assistant'} aria-label="問 AI">
        <div className="assistant-head">
          <h2>問 AI</h2>
          <button
              type="button"
              className="button close"
              aria-label="關閉"
              ref={close}
              onClick={onClose}
            >
            <Icon name="close" />
          </button>
          <p className="muted">整理好問題和數據，貼到你自己的 AI 工具</p>
        </div>

        <div className="conversation" role="log">
          {turns.length === 0 && <p className="greeting">想了解{stock.name}的什麼？</p>}
          {turns.map((turn) => (
            <TurnView key={turn.id} turn={turn} onCopy={() => void copyAgain(turn)} />
          ))}
          {suggestions.length > 0 && (
            <div className="suggestions">
              {turns.length > 0 && <p className="muted">也可以問</p>}
              {suggestions.map(({ label, question }) => (
                <button
                  key={label}
                  type="button"
                  disabled={busy}
                  onClick={() => void ask(label, question)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <div ref={end} />
        </div>

        <form
          className="composer"
          onSubmit={(event) => {
            event.preventDefault()
            void ask(draft)
          }}
        >
          <textarea
              rows={2}
            aria-label="想問的問題"
            placeholder="輸入想問的問題"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
          />
          <div className="composer-actions">
            <label>
              <input
                type="checkbox"
                checked={withData}
                onChange={(event) => setWithData(event.target.checked)}
              />
              附上數據
            </label>
            <button type="submit" className="button primary" disabled={busy || !draft.trim()}>
              {busy ? '整理中…' : '整理並複製'}
            </button>
          </div>
        </form>
      </aside>
    </>
  )
}

function describeTurn({ text, withData, missing, copied }: Turn): string {
  if (!text) return '資料都沒有載入成功，請稍後再試一次。'
  const content = withData ? '問題和數據' : '問題'
  const lack = missing.length > 0 ? `缺少載入失敗的資料：${missing.join('、')}。` : ''
  if (!copied) return `${lack}瀏覽器不允許自動複製。請點一下下方的文字，全選後再複製。`
  const where = withData ? '開啟 AI 工具後貼上即可。' : '請貼在剛才那個 AI 對話裡，它已經有數據。'
  return `已複製${content}，${where}${lack}`
}

function TurnView({ turn, onCopy }: { turn: Turn; onCopy: () => void }) {
  const [expanded, setExpanded] = useState(false)
  const showText = turn.text !== '' && (expanded || !turn.copied)
  return (
    <div className="turn">
      <p className="question">{turn.question}</p>
      <div className="reply">
        <p>{describeTurn(turn)}</p>
        {turn.text && (
          <>
            <div className="tools">
              {AI_TOOLS.map(({ name, url }) => (
                <a key={name} className="button" href={url} target="_blank" rel="noreferrer">
                  {name}
                </a>
              ))}
            </div>
            <div className="reply-actions">
              <button type="button" onClick={onCopy}>
                再複製一次
              </button>
              {turn.copied && (
                <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                  {expanded ? '收起內容' : '查看內容'}
                </button>
              )}
            </div>
          </>
        )}
        {showText && (
          <textarea
            className="prompt-text"
            aria-label="要貼給 AI 的內容"
            readOnly
            value={turn.text}
            // 點一下就全選；如果是拖曳選取一部分，則保留使用者的選取
            onClick={({ currentTarget }) => {
              if (currentTarget.selectionStart === currentTarget.selectionEnd) currentTarget.select()
            }}
          />
        )}
      </div>
    </div>
  )
}
