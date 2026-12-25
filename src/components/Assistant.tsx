import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Topic } from '../lib/aiTopics.ts'
import { loadAskModule } from '../lib/localOnly.ts'
import { useServices } from '../lib/services.ts'
import { IS_LOCAL } from '../lib/source.ts'
import { AnswerText } from './AnswerText.tsx'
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
  /** 直接向 Gemini 提問時才有 */
  reply?: { status: 'asking' } | { status: 'done'; text: string; model: string } | { status: 'failed'; reason: string }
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

/** 整理問題和數據。設定了 Gemini 的 key 時直接回答，否則交給使用者自己的 AI 工具 */
export function Assistant({ topic, open, onClose }: Props) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState('')
  const [withData, setWithData] = useState(true)
  const [busy, setBusy] = useState(false)
  // 免費版的內容可能被 Google 用來改進產品，所以投資組合不傳出去
  const canAnswer = useServices().gemini && !topic.isPrivate
  const asking = useRef<AbortController>(null)
  const close = useRef<HTMLButtonElement>(null)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // 從右側滑出時，把鍵盤焦點移進來。不放在輸入框，手機才不會馬上跳出鍵盤。寬螢幕沒有這個按鈕，焦點不變
    if (open) close.current?.focus()
  }, [open])

  useEffect(() => () => asking.current?.abort(), [])

  useEffect(() => {
    if (turns.length > 0) end.current?.scrollIntoView({ block: 'nearest' })
  }, [turns.length])

  const add = (turn: Omit<Turn, 'id'>) => {
    const id = Math.max(-1, ...turns.map((item) => item.id)) + 1
    setTurns((list) => [...list, { ...turn, id }])
    return id
  }
  const update = (id: number, changes: Partial<Turn>) =>
    setTurns((list) => list.map((item) => (item.id === id ? { ...item, ...changes } : item)))

  /** 向 Gemini 提問。失敗時保留整理好的內容，可以改成複製 */
  async function answer(label: string, question: string) {
    const earlier = turns.flatMap(({ question: asked, reply }) =>
      reply?.status === 'done' ? [{ question: asked, answer: reply.text }] : [],
    )
    const base = { question: label, text: '', withData: true, missing: [], copied: false, waiting: false }
    const id = add({ ...base, reply: { status: 'asking' } })
    setDraft('')
    const controller = new AbortController()
    asking.current = controller
    const { text, missing } = await topic.build(question).catch(() => ({ text: '', missing: [] }))
    if (!text) return update(id, { reply: undefined })
    try {
      const { askAi } = await loadAskModule()
      const { text: reply, model } = await askAi(text, earlier, controller.signal)
      update(id, { text, missing, reply: { status: 'done', text: reply, model } })
    } catch (error) {
      const reason = controller.signal.aborted
        ? '已經停止。'
        : error instanceof Error
          ? error.message
          : 'Gemini 沒有回應。'
      update(id, { text, missing, reply: { status: 'failed', reason } })
    }
  }

  async function ask(label: string, question = label) {
    if (busy || !label.trim()) return
    setBusy(true)
    const text = question.trim()
    if (IS_LOCAL && canAnswer) {
      await answer(label.trim(), text)
      setBusy(false)
      return
    }
    const failed = { text: '', missing: [] }
    const { text: content, missing } = withData
      ? await topic.build(text).catch(() => failed)
      : { text: topic.followUp(text), missing: [] }
    // 投資組合的數字先列出來，使用者按下複製才會放到剪貼簿
    const waiting = withData && topic.isPrivate === true && content !== ''
    const copied = !waiting && content !== '' && (await copyText(content))
    add({ question: label.trim(), text: content, withData, missing, copied, waiting })
    if (content) {
      setDraft('')
      // 同一個 AI 對話裡追問時，不必每次都重貼整份數據
      setWithData(false)
    }
    setBusy(false)
  }

  async function copyAgain(turn: Turn) {
    const copied = await copyText(turn.text)
    update(turn.id, { copied, waiting: false, reply: undefined })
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
          <p className="muted">
            {IS_LOCAL && canAnswer
              ? '由 Google Gemini 回答，問題和這裡的股票數據會傳給 Google'
              : `${IS_LOCAL && topic.isPrivate ? '投資組合不會自動傳出去。' : ''}整理好問題和數據，貼到你自己的 AI 工具`}
          </p>
        </div>

        <div className="conversation" role="log">
          {turns.length === 0 && <p className="greeting">想了解{topic.name}的什麼？</p>}
          {turns.map((turn) => (
            <TurnView
              key={turn.id}
              turn={turn}
              onCopy={() => void copyAgain(turn)}
              onStop={() => asking.current?.abort()}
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
            {canAnswer ? (
              <span className="muted">會附上數據</span>
            ) : (
              <label>
                <input
                  type="checkbox"
                  checked={withData}
                  onChange={(event) => setWithData(event.target.checked)}
                />
                附上數據
              </label>
            )}
            <button type="submit" className="button primary" disabled={busy || !draft.trim()}>
              {canAnswer ? (busy ? '回答中…' : '送出') : busy ? '整理中…' : '整理並複製'}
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

/** Gemini 的回答、等待中或失敗的說明 */
function Reply({ turn, onCopy, onStop }: { turn: Turn; onCopy: () => void; onStop: () => void }) {
  const [copied, setCopied] = useState(false)
  const reply = turn.reply!
  if (reply.status === 'asking') {
    return (
      <>
        <p role="status">正在回答，大約需要 10 到 30 秒…</p>
        <div className="reply-actions">
          <button type="button" onClick={onStop}>
            停止
          </button>
        </div>
      </>
    )
  }
  if (reply.status === 'failed') {
    return (
      <>
        <p>{reply.reason}也可以複製問題和數據，貼到其他 AI 工具。</p>
        <div className="tools">
          <button type="button" className="button primary" onClick={onCopy}>
            複製問題和數據
          </button>
        </div>
      </>
    )
  }
  return (
    <>
      <AnswerText text={reply.text} />
      <p className="muted note">
        {turn.missing.length > 0 && `缺少載入失敗的資料：${turn.missing.join('、')}。`}
        AI 可能出錯，請和畫面上的數字核對。（{reply.model}）
      </p>
      <div className="reply-actions">
        <button type="button" onClick={() => void copyText(reply.text).then(setCopied)}>
          {copied ? '已複製' : '複製回答'}
        </button>
      </div>
    </>
  )
}

function TurnView({ turn, onCopy, onDiscard, onStop }: {
  turn: Turn
  onCopy: () => void
  onDiscard: () => void
  onStop: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  if (turn.reply) {
    return (
      <div className="turn">
        <p className="question">{turn.question}</p>
        <div className="reply">
          <Reply turn={turn} onCopy={onCopy} onStop={onStop} />
        </div>
      </div>
    )
  }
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
