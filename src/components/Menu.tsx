import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

interface Props {
  label: ReactNode
  /** 按鈕用圖示時，要另外提供說明文字 */
  title?: string
  /** 只顯示文字，不畫按鈕外框 */
  plain?: boolean
  /** 按鈕只有圖示 */
  iconOnly?: boolean
  children: ReactNode
}

/** 按一下展開的選單，點外面或按 Esc 關閉 */
export function Menu({ label, title, plain, iconOnly, children }: Props) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const handlePointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return
      setOpen(false)
      button.current?.focus()
    }
    addEventListener('pointerdown', handlePointer)
    addEventListener('keydown', handleKey)
    return () => {
      removeEventListener('pointerdown', handlePointer)
      removeEventListener('keydown', handleKey)
    }
  }, [open])

  return (
    <div className="menu" ref={root}>
      <button
        type="button"
        className={plain ? 'link' : iconOnly ? 'button icon-button' : 'button'}
        ref={button}
        aria-expanded={open}
        aria-controls={id}
        aria-label={title}
        title={title}
        onClick={() => setOpen(!open)}
      >
        {label}
      </button>
      {open && (
        <div
          className="menu-panel"
          id={id}
          onClick={(event) => {
            if ((event.target as Element).closest('[data-closes-menu]')) setOpen(false)
          }}
        >
          {children}
        </div>
      )}
    </div>
  )
}

/** 選單裡的一個動作。按下後會關閉選單 */
export function MenuButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="menu-item" onClick={onClick} data-closes-menu="">
      {children}
    </button>
  )
}

interface CheckProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  /** 幾個項目只能選一個時，同一組使用相同的名稱，才能用方向鍵切換 */
  radio?: string
}

export function MenuCheck({ label, checked, onChange, disabled, radio }: CheckProps) {
  return (
    <label className="menu-item">
      <input
        type={radio ? 'radio' : 'checkbox'}
        name={radio}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  )
}
