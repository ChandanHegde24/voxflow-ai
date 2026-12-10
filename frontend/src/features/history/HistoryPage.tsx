import { useState } from 'react'
import { Search, SlidersHorizontal } from 'lucide-react'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'
import { HistoryTable } from '../../components/HistoryTable'
import { LanguageSelector } from '../../components/LanguageSelector'

export function HistoryPage() {
  const [search, setSearch] = useState('')
  const [language, setLanguage] = useState('auto')
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest')
  const [confirmDelete, setConfirmDelete] = useState(false)
  return <div className="space-y-7">
    <div><p className="text-sm text-cyan-300">Your library</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">Transcription history</h1><p className="mt-2 text-sm text-slate-400">Search, review, and manage saved recordings.</p></div>
    <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
        <label className="relative min-w-0 flex-1"><span className="sr-only">Search transcriptions</span><Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search titles and transcript text" className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950/70 pl-10 pr-4 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-cyan-300/60" /></label>
        <div className="flex flex-wrap items-center gap-3"><LanguageSelector value={language} onChange={setLanguage} label="Filter language" /><button onClick={() => setSort((current) => current === 'newest' ? 'oldest' : 'newest')} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-700 px-3.5 text-sm text-slate-300 hover:bg-slate-800"><SlidersHorizontal size={16} />{sort === 'newest' ? 'Newest first' : 'Oldest first'}</button></div>
      </div>
      <div className="mt-5"><HistoryTable rows={[]} loading={false} onDelete={() => setConfirmDelete(true)} /></div>
      <div className="mt-5 flex items-center justify-between border-t border-slate-800 pt-4 text-xs text-slate-500"><span>0 results</span><div className="flex gap-2"><button disabled className="rounded-lg border border-slate-800 px-3 py-2 disabled:opacity-40">Previous</button><button disabled className="rounded-lg border border-slate-800 px-3 py-2 disabled:opacity-40">Next</button></div></div>
    </section>
    <ConfirmationDialog open={confirmDelete} title="Delete transcription?" description="This action cannot be undone." confirmLabel="Delete" onCancel={() => setConfirmDelete(false)} onConfirm={() => setConfirmDelete(false)} />
    <p className="sr-only" aria-live="polite">Filters are ready. Saved transcription records will appear when the history API is connected.</p>
  </div>
}
