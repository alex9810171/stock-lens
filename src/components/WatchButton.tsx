import { isUsCode } from '../lib/markets.ts'
import { useStore } from '../lib/storage.ts'
import { showToast } from '../lib/toast.ts'
import { activeList, addToList, removeFromList, watchlists } from '../lib/watchlists.ts'
import { Icon } from './Icon.tsx'

/** 把正在看的股票加入目前的自選股清單，或從清單移除 */
export function WatchButton({ code, name }: { code: string; name: string }) {
  const market = isUsCode(code) ? 'us' : 'tw'
  const list = activeList(useStore(watchlists), market)
  const saved = list.codes.includes(code)
  return (
    <button
      type="button"
      className="button toggle icon-button"
      aria-pressed={saved}
      aria-label={saved ? '已加入自選股' : '加入自選股'}
      title={saved ? `從「${list.name}」移除` : `加入「${list.name}」`}
      onClick={() => {
        if (saved) {
          removeFromList(market, list.id, code)
          showToast(`已從「${list.name}」移除${name}。`, () => addToList(market, list.id, code))
        } else {
          addToList(market, list.id, code)
          showToast(`已把${name}加入「${list.name}」。`)
        }
      }}
    >
      <Icon name={saved ? 'starred' : 'star'} />
    </button>
  )
}
