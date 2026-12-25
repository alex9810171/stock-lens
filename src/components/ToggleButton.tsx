import type { ReactNode } from 'react'

interface Props {
  pressed: boolean
  onChange: (pressed: boolean) => void
  children: ReactNode
}

/** 開啟或關閉一項顯示的按鈕 */
export const ToggleButton = ({ pressed, onChange, children }: Props) => (
  <button
    type="button"
    className="button toggle"
    aria-pressed={pressed}
    onClick={() => onChange(!pressed)}
  >
    {children}
  </button>
)
