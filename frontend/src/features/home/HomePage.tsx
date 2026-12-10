import { useEffect, useRef, useState } from 'react'
import { AudioLines, CircleStop, Languages, LoaderCircle, Mic, Pause, Play, Radio, Square } from 'lucide-react'

type ServerMessage = {
  type: string
  session_id?: string
  segment_id?: string
  text?: string
  language?: string | null
  message?: string
  transcription_id?: string | null
  timestamp?: { start: number; end: number }
}

type FinalSegment = { id: string; text: string; start?: number; end?: number }

const websocketUrl = import.meta.env.VITE_TRANSCRIPTION_WS_URL ?? 'ws://localhost:8000/ws/transcribe'
const supportedCodecs = [
  'audio/webm;codecs=opus',
  'audio/ogg;codecs=opus',
  'audio/mp4',
  'audio/webm',
  'audio/mpeg',
  'audio/wav',
]

function chooseCodec() {
  return supportedCodecs.find((codec) => MediaRecorder.isTypeSupported(codec))
}

export function HomePage() {
  const socketRef = useRef<WebSocket | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const cancelRef = useRef(false)
  const [recording, setRecording] = useState(false)
  const [paused, setPaused] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [partial, setPartial] = useState('')
  const [finalSegments, setFinalSegments] = useState<FinalSegment[]>([])
  const [language, setLanguage] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => () => {
    cancelRef.current = true
    recorderRef.current?.stop()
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
    setPartial('')
    setFinalSegments([])
    setLanguage(null)
    cancelRef.current = false
    const codec = chooseCodec()
    if (!codec) {
      setError('This browser does not offer a supported microphone recording format.')
      return
    }

    try {
      setConnecting(true)
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      const socket = new WebSocket(websocketUrl)
      socketRef.current = socket
      socket.onopen = () => {
        socket.send(JSON.stringify({ type: 'start', codec, language_hint: 'auto' }))
        const recorder = new MediaRecorder(stream, { mimeType: codec })
        recorderRef.current = recorder
        recorder.ondataavailable = (event) => {
          // Preserve MediaRecorder's single continuous container. Never wrap or
          // re-encode individual timeslice blobs before sending them in order.
          if (event.data.size > 0 && socket.readyState === WebSocket.OPEN) socket.send(event.data)
        }
        recorder.onstop = () => {
          if (!cancelRef.current && socket.readyState === WebSocket.OPEN) sendControl('stop')
          stream.getTracks().forEach((track) => track.stop())
          setRecording(false)
          setPaused(false)
        }
        recorder.start(1000)
        setConnecting(false)
        setRecording(true)
      }
      socket.onmessage = (event) => {
        let message: ServerMessage
        try {
          message = JSON.parse(String(event.data)) as ServerMessage
        } catch {
          setError('The transcription server returned an unreadable response.')
          return
        }
        if (message.type === 'partial_transcript') setPartial(message.text ?? '')
        if (message.type === 'final_segment' && message.segment_id) {
          setFinalSegments((current) => current.some((item) => item.id === message.segment_id)
            ? current
            : [...current, {
                id: message.segment_id!,
                text: message.text ?? '',
                start: message.timestamp?.start,
                end: message.timestamp?.end,
              }])
          setPartial('')
        }
        if (message.language) setLanguage(message.language)
        if (message.type === 'error') setError(message.message ?? 'Transcription failed.')
        if (message.type === 'session_completed') {
          setSaved(Boolean(message.transcription_id))
          setPartial('')
          socket.close()
        }
      }
      socket.onerror = () => setError('Could not connect to transcription. Check the server and your sign-in session.')
      socket.onclose = () => {
        cancelRef.current = true
        if (recorderRef.current?.state !== 'inactive') recorderRef.current?.stop()
        stream.getTracks().forEach((track) => track.stop())
        setConnecting(false)
        setRecording(false)
        setPaused(false)
      }
    } catch (cause) {
      streamRef.current?.getTracks().forEach((track) => track.stop())
      setConnecting(false)
      setRecording(false)
      setError(cause instanceof Error ? cause.message : 'Microphone access was unavailable.')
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
    recorderRef.current?.stop()
    streamRef.current?.getTracks().forEach((track) => track.stop())
    setRecording(false)
    setPaused(false)
    setPartial('')
    setFinalSegments([])
    setSaved(false)
  }

  const transcript = finalSegments.map((segment) => segment.text).join(' ')

  return (
    <main className="min-h-screen bg-[#080d17] px-5 py-8 text-slate-100 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-5xl">
        <header className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-cyan-300 text-slate-950">
            <AudioLines size={22} aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-wide text-white">VoxFlow AI</p>
            <p className="text-xs text-slate-400">Live transcription workspace</p>
          </div>
          <div className="ml-auto hidden items-center gap-2 rounded-full border border-slate-800 px-3 py-1.5 text-xs text-slate-400 sm:flex">
            <Languages size={14} aria-hidden="true" /> English · हिन्दी · Hinglish
          </div>
        </header>

        <section className="mt-14 grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-start">
          <div className="pt-3">
            <p className="mb-4 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">
              <Radio size={14} aria-hidden="true" /> Buffered live speech
            </p>
            <h1 className="max-w-xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
              Your words, captured as they happen.
            </h1>
            <p className="mt-5 max-w-lg leading-7 text-slate-400">
              Speak naturally in English, Hindi, or Hinglish. VoxFlow updates a draft as audio arrives, then saves the finalized transcript when you stop.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              {!recording && !connecting && (
                <button onClick={startRecording} className="inline-flex items-center gap-2 rounded-xl bg-cyan-300 px-5 py-3 font-semibold text-slate-950 transition hover:bg-cyan-200">
                  <Mic size={18} aria-hidden="true" /> Start recording
                </button>
              )}
              {connecting && <span className="inline-flex items-center gap-2 rounded-xl bg-slate-800 px-5 py-3 text-slate-200"><LoaderCircle size={18} className="animate-spin" /> Connecting…</span>}
              {recording && !paused && <button onClick={pauseRecording} className="inline-flex items-center gap-2 rounded-xl bg-slate-800 px-4 py-3 font-medium hover:bg-slate-700"><Pause size={17} /> Pause</button>}
              {recording && paused && <button onClick={resumeRecording} className="inline-flex items-center gap-2 rounded-xl bg-slate-800 px-4 py-3 font-medium hover:bg-slate-700"><Play size={17} /> Resume</button>}
              {recording && <button onClick={stopRecording} className="inline-flex items-center gap-2 rounded-xl bg-cyan-300 px-4 py-3 font-semibold text-slate-950 hover:bg-cyan-200"><Square size={15} fill="currentColor" /> Finish</button>}
              {recording && <button onClick={cancelRecording} aria-label="Cancel recording" className="grid h-11 w-11 place-items-center rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800"><CircleStop size={19} /></button>}
            </div>
            {recording && <p className="mt-4 flex items-center gap-2 text-sm text-slate-400"><span className={`h-2 w-2 rounded-full ${paused ? 'bg-amber-400' : 'animate-pulse bg-rose-400'}`} />{paused ? 'Paused · current speech is finalized' : 'Listening · partial text may still change'}</p>}
            {error && <p role="alert" className="mt-5 rounded-xl border border-rose-400/20 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">{error}</p>}
            {saved && <p className="mt-5 rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">Transcript saved to your history.</p>}
          </div>

          <section aria-label="Live transcript" className="min-h-[360px] rounded-3xl border border-slate-800 bg-slate-900/70 p-6 shadow-2xl shadow-black/20 sm:p-8">
            <div className="flex items-start justify-between border-b border-slate-800 pb-5">
              <div>
                <h2 className="font-semibold text-white">Live transcript</h2>
                <p className="mt-1 text-sm text-slate-500">Finalized speech appears above the changing draft.</p>
              </div>
              {language && <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-medium text-cyan-200">{language}</span>}
            </div>
            <div aria-live="polite" aria-atomic="false" className="mt-6 space-y-4 text-[15px] leading-7">
              {transcript && <p className="whitespace-pre-wrap text-slate-100">{transcript}</p>}
              {partial && <p className="whitespace-pre-wrap text-slate-400">{partial}</p>}
              {!transcript && !partial && <p className="mt-16 text-center text-sm text-slate-600">Your transcript will appear here when you begin speaking.</p>}
            </div>
          </section>
        </section>
        <footer className="mt-12 border-t border-slate-900 pt-5 text-xs leading-5 text-slate-600">
          Whisper returns buffered hypotheses, not token-by-token speech. Draft text can change; finalized segments are saved after you finish the recording.
        </footer>
      </div>
    </main>
  )
}
