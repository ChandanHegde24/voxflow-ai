import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ErrorMessage } from '../../components/ErrorMessage'
import { TranscriptEditor } from '../../components/TranscriptEditor'
import { getTranscription, updateTranscription } from '../transcriptions/api'
import type { TranscriptionRecord } from '../transcriptions/types'

export function EditorPage() {
  const { id } = useParams<{ id: string }>()
  const [record, setRecord] = useState<TranscriptionRecord | null>(null)
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [originalTitle, setOriginalTitle] = useState('')
  const [originalText, setOriginalText] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!id) { setLoading(false); setError('A transcription ID is required.'); return }
    let active = true
    setLoading(true)
    void getTranscription(id).then((response) => {
      if (!active) return
      const initialTitle = response.title ?? ''
      const initialText = response.edited_text ?? response.original_text
      setRecord(response)
      setTitle(initialTitle); setOriginalTitle(initialTitle)
      setText(initialText); setOriginalText(initialText)
      setError(null)
    }).catch(() => { if (active) setError('This transcription could not be loaded. It may have been deleted or you may not have access.') }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id])

  async function save() {
    if (!id) return
    setSaving(true); setError(null); setSaved(false)
    try {
      const updated = await updateTranscription(id, { title: title || null, edited_text: text })
      setRecord(updated)
      setTitle(updated.title ?? ''); setOriginalTitle(updated.title ?? '')
      setText(updated.edited_text ?? updated.original_text); setOriginalText(updated.edited_text ?? updated.original_text)
      setSaved(true)
      window.dispatchEvent(new Event('voxflow:transcriptions-updated'))
    } catch { setError('Changes could not be saved. Check your connection and sign-in, then try again.') }
    finally { setSaving(false) }
  }

  return <div className="space-y-7">
    <Link to="/history" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white"><ArrowLeft size={16} />Back to history</Link>
    <div><p className="text-sm text-cyan-300">Transcript editor</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">Review transcript</h1><p className="mt-2 text-sm text-slate-400">Edit and export a saved transcription.</p></div>
    {loading ? <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-8 text-center text-sm text-slate-400">Loading transcription...</div> : <div className="space-y-4">
      {error && <ErrorMessage message={error} />}
      {record && <div className="grid gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-sm sm:grid-cols-3"><p><span className="block text-xs text-slate-500">Language</span><span className="mt-1 block text-slate-200">{record.language ?? 'Unknown'}</span></p><p><span className="block text-xs text-slate-500">Duration</span><span className="mt-1 block text-slate-200">{record.duration == null ? 'Unknown' : `${Math.floor(record.duration / 60)}m ${Math.round(record.duration % 60)}s`}</span></p><p><span className="block text-xs text-slate-500">Created</span><span className="mt-1 block text-slate-200">{new Date(record.created_at).toLocaleString()}</span></p></div>}
      <label className="grid gap-2 text-sm text-slate-400">Title<input value={title} maxLength={200} onChange={(event) => { setTitle(event.target.value); setSaved(false) }} placeholder="Untitled transcription" className="min-h-11 rounded-xl border border-slate-700 bg-slate-950/70 px-4 text-sm text-slate-100 outline-none focus:border-cyan-300/60" /></label>
      {saved && <p role="status" className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">Changes saved.</p>}
      <TranscriptEditor value={text} onChange={(value) => { setText(value); setSaved(false) }} onSave={() => void save()} canSave={Boolean(record && (text !== originalText || title !== originalTitle))} saving={saving} />
    </div>}
  </div>
}
