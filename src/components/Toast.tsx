import { hideToast, useToast } from '../lib/toast.ts'

export function ToastView() {
  const toast = useToast()
  return (
    // 固定放在頁面上，內容改變時螢幕報讀軟體才會念出來
    <div className="toast-area" role="status">
      {toast && (
        <p className="toast" key={toast.id}>
          {toast.text}
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                toast.undo!()
                hideToast()
              }}
            >
              復原
            </button>
          )}
        </p>
      )}
    </div>
  )
}
