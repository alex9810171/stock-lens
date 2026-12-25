import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Topic } from '../lib/aiTopics.ts'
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
  /** 內容包含個人資料，還在等使用者決定要不要複製 */
  waiting: boolean
}

interface Props {
  topic: Topic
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
export function Assistant({ topic, open, onClose }: Props) {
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
    const text = question.trim()
    const failed = { text: '', missing: [] }
    const { text: content, missing } = withData
      ? await topic.build(text).catch(() => failed)
      : { text: topic.followUp(text), missing: [] }
    // 投資組合的數字先列出來，使用者按下複製才會放到剪貼簿
    const waiting = withData && topic.isPrivate === true && content !== ''
    const copied = !waiting && content !== '' && (await copyText(content))
    setTurns((list) => [
      ...list,
      {
        id: Math.max(-1, ...list.map(({ id }) => id)) + 1,
        question: label.trim(),
        text: content,
        withData,
        missing,
        copied,
        waiting,
      },
    ])
    if (content) {
      setDraft('')
      // 同一個 AI 對話裡追問時，不必每次都重貼整份數據
      setWithData(false)
    }
    setBusy(false)
  }

  async function copyAgain(turn: Turn) {
    const copied = await copyText(turn.text)
    setTurns((list) =>
      list.map((item) => (item.id === turn.id ? { ...item, copied, waiting: false } : item)),
    )
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // 注音等輸入法選字時的 Enter，不是要送出
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    void ask(draft)
  }

  const asked = new Set(turns.map((turn) => turn.question))
  const suggestions = topic.suggestions.filter(({ label }) => !asked.has(label))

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
          {turns.length === 0 && <p className="greeting">想了解{topic.name}的什麼？</p>}
          {turns.map((turn) => (
            <TurnView
              key={turn.id}
              turn={turn}
              onCopy={() => void copyAgain(turn)}
              onDiscard={() => {
                setTurns((list) => list.filter(({ id }) => id !== turn.id))
                setWithData(true)
              }}
            />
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

function describeTurn({ text, withData, missing, copied, waiting }: Turn): string {
  if (waiting) return '下面是會複製的內容，包含你的持股和金額。確認後再複製，貼到 AI 工具就會送到該公司。'
  if (!text) return '資料都沒有載入成功，請稍後再試一次。'
  const content = withData ? '問題和數據' : '問題'
  const lack = missing.length > 0 ? `缺少載入失敗的資料：${missing.join('、')}。` : ''
  if (!copied) return `${lack}瀏覽器不允許自動複製。請點一下下方的文字，全選後再複製。`
  const where = withData ? '開啟 AI 工具後貼上即可。' : '請貼在剛才那個 AI 對話裡，它已經有數據。'
  return `已複製${content}，${where}${lack}`
}

function TurnView({ turn, onCopy, onDiscard }: {
  turn: Turn
  onCopy: () => void
  onDiscard: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const showText = turn.text !== '' && (expanded || !turn.copied)
  return (
    <div className="turn">
      <p className="question">{turn.question}</p>
      <div className="reply">
        <p>{describeTurn(turn)}</p>
        {turn.waiting && (
          <div className="tools">
            <button type="button" className="button primary" onClick={onCopy}>
              複製這些內容
            </button>
            <button type="button" className="button" onClick={onDiscard}>
              不要複製
            </button>
          </div>
        )}
        {turn.text && !turn.waiting && (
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
