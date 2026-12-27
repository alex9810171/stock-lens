import { useMemo } from 'react'
import { SLOT_COLORS } from '../lib/colors.ts'
import type { Directory } from '../lib/directory.ts'
import { etfOptions, MAX_ETFS, toggleEtf, updateEtf } from '../lib/etfStore.ts'
import { directionOf, formatGrowth, formatPrice } from '../lib/format.ts'
import { changePercent } from '../lib/prices.ts'
import { useStore } from '../lib/storage.ts'
import { showToast } from '../lib/toast.ts'
import { ETF_MONTHS, useEtfList } from '../lib/useEtfList.ts'
import { useSeries } from '../lib/useSeries.ts'
import { ChoiceButtons } from './ChoiceButtons.tsx'

const FILTERS = [
  { value: 'all' as const, label: '全部' },
  { value: 'tw' as const, label: '台股' },
  { value: 'us' as const, label: '美股' },
]

/** 左側：勾選要比較的 ETF。顏色和圖表相同 */
export function EtfPanel({ directory }: { directory: Directory }) {
  const { slots, filter } = useStore(etfOptions)
  const list = useEtfList(directory, slots)
  const codes = useMemo(() => list.filter(({ loaded }) => loaded).map(({ code }) => code), [list])
  const { data } = useSeries(codes, ETF_MONTHS)

  // 已勾選的排最前面，手機上不用左右捲動去找
  const shown = list
    .filter(({ market }) => filter === 'all' || market === filter)
    .sort((a, b) => Number(slots.includes(b.code)) - Number(slots.includes(a.code)))

  return (
    <div className="side-section">
      <div className="side-head">
        <ChoiceButtons
          label="市場"
          options={FILTERS}
          value={filter}
          onChange={(value) => updateEtf({ filter: value })}
        />
        <span>最多 {MAX_ETFS} 檔</span>
      </div>
      <div className="side-list" role="group" aria-label="要比較的 ETF">
        {shown.map(({ code, name, quote }) => {
            const slot = slots.indexOf(code)
            const loaded = data.get(code)?.prices.at(-1)
            const latest = loaded ? { close: loaded.close, percent: changePercent(loaded) } : quote
            const percent = latest?.percent ?? null
            return (
              <button
                key={code}
                type="button"
                className="row check"
                aria-pressed={slot >= 0}
                onClick={() => {
                  const next = toggleEtf(slots, code)
                  if (next) updateEtf({ slots: next })
                  else showToast(`最多比較 ${MAX_ETFS} 檔，請先取消一檔。`)
                }}
              >
                <i
                  style={slot >= 0 ? { background: SLOT_COLORS[slot], borderColor: 'transparent' } : undefined}
                />
                <b>{name}</b>
                <span className="row-price">{latest ? formatPrice(latest.close) : ''}</span>
                <span className="muted">{code}</span>
                <span className={`row-change ${directionOf(percent)}`}>
                  {latest ? formatGrowth(percent) : ''}
                </span>
              </button>
            )
          })}
      </div>
    </div>
  )
}
