import { ArrowDown, ArrowUp, Clock3, FileAudio2, Pencil, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { TranscriptionRecord } from '../features/transcriptions/types'
import { LoadingSpinner } from './LoadingSpinner'

interface HistoryTableProps {
  rows: TranscriptionRecord[]
  loading?: boolean
  error?: string | null
  onRetry?: () => void
  onDelete?: (record: TranscriptionRecord) => void
}

function formatDuration(seconds: number | null) {
  if (seconds === null || !Number.isFinite(seconds)) return '—'
  const minutes = Math.floor(seconds / 60)
  const remaining = Math.round(seconds % 60).toString().padStart(2, '0')
  return `${minutes}:${remaining}`
}

export function HistoryTable({ rows, loading = false, error, onRetry, onDelete }: HistoryTableProps) {
  if (loading) return <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-8"><LoadingSpinner label="Loading transcriptions" /></div>
  if (error) return (
    <div role="status" className="grid min-h-64 place-items-center rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 px-6 py-10 text-center">
      <div><span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-amber-300/10 text-amber-200"><FileAudio2 size={21} /></span><h3 className="mt-4 font-medium text-slate-200">History could not load</h3><p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-slate-500">{error}</p>{onRetry && <button onClick={onRetry} className="mt-4 inline-flex min-h-10 items-center rounded-lg border border-slate-700 px-3 text-sm font-medium text-slate-200 transition hover:bg-slate-800">Try again</button>}</div>
    </div>
  )
  if (rows.length === 0) return (
    <div className="grid min-h-64 place-items-center rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 px-6 py-10 text-center">
      <div><span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-slate-800 text-slate-400"><FileAudio2 size={21} /></span><h3 className="mt-4 font-medium text-slate-200">No transcriptions found</h3><p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-slate-500">No saved recordings match this view. Completed recordings appear here automatically.</p></div>
    </div>
  )
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70">
      <div><table className="mobile-table-cards w-full text-left text-sm"><thead className="border-b border-slate-800 bg-slate-950/40 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-4 font-medium">Transcript</th><th className="px-5 py-4 font-medium">Language</th><th className="px-5 py-4 font-medium"><span className="inline-flex items-center gap-1"><Clock3 size={13} />Duration</span></th><th className="px-5 py-4 font-medium">Created</th><th className="px-5 py-4 text-right font-medium">Actions</th></tr></thead>
        <tbody className="divide-y divide-slate-800">{rows.map((row) => <tr key={row.id} className="transition hover:bg-slate-800/30"><td className="max-w-md px-5 py-4"><Link to={`/transcriptions/${row.id}`} className="block truncate font-medium text-slate-100 hover:text-cyan-200">{row.title || 'Untitled transcription'}</Link><p className="mt-1 truncate text-xs text-slate-500">{row.edited_text || row.original_text}</p></td><td data-label="Language" className="px-5 py-4"><span className="rounded-full bg-slate-800 px-2.5 py-1 text-xs text-slate-300">{row.language ?? 'Unknown'}</span></td><td data-label="Duration" className="px-5 py-4 text-slate-300">{formatDuration(row.duration)}</td><td data-label="Created" className="px-5 py-4 text-slate-400">{new Date(row.created_at).toLocaleDateString()}</td><td data-label="Actions" className="px-5 py-4"><div className="flex justify-end gap-1"><Link to={`/transcriptions/${row.id}`} aria-label="Edit transcript" className="grid h-9 w-9 place-items-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-cyan-200"><Pencil size={16} /></Link><button onClick={() => onDelete?.(row)} aria-label="Delete transcript" className="grid h-9 w-9 place-items-center rounded-lg text-slate-400 hover:bg-rose-400/10 hover:text-rose-300"><Trash2 size={16} /></button></div></td></tr>)}</tbody>
      </table></div>
    </div>
  )
}

export function SortButton({ sort, onChange }: { sort: 'newest' | 'oldest'; onChange: (sort: 'newest' | 'oldest') => void }) {
  const next = sort === 'newest' ? 'oldest' : 'newest'
  return <button onClick={() => onChange(next)} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-800 px-3 text-sm text-slate-300 hover:bg-slate-800">{sort === 'newest' ? <ArrowDown size={15} /> : <ArrowUp size={15} />}{sort === 'newest' ? 'Newest first' : 'Oldest first'}</button>
}
