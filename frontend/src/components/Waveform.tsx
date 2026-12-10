import { useEffect, useState } from 'react'

interface WaveformProps {
  stream: MediaStream | null
  active: boolean
  paused: boolean
}

export function Waveform({ stream, active, paused }: WaveformProps) {
  const [levels, setLevels] = useState<number[]>(Array.from({ length: 32 }, () => 0.08))

  useEffect(() => {
    if (!stream || !active || paused) {
      setLevels(Array.from({ length: 32 }, () => 0.08))
      return
    }
    const AudioContextConstructor = window.AudioContext
    if (!AudioContextConstructor) return
    const context = new AudioContextConstructor()
    const analyser = context.createAnalyser()
    analyser.fftSize = 128
    const source = context.createMediaStreamSource(stream)
    source.connect(analyser)
    const data = new Uint8Array(analyser.frequencyBinCount)
    let frame = 0
    let animationId = 0
    const draw = () => {
      analyser.getByteFrequencyData(data)
      const next = Array.from({ length: 32 }, (_, index) => {
        const value = data[Math.floor(index * data.length / 32)] ?? 0
        return Math.max(0.08, Math.min(1, value / 150))
      })
      frame += 1
      if (frame % 3 === 0) setLevels(next)
      animationId = requestAnimationFrame(draw)
    }
    void context.resume()
    draw()
    return () => {
      cancelAnimationFrame(animationId)
      source.disconnect()
      analyser.disconnect()
      void context.close()
    }
  }, [stream, active, paused])

  return (
    <div className="flex h-16 items-center justify-center gap-1" role="img" aria-label={active ? paused ? 'Waveform paused' : 'Live microphone waveform' : 'Waveform idle'}>
      {levels.map((level, index) => <span key={index} className={`w-1.5 rounded-full transition-[height,opacity] duration-100 ${active && !paused ? 'bg-cyan-300' : 'bg-slate-700'}`} style={{ height: `${Math.max(8, level * 52)}px`, opacity: active && !paused ? 0.55 + level * 0.45 : 0.6 }} />)}
    </div>
  )
}
