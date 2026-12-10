import { Check, Copy, Download, FileDown, Save } from 'lucide-react'
import { useState } from 'react'

interface TranscriptEditorProps {
  value: string
  onChange: (value: string) => void
  onSave: () => void
  canSave: boolean
  saving?: boolean
  error?: string
}

export function TranscriptEditor({ value, onChange, onSave, canSave, saving = false, error }: TranscriptEditorProps) {
  const [copied, setCopied] = useState(false)
  async function copyText() {
    if (!value.trim()) return
    await navigator.clipboard.writeText(value)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }
  function downloadText() {
    if (!value.trim()) return
    const url = URL.createObjectURL(new Blob([value], { type: 'text/plain;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'voxflow-transcript.txt'
    anchor.click()
    URL.revokeObjectURL(url)
  }
  function downloadPdf() {
    if (!value.trim()) return
    window.print()
  }
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-semibold text-white">Transcript text</h2><p className="mt-1 text-xs text-slate-500">Your edits remain local until save is connected.</p></div>
        <div className="flex flex-wrap gap-2">
          <button onClick={copyText} disabled={!value.trim()} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-700 px-3 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40"><Copy size={14} />{copied ? 'Copied' : 'Copy'}</button>
          <button onClick={downloadText} disabled={!value.trim()} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-700 px-3 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40"><Download size={14} />TXT</button>
          <button onClick={downloadPdf} disabled={!value.trim()} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-700 px-3 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40"><FileDown size={14} />PDF</button>
        </div>
      </div>
      <textarea value={value} onChange={(event) => onChange(event.target.value)} aria-label="Edit transcript" placeholder="Transcript text will load here when history APIs are connected." className="min-h-[320px] w-full resize-y rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-sm leading-7 text-slate-100 outline-none placeholder:text-slate-600 focus:border-cyan-300/70 focus:ring-2 focus:ring-cyan-300/10 print:border-0 print:bg-white print:text-black" />
      {error && <p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
      <div className="mt-4 flex items-center justify-between gap-3"><span className="text-xs text-slate-500">{value.length.toLocaleString()} characters</span><button onClick={onSave} disabled={!canSave || saving} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-cyan-300 px-4 text-sm font-semibold text-slate-950 transition hover:bg-cyan-200 disabled:cursor-not-allowed disabled:opacity-40"><Save size={16} />{saving ? 'Saving…' : 'Save changes'}{!saving && canSave && <Check size={14} />}</button></div>
    </section>
  )
}
