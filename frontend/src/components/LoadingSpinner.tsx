import { LoaderCircle } from 'lucide-react'

export function LoadingSpinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 text-sm text-slate-400">
      <LoaderCircle aria-hidden="true" size={17} className="animate-spin" />
      <span>{label}</span>
    </div>
  )
}
