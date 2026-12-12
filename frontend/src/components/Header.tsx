import { Menu, Moon, Sun } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'

interface HeaderProps {
  theme: 'dark' | 'light'
  onThemeToggle: () => void
  onMenuClick: () => void
}

const pageTitles: Record<string, { title: string; subtitle: string }> = {
  '/': { title: 'Dashboard', subtitle: 'A clear view of your transcription workspace.' },
  '/live': { title: 'Live transcription', subtitle: 'Capture speech and follow the draft as it updates.' },
  '/history': { title: 'Transcription history', subtitle: 'Search and manage your completed recordings.' },
  '/settings': { title: 'Settings', subtitle: 'Make VoxFlow work the way you do.' },
}

export function Header({ theme, onThemeToggle, onMenuClick }: HeaderProps) {
  const { pathname } = useLocation()
  const page = pathname.startsWith('/transcriptions/')
    ? { title: 'Transcript editor', subtitle: 'Review and refine a saved transcript.' }
    : pageTitles[pathname] ?? pageTitles['/']
  return (
    <header className="flex min-h-[76px] items-center justify-between gap-4 border-b border-slate-800 px-5 sm:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button onClick={onMenuClick} aria-label="Open navigation" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-800 text-slate-300 hover:bg-slate-800 lg:hidden"><Menu size={19} /></button>
        <div className="min-w-0"><p className="truncate text-lg font-semibold text-white">{page.title}</p><p className="hidden truncate text-xs text-slate-500 sm:block">{page.subtitle}</p></div>
      </div>
      <div className="flex items-center gap-2 sm:gap-3">
        {pathname !== '/' && <Link to="/live" className="rounded-xl bg-cyan-300 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-200 sm:px-4 sm:text-sm">New recording</Link>}
        <button onClick={onThemeToggle} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} className="grid h-10 w-10 place-items-center rounded-xl border border-slate-800 text-slate-300 transition hover:bg-slate-800">
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>
      </div>
    </header>
  )
}
