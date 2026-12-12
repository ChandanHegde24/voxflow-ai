import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'

interface ConfirmationDialogProps {
  open: boolean
  title: string
  description: string
  confirmLabel?: string
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmationDialog({ open, title, description, confirmLabel = 'Confirm', onConfirm, onCancel }: ConfirmationDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    dialogRef.current?.focus()
    const handleKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onCancel() }
    document.addEventListener('keydown', handleKeyDown)
    return () => { document.removeEventListener('keydown', handleKeyDown); previous?.focus() }
  }, [open, onCancel])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel() }}>
      <div ref={dialogRef} tabIndex={-1} role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-description" className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl shadow-black/30 outline-none">
        <div className="flex items-start justify-between gap-4"><div><h2 id="confirm-title" className="text-lg font-semibold text-white">{title}</h2><p id="confirm-description" className="mt-2 text-sm leading-6 text-slate-400">{description}</p></div><button onClick={onCancel} aria-label="Close dialog" className="rounded-lg p-1 text-slate-400 hover:bg-slate-800"><X size={18} /></button></div>
        <div className="mt-6 flex justify-end gap-3"><button onClick={onCancel} className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800">Cancel</button><button onClick={onConfirm} className="rounded-xl bg-rose-500 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-400">{confirmLabel}</button></div>
      </div>
    </div>
  )
}
