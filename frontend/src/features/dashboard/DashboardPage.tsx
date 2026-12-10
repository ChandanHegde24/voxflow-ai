import { ArrowRight, Clock3, Languages, Mic2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { HistoryTable } from '../../components/HistoryTable'
import { StatCard } from '../../components/StatCard'
import { useTranscriptionHistory } from '../transcriptions/useTranscriptionHistory'

function formatDuration(seconds: number) {
  const totalMinutes = Math.floor(seconds / 60)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`
}

export function DashboardPage() {
  const history = useTranscriptionHistory({ limit: 100, offset: 0, sort: 'desc' })
  const records = history.data?.items ?? []
  const completeHistoryLoaded = Boolean(history.data && history.data.total <= records.length)
  const duration = completeHistoryLoaded ? records.reduce((total, row) => total + (row.duration ?? 0), 0) : null
  const languages = completeHistoryLoaded ? new Set(records.map((row) => row.language).filter((language): language is string => Boolean(language))).size : null
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-sm text-cyan-300">Workspace overview</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">Good to see you</h1><p className="mt-2 text-sm text-slate-400">Your transcription activity will appear here.</p></div>
        <Link to="/live" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-cyan-300 px-4 text-sm font-semibold text-slate-950 transition hover:bg-cyan-200"><Mic2 size={17} />Start recording</Link>
      </div>
      <section className="grid gap-4 md:grid-cols-3" aria-label="Transcription metrics">
        <StatCard label="Total transcriptions" value={history.loading ? '…' : history.data ? history.data.total.toLocaleString() : '—'} detail="Saved recordings in your account" icon={Mic2} />
        <StatCard label="Recording time" value={duration === null ? '—' : formatDuration(duration)} detail={completeHistoryLoaded ? 'Across all saved recordings' : 'Full total requires loading all history'} icon={Clock3} />
        <StatCard label="Languages" value={languages === null ? '—' : languages.toLocaleString()} detail={completeHistoryLoaded ? 'Distinct detected languages' : 'Based on complete history'} icon={Languages} />
      </section>
      {history.error && <p role="alert" className="rounded-xl border border-rose-400/20 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">{history.error}</p>}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6">
        <div className="mb-5 flex items-center justify-between gap-4"><div><h2 className="text-base font-semibold text-white">Recent transcriptions</h2><p className="mt-1 text-sm text-slate-500">Your latest saved recordings</p></div><Link to="/history" className="inline-flex items-center gap-1 text-sm text-cyan-300 hover:text-cyan-200">View history <ArrowRight size={15} /></Link></div>
        <HistoryTable rows={records.slice(0, 5)} loading={history.loading} />
      </section>
    </div>
  )
}
