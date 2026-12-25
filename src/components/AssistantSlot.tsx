import { lazy, Suspense, useState } from 'react'
import type { Topic } from '../lib/aiTopics.ts'

const Assistant = lazy(() =>
  import('./Assistant.tsx').then((module) => ({ default: module.Assistant })),
)

interface Props {
  topic: Topic
  /** 是否展開 */
  open: boolean
  onClose: () => void
}

/** 第一次展開才載入「問 AI」，收合之後保留對話 */
export function AssistantSlot(props: Props) {
  const [opened, setOpened] = useState(props.open)
  if (props.open && !opened) setOpened(true)
  if (!opened) return null
  return (
    <Suspense fallback={<aside className="assistant open" aria-label="問 AI" />}>
      <Assistant {...props} />
    </Suspense>
  )
}
