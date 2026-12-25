import { useState } from 'react'
import { Dialog } from './Dialog.tsx'

interface Props {
  title: string
  initial?: string
  onSave: (name: string) => void
  onClose: () => void
}

/** 輸入名稱，用在投資組合和自選股清單 */
export function NameDialog({ title, initial = '', onSave, onClose }: Props) {
  const [name, setName] = useState(initial)
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          if (!name.trim()) return
          onSave(name.trim())
          onClose()
        }}
      >
        <label className="field">
          <span>名稱</span>
          <input
            type="text"
            maxLength={30}
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div className="form-actions">
          <button type="button" className="button" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="button primary" disabled={!name.trim()}>
            儲存
          </button>
        </div>
      </form>
    </Dialog>
  )
}
