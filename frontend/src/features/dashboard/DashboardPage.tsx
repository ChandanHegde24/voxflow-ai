import { ArrowRight, Clock3, Languages, Mic2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { HistoryTable } from '../../components/HistoryTable'
import { StatCard } from '../../components/StatCard'

export function DashboardPage() {
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-sm text-cyan-300">Workspace overview</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">Good to see you</h1><p className="mt-2 text-sm text-slate-400">Your transcription activity will appear here.</p></div>
        <Link to="/live" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-cyan-300 px-4 text-sm font-semibold text-slate-950 transition hover:bg-cyan-200"><Mic2 size={17} />Start recording</Link>
      </div>
      <section className="grid gap-4 md:grid-cols-3" aria-label="Transcription metrics">
        <StatCard label="Total transcriptions" value="—" detail="History data will load from your account" icon={Mic2} />
        <StatCard label="Recording time" value="—" detail="Duration totals from saved recordings" icon={Clock3} />
        <StatCard label="Languages" value="—" detail="Language distribution will appear here" icon={Languages} />
      </section>
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6">
        <div className="mb-5 flex items-center justify-between gap-4"><div><h2 className="text-base font-semibold text-white">Recent transcriptions</h2><p className="mt-1 text-sm text-slate-500">Your latest saved recordings</p></div><Link to="/history" className="inline-flex items-center gap-1 text-sm text-cyan-300 hover:text-cyan-200">View history <ArrowRight size={15} /></Link></div>
        <HistoryTable rows={[]} loading={false} />
      </section>
    </div>
  )
}
