import { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'
import { ErrorMessage } from '../../components/ErrorMessage'
import { HistoryTable } from '../../components/HistoryTable'
import { LanguageSelector } from '../../components/LanguageSelector'
import { SortButton } from '../../components/HistoryTable'
import { deleteTranscription } from '../transcriptions/api'
import type { TranscriptionRecord } from '../transcriptions/types'
import { useTranscriptionHistory } from '../transcriptions/useTranscriptionHistory'

export function HistoryPage() {
  const [search, setSearch] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [language, setLanguage] = useState('auto')
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest')
  const [offset, setOffset] = useState(0)
  const [deleteTarget, setDeleteTarget] = useState<TranscriptionRecord | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  useEffect(() => {
    const timeout = window.setTimeout(() => setSearchQuery(search.trim()), 300)
    return () => window.clearTimeout(timeout)
  }, [search])
  const history = useTranscriptionHistory({ limit: 20, offset, search: searchQuery || undefined, language: language === 'auto' ? undefined : language, sort: sort === 'newest' ? 'desc' : 'asc' })
  const records = history.data?.items ?? []
  const total = history.data?.total ?? 0
  async function confirmDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    setError(null)
    try {
      await deleteTranscription(deleteTarget.id)
      setDeleteTarget(null)
      await history.reload()
    } catch {
      setError('This transcription could not be deleted. Check your sign-in and try again.')
    } finally { setDeleting(false) }
  }
  return <div className="space-y-7">
    <div><p className="text-sm text-cyan-300">Your library</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">Transcription history</h1><p className="mt-2 text-sm text-slate-400">Search, review, and manage saved recordings.</p></div>
    <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
        <label className="relative min-w-0 flex-1"><span className="sr-only">Search transcriptions</span><Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" /><input value={search} onChange={(event) => { setSearch(event.target.value); setOffset(0) }} placeholder="Search titles and transcript text" className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950/70 pl-10 pr-4 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-cyan-300/60" /></label>
        <div className="flex flex-wrap items-center gap-3"><LanguageSelector value={language} onChange={(value) => { setLanguage(value); setOffset(0) }} label="Filter language" /><SortButton sort={sort} onChange={setSort} /></div>
      </div>
      {history.error && <div className="mt-4"><ErrorMessage message={history.error} /></div>}
      {error && <div className="mt-4"><ErrorMessage message={error} onDismiss={() => setError(null)} /></div>}
      <div className="mt-5"><HistoryTable rows={records} loading={history.loading} error={history.error} onRetry={() => void history.reload()} onDelete={setDeleteTarget} /></div>
      <div className="mt-5 flex items-center justify-between border-t border-slate-800 pt-4 text-xs text-slate-500"><span>{history.loading ? 'Loading…' : `${total === 0 ? 0 : offset + 1}–${Math.min(offset + records.length, total)} of ${total} results`}</span><div className="flex gap-2"><button onClick={() => setOffset((value) => Math.max(0, value - 20))} disabled={offset === 0 || history.loading} className="rounded-lg border border-slate-800 px-3 py-2 disabled:opacity-40">Previous</button><button onClick={() => setOffset((value) => value + 20)} disabled={offset + records.length >= total || history.loading} className="rounded-lg border border-slate-800 px-3 py-2 disabled:opacity-40">Next</button></div></div>
    </section>
    <ConfirmationDialog open={deleteTarget !== null} title="Delete transcription?" description={deleteTarget?.title ? `“${deleteTarget.title}” will be permanently removed.` : 'This transcription will be permanently removed.'} confirmLabel={deleting ? 'Deleting…' : 'Delete'} onCancel={() => setDeleteTarget(null)} onConfirm={() => void confirmDelete()} />
  </div>
}
