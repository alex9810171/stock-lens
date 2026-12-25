import { useEffect, useState } from 'react'

export interface LoadedFile<T> {
  /** 載入中或失敗時是 null */
  data: T | null
  problem: string | null
}

/** 載入一份整個網站共用的檔案。load 要定義在元件外面，否則每次重新繪製都會再載入 */
export function useLoaded<T>(load: () => Promise<T>): LoadedFile<T> {
  const [state, setState] = useState<LoadedFile<T>>({ data: null, problem: null })
  useEffect(() => {
    let current = true
    load()
      .then((data) => current && setState({ data, problem: null }))
      .catch((error: unknown) => {
        const problem = error instanceof Error ? error.message : '載入失敗。'
        if (current) setState({ data: null, problem })
      })
    return () => {
      current = false
    }
  }, [load])
  return state
}
