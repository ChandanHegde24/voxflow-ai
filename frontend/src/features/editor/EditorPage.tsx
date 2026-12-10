import { ArrowLeft, FileText } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { TranscriptEditor } from '../../components/TranscriptEditor'

export function EditorPage() {
  const { id } = useParams<{ id: string }>()
  return <div className="space-y-7">
    <Link to="/history" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white"><ArrowLeft size={16} />Back to history</Link>
    <div><p className="text-sm text-cyan-300">Transcript editor</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">Review transcript</h1><p className="mt-2 text-sm text-slate-400">Edit and export a saved transcription.</p></div>
    <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6"><div className="mb-4 flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-300/10 text-cyan-200"><FileText size={19} /></span><div><h2 className="text-sm font-semibold text-white">{id ? `Transcription ${id.slice(0, 8)}` : 'Transcript'}</h2><p className="text-xs text-slate-500">Transcript data loads after API integration</p></div></div><TranscriptEditor value="" onChange={() => undefined} onSave={() => undefined} canSave={false} /></div>
  </div>
}
