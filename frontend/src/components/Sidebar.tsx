import { AudioLines, AudioWaveform, Clock3, LayoutDashboard, Settings2, X } from 'lucide-react'
import { NavLink } from 'react-router-dom'

interface SidebarProps {
  open: boolean
  onNavigate: () => void
}

const navigation = [
  { label: 'Overview', to: '/', icon: LayoutDashboard, end: true },
  { label: 'Live transcription', to: '/live', icon: AudioWaveform },
  { label: 'History', to: '/history', icon: Clock3 },
  { label: 'Settings', to: '/settings', icon: Settings2 },
]

export function Sidebar({ open, onNavigate }: SidebarProps) {
  return (
    <>
      {open && <button aria-label="Close navigation" className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={onNavigate} />}
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-[260px] flex-col border-r border-slate-800 bg-[#0b1220] p-5 transition-transform duration-200 lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex items-center gap-3 px-1 py-2">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-300 text-slate-950"><AudioLines size={21} aria-hidden="true" /></span>
          <div className="min-w-0"><p className="font-semibold tracking-wide text-white">VoxFlow <span className="text-cyan-300">AI</span></p><p className="text-xs text-slate-500">Speech workspace</p></div>
          <button onClick={onNavigate} aria-label="Close navigation" className="ml-auto rounded-lg p-1 text-slate-400 hover:bg-slate-800 lg:hidden"><X size={19} /></button>
        </div>
        <p className="mb-3 mt-10 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-600">Workspace</p>
        <nav aria-label="Primary navigation" className="space-y-1">
          {navigation.map(({ label, to, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} onClick={onNavigate} className={({ isActive }) => `flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm transition ${isActive ? 'bg-cyan-300/10 font-medium text-cyan-200' : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-100'}`}>
              <Icon size={18} aria-hidden="true" />{label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-200"><span className="h-2 w-2 rounded-full bg-cyan-300" /> Whisper workspace</div>
          <p className="mt-2 text-xs leading-5 text-slate-500">Buffered multilingual speech recognition.</p>
        </div>
      </aside>
    </>
  )
}
