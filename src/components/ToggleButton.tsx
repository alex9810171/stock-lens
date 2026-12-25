import type { ReactNode } from 'react'

interface Props {
  pressed: boolean
  onChange: (pressed: boolean) => void
  /** 文字太短時的補充說明 */
  title?: string
  children: ReactNode
}

/** 開啟或關閉一項顯示的按鈕 */
export const ToggleButton = ({ pressed, onChange, title, children }: Props) => (
  <button
    type="button"
    className="button toggle"
    aria-pressed={pressed}
    title={title}
    onClick={() => onChange(!pressed)}
  >
    {children}
  </button>
)
