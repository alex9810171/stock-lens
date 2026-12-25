import type { PeriodId } from './performance.ts'
import { asRecord } from './json.ts'
import { createStore } from './storage.ts'

export const MAX_ETFS = 3

export interface EtfOptions {
  /** 三個位置各有固定的顏色，取消其中一檔時其他的不會變色 */
  slots: (string | null)[]
  filter: 'all' | 'tw' | 'us'
  kind: 'compare' | 'candles'
  period: PeriodId
}

export function parseEtfOptions(value: unknown): EtfOptions {
  const { slots, filter, kind, period } = asRecord(value)
  const saved = Array.isArray(slots) && slots.length === MAX_ETFS ? slots : ['0050', '00878', 'VOO']
  return {
    slots: saved.map((code) => (typeof code === 'string' ? code : null)),
    filter: filter === 'tw' || filter === 'us' ? filter : 'all',
    kind: kind === 'candles' ? 'candles' : 'compare',
    period: period === '1m' || period === '6m' || period === '1y' ? period : '3m',
  }
}

export const etfOptions = createStore('stock-lens:etf', parseEtfOptions)

export const updateEtf = (changes: Partial<EtfOptions>) =>
  etfOptions.set((current) => ({ ...current, ...changes }))

/** 勾選或取消一檔。已經滿了的時候不改變，回傳 false */
export function toggleEtf(slots: (string | null)[], code: string): (string | null)[] | false {
  if (slots.includes(code)) return slots.map((item) => (item === code ? null : item))
  const free = slots.indexOf(null)
  return free >= 0 && slots.map((item, index) => (index === free ? code : item))
}
