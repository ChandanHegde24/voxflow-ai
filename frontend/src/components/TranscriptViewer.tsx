import { Copy, Download, FileText } from 'lucide-react'
import { useState } from 'react'

interface TranscriptViewerProps {
  text: string
  partial?: string
  language?: string | null
  title?: string
}

export function TranscriptViewer({ text, partial = '', language, title = 'Transcript' }: TranscriptViewerProps) {
  const [copied, setCopied] = useState(false)
  async function copyText() {
    if (!text.trim()) return
    await navigator.clipboard.writeText(text)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }
  function downloadText() {
    if (!text.trim()) return
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${title.trim().replace(/[^\w-]+/g, '-') || 'transcript'}.txt`
    anchor.click()
    URL.revokeObjectURL(url)
  }
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
        <div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-cyan-300/10 text-cyan-200"><FileText size={17} /></span><div><h2 className="text-sm font-semibold text-white">{title}</h2><p className="text-xs text-slate-500">{language ?? 'Language pending'}</p></div></div>
        <div className="flex gap-2"><button onClick={copyText} disabled={!text.trim()} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-700 px-3 text-xs text-slate-300 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"><Copy size={14} />{copied ? 'Copied' : 'Copy'}</button><button onClick={downloadText} disabled={!text.trim()} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-700 px-3 text-xs text-slate-300 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"><Download size={14} />TXT</button></div>
      </div>
      <div className="min-h-52 whitespace-pre-wrap px-5 py-5 text-sm leading-7 text-slate-200">
        {text && <p>{text}</p>}
        {partial && <p className="mt-2 text-slate-400">{partial}</p>}
        {!text && !partial && <p className="py-12 text-center text-sm text-slate-500">Finalized speech will appear here. Draft text may change while recording.</p>}
      </div>
    </section>
  )
}
