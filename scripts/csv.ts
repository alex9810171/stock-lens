/** 解析 CSV，回傳以欄位名稱為鍵的資料。引號裡可以有逗號、換行和兩個連續的引號。 */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []
  let row: string[] = []
  // 每次讀一格：有引號的內容或一般文字，後面接逗號、換行或結尾
  const cell = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/y
  const source = text.replace(/^\uFEFF/, '')
  while (cell.lastIndex < source.length) {
    const start = cell.lastIndex
    const match = cell.exec(source)
    if (!match) throw new Error(`CSV 格式不正確，位置 ${start}`)
    row.push(match[1]?.replaceAll('""', '"') ?? match[2] ?? '')
    if (match[3] !== ',') {
      if (row.length > 1 || row[0] !== '') rows.push(row)
      row = []
    }
  }
  if (row.length > 0) rows.push([...row, ''])

  const [header = [], ...body] = rows
  return body.map((cells) => {
    if (cells.length !== header.length) throw new Error('CSV 的欄位數不一致，資料可能不完整')
    return Object.fromEntries(header.map((name, index) => [name.trim(), cells[index]!]))
  })
}
