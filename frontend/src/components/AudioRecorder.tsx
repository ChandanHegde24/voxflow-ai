import { useEffect, useRef, useState } from 'react'
import { CircleStop, LoaderCircle, Mic, Pause, Play, Radio, Square } from 'lucide-react'
import { ErrorMessage } from './ErrorMessage'
import { LanguageSelector } from './LanguageSelector'
import { TranscriptViewer } from './TranscriptViewer'
import { Waveform } from './Waveform'

interface TranscriptionEvent {
  type: string
  session_id?: string
  segment_id?: string
  text?: string
  language?: string | null
  message?: string
  transcription_id?: string | null
  timestamp?: { start: number; end: number }
}

interface FinalSegment { id: string; text: string; start?: number; end?: number }
type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'closed'

const websocketUrl = import.meta.env.VITE_TRANSCRIPTION_WS_URL ?? 'ws://localhost:8000/ws/transcribe'
const codecCandidates = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm']

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0')
  const remaining = (seconds % 60).toString().padStart(2, '0')
  return `${minutes}:${remaining}`
}

function availableCodec(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined
  return codecCandidates.find((codec) => MediaRecorder.isTypeSupported(codec))
}

export function AudioRecorder() {
  const socketRef = useRef<WebSocket | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const cancelRef = useRef(false)
  const [status, setStatus] = useState<ConnectionStatus>('idle')
  const [paused, setPaused] = useState(false)
  const [languageHint, setLanguageHint] = useState(() => localStorage.getItem('voxflow-language') ?? 'auto')
  const [language, setLanguage] = useState<string | null>(null)
  const [duration, setDuration] = useState(0)
  const [partial, setPartial] = useState('')
  const [segments, setSegments] = useState<FinalSegment[]>([])
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  const active = status === 'connected'
  const transcript = segments.map((segment) => segment.text).join(' ')

  useEffect(() => {
    if (!active || paused) return
    const timer = window.setInterval(() => setDuration((value) => value + 1), 1000)
    return () => window.clearInterval(timer)
  }, [active, paused])

  useEffect(() => () => {
    cancelRef.current = true
    if (recorderRef.current?.state !== 'inactive') recorderRef.current?.stop()
    streamRef.current?.getTracks().forEach((track) => track.stop())
    socketRef.current?.close()
  }, [])

  function sendControl(type: string) {
    const socket = socketRef.current
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type }))
  }

  async function startRecording() {
    setError('')
    setSaved(false)
    setDuration(0)
    setPartial('')
    setSegments([])
    setLanguage(null)
    cancelRef.current = false
    const codec = availableCodec()
    if (!codec) {
      setError('This browser does not support a microphone recording format accepted by VoxFlow.')
      return
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone access requires a supported browser and a secure connection.')
      return
    }

    try {
      setStatus('connecting')
      const suppressNoise = localStorage.getItem('voxflow-noise-suppression') !== 'false'
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: suppressNoise, echoCancellation: true } })
      streamRef.current = stream
      const socket = new WebSocket(websocketUrl)
      socketRef.current = socket
      socket.onopen = () => {
        socket.send(JSON.stringify({ type: 'start', codec, language_hint: languageHint }))
        const recorder = new MediaRecorder(stream, { mimeType: codec })
        recorderRef.current = recorder
        recorder.ondataavailable = (event) => {
          if (!event.data.size) return
          if (socket.readyState === WebSocket.OPEN) socket.send(event.data)
          else setError('The transcription connection closed while audio was being recorded.')
        }
        recorder.onstop = () => {
          if (!cancelRef.current && socket.readyState === WebSocket.OPEN) sendControl('stop')
          stream.getTracks().forEach((track) => track.stop())
        }
        recorder.start(1000)
        setStatus('connected')
      }
      socket.onmessage = (event) => {
        let message: TranscriptionEvent
        try { message = JSON.parse(String(event.data)) as TranscriptionEvent }
        catch { setError('The transcription server returned an unreadable response.'); return }
        if (message.type === 'partial_transcript') setPartial(message.text ?? '')
        if (message.type === 'final_segment' && message.segment_id) {
          setSegments((current) => current.some((segment) => segment.id === message.segment_id) ? current : [...current, {
            id: message.segment_id ?? '', text: message.text ?? '', start: message.timestamp?.start, end: message.timestamp?.end,
          }])
          setPartial('')
        }
        if (message.language) setLanguage(message.language)
        if (message.type === 'error') setError(message.message ?? 'The transcription could not be completed.')
        if (message.type === 'session_completed') {
          setSaved(Boolean(message.transcription_id))
          setPartial('')
          setStatus('closed')
          socket.close()
        }
      }
      socket.onerror = () => setError('Unable to connect. Check the server and your authenticated session.')
      socket.onclose = () => {
        cancelRef.current = true
        if (recorderRef.current?.state !== 'inactive') recorderRef.current?.stop()
        stream.getTracks().forEach((track) => track.stop())
        setStatus('closed')
        setPaused(false)
      }
    } catch (cause) {
      streamRef.current?.getTracks().forEach((track) => track.stop())
      setStatus('idle')
      setError(cause instanceof Error ? cause.message : 'Microphone permission was not available.')
    }
  }

  function pauseRecording() {
    recorderRef.current?.pause()
    sendControl('pause')
    setPaused(true)
  }

  function resumeRecording() {
    sendControl('resume')
    recorderRef.current?.resume()
    setPaused(false)
  }

  function stopRecording() {
    if (recorderRef.current?.state !== 'inactive') recorderRef.current?.stop()
  }

  function cancelRecording() {
    cancelRef.current = true
    sendControl('cancel')
    if (recorderRef.current?.state !== 'inactive') recorderRef.current?.stop()
    streamRef.current?.getTracks().forEach((track) => track.stop())
    setStatus('closed')
    setPaused(false)
    setPartial('')
    setSegments([])
    setSaved(false)
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div><p className="text-sm font-medium text-white">Microphone session</p><p className="mt-1 text-xs text-slate-500">Audio stays in one continuous browser container while streaming.</p></div>
          <LanguageSelector value={languageHint} onChange={setLanguageHint} label="Spoken language" />
        </div>
        <div className="mt-6 grid gap-5 rounded-2xl border border-slate-800 bg-slate-950/60 p-5 sm:grid-cols-[1fr_auto] sm:items-center">
          <div><div className="flex items-center gap-3"><span className={`h-2.5 w-2.5 rounded-full ${active ? paused ? 'bg-amber-300' : 'animate-pulse bg-rose-400' : 'bg-slate-600'}`} /><span className="text-sm font-medium text-slate-200">{status === 'connecting' ? 'Requesting access and connecting' : active ? paused ? 'Recording paused' : 'Listening' : status === 'closed' ? 'Session finished' : 'Ready to record'}</span></div><Waveform stream={streamRef.current} active={active} paused={paused} /></div>
          <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end"><span className="font-mono text-2xl font-semibold tracking-wider text-white">{formatTime(duration)}</span><ConnectionBadge status={status} /></div>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          {(status === 'idle' || status === 'closed') && <button onClick={startRecording} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-cyan-300 px-5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-200"><Mic size={17} />Start recording</button>}
          {status === 'connecting' && <span className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-800 px-5 text-sm text-slate-200"><LoaderCircle size={17} className="animate-spin" />Connecting…</span>}
          {active && !paused && <button onClick={pauseRecording} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-700 px-4 text-sm text-slate-200 hover:bg-slate-800"><Pause size={16} />Pause</button>}
          {active && paused && <button onClick={resumeRecording} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-700 px-4 text-sm text-slate-200 hover:bg-slate-800"><Play size={16} />Resume</button>}
          {active && <button onClick={stopRecording} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-cyan-300 px-4 text-sm font-semibold text-slate-950 hover:bg-cyan-200"><Square size={15} fill="currentColor" />Finish</button>}
          {active && <button onClick={cancelRecording} aria-label="Cancel recording" className="grid h-11 w-11 place-items-center rounded-xl border border-slate-700 text-slate-300 hover:border-rose-400/40 hover:bg-rose-400/10 hover:text-rose-200"><CircleStop size={18} /></button>}
          {language && <span className="ml-auto rounded-full bg-slate-800 px-3 py-1.5 text-xs text-cyan-200">Detected: {language}</span>}
        </div>
        {error && <div className="mt-4"><ErrorMessage message={error} onDismiss={() => setError('')} /></div>}
        {saved && <p role="status" className="mt-4 rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">Recording saved to transcription history.</p>}
      </section>
      <TranscriptViewer text={transcript} partial={partial} language={language} title="Live transcript" />
      <p className="flex items-start gap-2 px-1 text-xs leading-5 text-slate-500"><Radio size={14} className="mt-0.5 shrink-0 text-cyan-300" />Whisper uses buffered overlapping windows, so draft text can change and may arrive a few seconds after you speak. Final transcript text is saved when the recording finishes.</p>
    </div>
  )
}

function ConnectionBadge({ status }: { status: ConnectionStatus }) {
  const connected = status === 'connected'
  const label = status === 'connecting' ? 'Connecting' : connected ? 'Connected' : status === 'closed' ? 'Disconnected' : 'Not connected'
  return <span className="inline-flex items-center gap-2 text-xs text-slate-400"><span className={`h-1.5 w-1.5 rounded-full ${status === 'connecting' ? 'animate-pulse bg-amber-300' : connected ? 'bg-emerald-300' : 'bg-slate-600'}`} />{label}</span>
}
