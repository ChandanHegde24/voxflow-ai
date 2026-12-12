import type { LucideIcon } from 'lucide-react'

interface StatCardProps {
  label: string
  value: string
  detail: string
  icon: LucideIcon
  loading?: boolean
  accent?: 'cyan' | 'violet' | 'blue' | 'amber'
}

const accents = {
  cyan: 'bg-cyan-300/10 text-cyan-200',
  violet: 'bg-violet-300/10 text-violet-200',
  blue: 'bg-blue-300/10 text-blue-200',
  amber: 'bg-amber-300/10 text-amber-200',
}

export function StatCard({ label, value, detail, icon: Icon, loading = false, accent = 'cyan' }: StatCardProps) {
  return (
    <article aria-busy={loading} className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 shadow-lg shadow-black/10">
      <div className="flex items-start justify-between gap-4"><div><p className="text-sm text-slate-400">{label}</p>{loading ? <span role="status" aria-label={`Loading ${label}`} className="mt-3 block h-9 w-16 animate-pulse rounded-md bg-slate-800" /> : <p className="mt-3 text-3xl font-semibold tracking-tight text-white">{value}</p>}</div><span className={`grid h-10 w-10 place-items-center rounded-xl ${accents[accent]}`}><Icon aria-hidden="true" size={19} /></span></div>
      <p className="mt-4 text-xs text-slate-500">{detail}</p>
    </article>
  )
}
