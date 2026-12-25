// AI 的回答是簡單的 Markdown。只處理段落、條列和粗體，其他符號原樣顯示。

export interface AnswerBlock {
  kind: 'text' | 'list'
  /** 條列的每一項，或一個段落 */
  lines: string[]
}

export function parseAnswer(text: string): AnswerBlock[] {
  const blocks: AnswerBlock[] = []
  let isNew = true
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line) {
      isNew = true
      continue
    }
    const item = /^(?:[-*•]|\d+[.、)])\s+(.*)$/.exec(line)?.[1]
    // 標題改成粗體的段落
    const content = item ?? line.replace(/^#+\s+(.*?)\s*$/, '**$1**')
    const kind = item === undefined ? 'text' : 'list'
    const last = blocks.at(-1)
    if (last?.kind === kind && (kind === 'list' || !isNew)) last.lines.push(content)
    else blocks.push({ kind, lines: [content] })
    isNew = false
  }
  return blocks
}

/** 奇數位置是粗體 */
export const splitBold = (line: string): string[] => line.split(/\*\*(.+?)\*\*/)
