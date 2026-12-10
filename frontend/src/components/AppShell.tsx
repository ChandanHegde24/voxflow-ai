import { useEffect, useState, type ReactNode } from 'react'
import { Outlet } from 'react-router-dom'
import { Header } from './Header'
import { Sidebar } from './Sidebar'

type Theme = 'dark' | 'light'

export function AppShell({ children }: { children?: ReactNode }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [theme, setTheme] = useState<Theme>(() => localStorage.getItem('voxflow-theme') === 'light' ? 'light' : 'dark')

  useEffect(() => {
    document.documentElement.classList.toggle('theme-light', theme === 'light')
    localStorage.setItem('voxflow-theme', theme)
  }, [theme])

  return (
    <div className="app-shell min-h-screen bg-[#080d17] text-slate-100">
      <Sidebar open={mobileNavOpen} onNavigate={() => setMobileNavOpen(false)} />
      <div className="min-h-screen lg:pl-[260px]">
        <Header theme={theme} onThemeToggle={() => setTheme((current) => current === 'dark' ? 'light' : 'dark')} onMenuClick={() => setMobileNavOpen(true)} />
        <main className="mx-auto w-full max-w-[1500px] px-5 py-7 sm:px-8 sm:py-9">{children ?? <Outlet context={{ theme, setTheme }} />}</main>
      </div>
    </div>
  )
}
