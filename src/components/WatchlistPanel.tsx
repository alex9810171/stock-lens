import { useState } from 'react'
import { stockOf, useUsNames, type Directory } from '../lib/directory.ts'
import { useQuotes } from '../lib/quotes.ts'
import { routeTo } from '../lib/route.ts'
import { settings, updateSettings } from '../lib/settings.ts'
import { useStore } from '../lib/storage.ts'
import {
  activeList,
  addList,
  removeFromList,
  removeList,
  renameList,
  showList,
  moveInList,
  watchlists,
  type WatchMarket,
  type WatchSort,
} from '../lib/watchlists.ts'
import { Icon } from './Icon.tsx'
import { Menu, MenuButton, MenuCheck } from './Menu.tsx'
import { NameDialog } from './NameDialog.tsx'
import { StockRow } from './StockRow.tsx'

const SORTS: { value: WatchSort; label: string }[] = [
  { value: 'custom', label: '依自訂順序' },
  { value: 'change', label: '依漲跌幅' },
  { value: 'code', label: '依代號' },
]

interface Props {
  market: WatchMarket
  code: string | null
  directory: Directory
}

/** 左側的自選股。可以有多個清單，編輯時調整順序或移除 */
export function WatchlistPanel({ market, code, directory }: Props) {
  const all = useStore(watchlists)
  const { watchSort } = useStore(settings)
  const list = activeList(all, market)
  const quotes = useQuotes(list.codes)
  useUsNames(list.codes, directory)
  const [editing, setEditing] = useState(false)
  const [naming, setNaming] = useState<'add' | 'rename' | null>(null)

  const percentOf = (item: string) => quotes.get(item)?.percent ?? -Infinity
  // 編輯時顯示自訂順序，才能調整
  const codes =
    editing || watchSort === 'custom'
      ? list.codes
      : watchSort === 'change'
        ? list.codes.toSorted((a, b) => percentOf(b) - percentOf(a))
        : list.codes.toSorted()

  return (
    <nav className="side-section" aria-label="自選股">
      <div className="side-head">
        {all[market].length > 1 ? (
          <select
            aria-label="自選股清單"
            value={list.id}
            onChange={(event) => showList(market, event.target.value)}
          >
            {all[market].map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        ) : (
          <span>{list.name}</span>
        )}
        {editing ? (
          <button type="button" className="link" onClick={() => setEditing(false)}>
            完成
          </button>
        ) : (
          <Menu label="編輯" title="編輯自選股" plain>
            <MenuButton onClick={() => setEditing(true)}>調整順序或移除</MenuButton>
            <MenuButton onClick={() => setNaming('rename')}>清單重新命名</MenuButton>
            <MenuButton onClick={() => setNaming('add')}>新增清單</MenuButton>
            {all[market].length > 1 && (
              <MenuButton onClick={() => removeList(market, list.id)}>刪除「{list.name}」</MenuButton>
            )}
            <hr />
            {SORTS.map(({ value, label }) => (
              <MenuCheck
                key={value}
                label={label}
                radio="watch-sort"
                checked={watchSort === value}
                onChange={() => updateSettings({ watchSort: value })}
              />
            ))}
          </Menu>
        )}
      </div>
      <div className="side-list">
        {codes.map((item, index) =>
          editing ? (
            <EditRow
              key={item}
              name={stockOf(directory, item).name}
              isFirst={index === 0}
              isLast={index === codes.length - 1}
              onMove={(step) => moveInList(market, list.id, item, step)}
              onRemove={() => removeFromList(market, list.id, item)}
            />
          ) : (
            <StockRow
              key={item}
              stock={stockOf(directory, item)}
              quote={quotes.get(item)}
              href={routeTo(item)}
              current={item === code}
            />
          ),
        )}
        {!editing && (
          <button
            type="button"
            className="add"
            onClick={() => document.querySelector<HTMLInputElement>('.topbar .search input')?.focus()}
          >
            ＋ 搜尋並加入
          </button>
        )}
      </div>
      {naming && (
        <NameDialog
          title={naming === 'add' ? '新增清單' : '清單重新命名'}
          initial={naming === 'add' ? '' : list.name}
          onSave={(name) => (naming === 'add' ? addList(market, name) : renameList(market, list.id, name))}
          onClose={() => setNaming(null)}
        />
      )}
    </nav>
  )
}

function EditRow({ name, isFirst, isLast, onMove, onRemove }: {
  name: string
  isFirst: boolean
  isLast: boolean
  onMove: (step: 1 | -1) => void
  onRemove: () => void
}) {
  return (
    <div className="edit-row">
      <b>{name}</b>
      <button type="button" aria-label={`${name}往前移`} disabled={isFirst} onClick={() => onMove(-1)}>
        <Icon name="up" />
      </button>
      <button type="button" aria-label={`${name}往後移`} disabled={isLast} onClick={() => onMove(1)}>
        <Icon name="down" />
      </button>
      <button type="button" aria-label={`移除${name}`} onClick={onRemove}>
        <Icon name="close" />
      </button>
    </div>
  )
}
