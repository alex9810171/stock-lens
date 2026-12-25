import { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from './Icon.tsx'

interface Props {
  title: string
  onClose: () => void
  /** 內容有表格時使用較寬的視窗 */
  wide?: boolean
  children: ReactNode
}

/** 蓋住畫面的視窗。使用瀏覽器內建的 dialog，鍵盤焦點會留在視窗裡，按 Esc 可以關閉 */
export function Dialog({ title, onClose, wide, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const element = dialog.current!
    // 開發模式會執行兩次，已經打開時不能再開
    if (!element.open) element.showModal()
    // 瀏覽器會把焦點放在關閉按鈕，改放在第一個輸入框，才能直接打字
    element.querySelector<HTMLElement>('.dialog-body input:not([type=date], [type=file])')?.focus()
    return () => element.close()
  }, [])

  return (
    <dialog
      ref={dialog}
      className={wide ? 'dialog wide' : 'dialog'}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <div className="dialog-head">
        <h2>{title}</h2>
        <button type="button" className="button close" aria-label="關閉" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className="dialog-body">{children}</div>
    </dialog>
  )
}
