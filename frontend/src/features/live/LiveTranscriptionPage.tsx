import { AudioRecorder } from '../../components/AudioRecorder'

export function LiveTranscriptionPage() {
  return <div className="space-y-7"><div><p className="text-sm text-cyan-300">Live workspace</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">Live transcription</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">Capture speech and follow the transcript as VoxFlow processes buffered audio. Microphone access is requested only when you start.</p></div><AudioRecorder /></div>
}
