// 換頁時的捲動位置。電腦版捲動的是中間視窗，手機版是整個網頁。
import { useLayoutEffect, type RefObject } from 'react'

let kept = { view: 0, page: 0 }

/** 記住首頁看到哪裡，看完詳細內容回來時從同一個地方繼續。ready 代表內容已經載入，高度才足夠 */
export function useKeptScroll(view: RefObject<HTMLElement | null>, ready: boolean) {
  useLayoutEffect(() => {
    const element = view.current
    if (!ready || !element) return
    element.scrollTop = kept.view
    if (kept.page > 0) scrollTo(0, kept.page)
    return () => {
      kept = { view: element.scrollTop, page: scrollY }
    }
  }, [view, ready])
}

/** 手機打開新的畫面時，從內容的開頭看起，不停留在前一個畫面捲到的位置 */
export function useStartAtTop(page: string) {
  useLayoutEffect(() => {
    if (page === 'home') return
    const main = document.querySelector('main')
    if (main && main.getBoundingClientRect().top < 0) main.scrollIntoView()
  }, [page])
}
