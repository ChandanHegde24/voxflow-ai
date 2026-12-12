import { ArrowRight, Clock3, Languages, Mic2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { HistoryTable } from '../../components/HistoryTable'
import { StatCard } from '../../components/StatCard'
import { useDashboardStats } from '../transcriptions/useDashboardStats'

function formatDuration(seconds: number) {
  const rounded = Math.round(seconds)
  const hours = Math.floor(rounded / 3600)
  const minutes = Math.floor((rounded % 3600) / 60)
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`
}

export function DashboardPage() {
  const dashboard = useDashboardStats()
  const stats = dashboard.data
  const maxLanguageCount = Math.max(1, ...((stats?.languages ?? []).map((item) => item.count)))
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-sm text-cyan-300">Workspace overview</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">Good to see you</h1><p className="mt-2 text-sm text-slate-400">Your transcription activity and saved recordings.</p></div>
        <Link to="/live" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-cyan-300 px-4 text-sm font-semibold text-slate-950 transition hover:bg-cyan-200"><Mic2 size={17} />Start recording</Link>
      </div>
      <section className="grid gap-4 md:grid-cols-3" aria-label="Transcription metrics">
        <StatCard label="Total transcriptions" value={stats ? stats.total_transcriptions.toLocaleString() : '--'} loading={dashboard.loading} detail="Saved recordings in your account" icon={Mic2} />
        <StatCard label="Recording time" value={stats ? formatDuration(stats.total_duration_seconds) : '--'} loading={dashboard.loading} detail="Combined duration of saved recordings" icon={Clock3} />
        <StatCard label="Detected languages" value={stats ? stats.languages.length.toLocaleString() : '--'} loading={dashboard.loading} detail="Languages represented in your history" icon={Languages} />
      </section>
      {dashboard.error && <p role="alert" className="rounded-xl border border-rose-400/20 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">{dashboard.error}</p>}
      <section className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(260px,0.8fr)]">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6">
          <div className="mb-5 flex items-center justify-between gap-4"><div><h2 className="text-base font-semibold text-white">Recent transcriptions</h2><p className="mt-1 text-sm text-slate-500">Your latest saved recordings</p></div><Link to="/history" className="inline-flex items-center gap-1 text-sm text-cyan-300 hover:text-cyan-200">View history <ArrowRight size={15} /></Link></div>
          <HistoryTable rows={stats?.recent_transcriptions ?? []} loading={dashboard.loading} error={dashboard.error} onRetry={() => void dashboard.reload()} />
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6">
          <div className="flex items-center gap-2"><Languages size={17} className="text-cyan-300" /><h2 className="text-base font-semibold text-white">Language distribution</h2></div>
          {dashboard.loading ? <p role="status" className="mt-6 text-sm text-slate-500">Loading language totals...</p> : dashboard.error ? <div className="mt-6 rounded-xl border border-dashed border-slate-800 px-4 py-8 text-center"><p className="text-sm text-slate-500">Language totals are unavailable until the dashboard reconnects.</p><button onClick={() => void dashboard.reload()} className="mt-3 min-h-10 rounded-lg border border-slate-700 px-3 text-sm font-medium text-slate-200 transition hover:bg-slate-800">Try again</button></div> : !stats?.languages.length ? <p className="mt-6 rounded-xl border border-dashed border-slate-800 px-4 py-8 text-center text-sm text-slate-500">Detected language totals will appear after your first saved transcription.</p> : <ul className="mt-6 space-y-5">{stats.languages.map((item) => <li key={item.language}><div className="mb-2 flex items-center justify-between gap-3 text-sm"><span className="truncate text-slate-200">{item.language}</span><span className="shrink-0 text-slate-400">{item.count} {item.count === 1 ? 'recording' : 'recordings'}</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-cyan-300" style={{ width: `${Math.max(6, item.count / maxLanguageCount * 100)}%` }} /></div><p className="mt-1.5 text-right text-xs text-slate-500">{formatDuration(item.duration_seconds)} total</p></li>)}</ul>}
        </div>
      </section>
    </div>
  )
}
