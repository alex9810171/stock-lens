// 向本機資料服務查詢。只在本機版使用。
export async function requestLocalApi<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api/${path}`, options).catch((error: unknown) => {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new Error('連不到本機資料服務，請確認 start.cmd 的視窗還開著。', { cause: error })
  })
  if (!response.headers.get('Content-Type')?.includes('json')) {
    throw new Error('本機資料服務沒有啟動。請關閉 start.cmd 的視窗，再重新執行一次。')
  }
  const body = (await response.json()) as T & { error?: string }
  if (!response.ok) throw new Error(body.error ?? `資料載入失敗（HTTP ${response.status}）。`)
  return body
}
