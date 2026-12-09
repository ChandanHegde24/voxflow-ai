import { AudioLines, Languages } from 'lucide-react'

export function HomePage() {
  return (
    <main className="min-h-screen bg-slate-950 px-6 py-16 text-slate-100">
      <section className="mx-auto max-w-3xl">
        <div className="mb-8 flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-400/10 text-cyan-300">
          <AudioLines aria-hidden="true" size={28} />
        </div>
        <p className="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300">VoxFlow AI</p>
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">A foundation for multilingual transcription.</h1>
        <p className="mt-5 max-w-2xl text-lg leading-8 text-slate-300">
          The project structure is ready for the planned speech-to-text platform. Recording,
          transcription, accounts, and history are not implemented yet.
        </p>
        <div className="mt-10 inline-flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-sm text-slate-300">
          <Languages aria-hidden="true" size={18} className="text-cyan-300" />
          Planned language focus: Hindi, English, and Hinglish
        </div>
      </section>
    </main>
  )
}
