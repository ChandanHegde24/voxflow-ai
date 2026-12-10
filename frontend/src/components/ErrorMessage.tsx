import { CircleAlert } from 'lucide-react'

export function ErrorMessage({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-400/20 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">
      <CircleAlert aria-hidden="true" size={18} className="mt-0.5 shrink-0" />
      <p className="flex-1">{message}</p>
      {onDismiss && <button onClick={onDismiss} className="rounded px-1 text-rose-100 hover:bg-rose-200/10" aria-label="Dismiss error">×</button>}
    </div>
  )
}
