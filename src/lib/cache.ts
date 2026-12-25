/** 開著網頁不關時，隔一段時間再要一次資料，才看得到新的收盤價 */
const LIFETIME = 30 * 60_000

/**
 * 記住查過的結果，相同的查詢不重複送出。
 * 存的是 Promise，所以同時發出的相同查詢也只會送出一次。失敗的結果不保留，按「重新載入」時才會再查詢。
 * 結果不完整時，isComplete 回傳 false，也不保留。
 */
export function createCache<T>(lifetime = LIFETIME, isComplete: (value: T) => boolean = () => true) {
  const entries = new Map<string, { value: Promise<T>; time: number }>()
  return (key: string, load: () => Promise<T>): Promise<T> => {
    const saved = entries.get(key)
    if (saved && Date.now() - saved.time < lifetime) return saved.value
    const value = load()
    entries.set(key, { value, time: Date.now() })
    const forget = () => {
      if (entries.get(key)?.value === value) entries.delete(key)
    }
    value.then((result) => isComplete(result) || forget(), forget)
    return value
  }
}
