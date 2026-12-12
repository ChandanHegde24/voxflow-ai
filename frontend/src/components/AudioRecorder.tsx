import { CircleStop, LoaderCircle, Mic, Pause, Play, Radio, Square } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorMessage } from './ErrorMessage'
import { LanguageSelector } from './LanguageSelector'
import { TranscriptViewer } from './TranscriptViewer'
import { Waveform } from './Waveform'
import { useAudioRecorder, type RecorderStatus } from '../features/transcriptions/useAudioRecorder'

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0')
  return `${minutes}:${(seconds % 60).toString().padStart(2, '0')}`
}

const statusLabels: Record<RecorderStatus, string> = {
  idle: 'Ready to record',
  requesting_permission: 'Requesting microphone permission',
  connecting: 'Connecting to VoxFlow',
  recording: 'Recording',
  processing: 'Finalizing and saving transcript',
  completed: 'Recording completed',
  failed: 'Recording failed',
}

export function AudioRecorder() {
  const recorder = useAudioRecorder()
  const [title, setTitle] = useState('')
  const [languageHint, setLanguageHint] = useState(() => localStorage.getItem('voxflow-language') ?? 'auto')
  const isCapturing = recorder.status === 'recording'
  const isBusy = recorder.status === 'requesting_permission' || recorder.status === 'connecting' || recorder.status === 'processing'
  const canStart = recorder.status === 'idle' || recorder.status === 'completed' || recorder.status === 'failed'

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div><p className="text-sm font-medium text-white">Microphone session</p><p className="mt-1 text-xs text-slate-500">VoxFlow streams chunks from one continuous recording container and flushes the final audio before saving.</p></div>
          <LanguageSelector value={languageHint} onChange={(value) => { setLanguageHint(value); localStorage.setItem('voxflow-language', value) }} label="Spoken language" />
        </div>
        <label className="mt-5 grid max-w-xl gap-2 text-sm text-slate-400">Transcript title <span className="text-xs text-slate-500">Optional. Saved with the completed recording.</span><input value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} disabled={!canStart} placeholder="e.g. Project planning meeting" className="min-h-11 rounded-xl border border-slate-700 bg-slate-950/70 px-4 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-cyan-300/60 disabled:opacity-50" /></label>
        <div className="mt-6 grid gap-5 rounded-2xl border border-slate-800 bg-slate-950/60 p-5 sm:grid-cols-[1fr_auto] sm:items-center">
          <div>
            <div className="flex items-center gap-3" aria-live="polite" aria-atomic="true"><span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${isCapturing ? recorder.paused ? 'bg-amber-300' : 'animate-pulse bg-rose-400' : recorder.status === 'completed' ? 'bg-emerald-300' : recorder.status === 'failed' ? 'bg-rose-400' : 'bg-slate-600'}`} /><span className="text-sm font-medium text-slate-200">{recorder.paused ? 'Recording paused' : statusLabels[recorder.status]}</span></div>
            <Waveform stream={recorder.stream ?? null} active={isCapturing} paused={recorder.paused} />
          </div>
          <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end"><span className="font-mono text-2xl font-semibold tracking-wider text-white">{formatTime(recorder.duration)}</span><ConnectionBadge status={recorder.connection} /></div>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          {canStart && <button onClick={() => void recorder.start(title)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-cyan-300 px-5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-200"><Mic size={17} />{recorder.status === 'completed' || recorder.status === 'failed' ? 'Record again' : 'Start recording'}</button>}
          {isBusy && <span role="status" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-800 px-5 text-sm text-slate-200"><LoaderCircle size={17} className="animate-spin" />{recorder.status === 'processing' ? 'Processing audio…' : recorder.status === 'requesting_permission' ? 'Waiting for microphone access…' : 'Connecting…'}</span>}
          {isCapturing && !recorder.paused && <button onClick={recorder.pause} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-700 px-4 text-sm text-slate-200 hover:bg-slate-800"><Pause size={16} />Pause</button>}
          {isCapturing && recorder.paused && <button onClick={recorder.resume} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-700 px-4 text-sm text-slate-200 hover:bg-slate-800"><Play size={16} />Resume</button>}
          {isCapturing && <button onClick={recorder.stop} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-cyan-300 px-4 text-sm font-semibold text-slate-950 hover:bg-cyan-200"><Square size={15} fill="currentColor" />Finish & save</button>}
          {isCapturing && <button onClick={recorder.cancel} aria-label="Cancel recording and discard transcript" className="grid h-11 w-11 place-items-center rounded-xl border border-slate-700 text-slate-300 hover:border-rose-400/40 hover:bg-rose-400/10 hover:text-rose-200"><CircleStop size={18} /></button>}
          {recorder.language && <span className="ml-auto rounded-full bg-slate-800 px-3 py-1.5 text-xs text-cyan-200">Detected: {recorder.language}</span>}
        </div>
        {recorder.error && <div className="mt-4"><ErrorMessage message={recorder.error} /></div>}
        {recorder.status === 'completed' && recorder.transcriptId && <p role="status" className="mt-4 rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">Transcript saved to your account. <Link className="ml-1 underline underline-offset-2" to="/history">View transcription history</Link></p>}
        {recorder.status === 'completed' && !recorder.transcriptId && !recorder.error && <p role="status" className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/10 px-4 py-3 text-sm text-amber-100">No speech was recognized, so no transcription was saved.</p>}
      </section>
      <TranscriptViewer text={recorder.transcript} partial={recorder.partial} language={recorder.language} title="Live transcript" />
      <p className="flex items-start gap-2 px-1 text-xs leading-5 text-slate-500"><Radio size={14} className="mt-0.5 shrink-0 text-cyan-300" />Whisper uses buffered overlapping windows, so draft text may change and arrive a few seconds after you speak. Only finalized text is included in the saved transcript.</p>
    </div>
  )
}

function ConnectionBadge({ status }: { status: 'disconnected' | 'connecting' | 'connected' }) {
  const label = status === 'connecting' ? 'Connecting' : status === 'connected' ? 'Connected' : 'Disconnected'
  return <span className="inline-flex items-center gap-2 text-xs text-slate-400" aria-live="polite"><span className={`h-1.5 w-1.5 rounded-full ${status === 'connecting' ? 'animate-pulse bg-amber-300' : status === 'connected' ? 'bg-emerald-300' : 'bg-slate-600'}`} />{label}</span>
}
