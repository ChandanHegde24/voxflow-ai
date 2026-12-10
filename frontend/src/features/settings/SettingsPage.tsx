import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { LanguageSelector } from '../../components/LanguageSelector'

type Theme = 'dark' | 'light'
interface ShellContext { theme: Theme; setTheme: (theme: Theme) => void }

export function SettingsPage() {
  const { theme, setTheme } = useOutletContext<ShellContext>()
  const [language, setLanguage] = useState(() => localStorage.getItem('voxflow-language') ?? 'auto')
  const [noiseSuppression, setNoiseSuppression] = useState(() => localStorage.getItem('voxflow-noise-suppression') !== 'false')
  function updateLanguage(value: string) { setLanguage(value); localStorage.setItem('voxflow-language', value) }
  function updateNoiseSuppression(value: boolean) { setNoiseSuppression(value); localStorage.setItem('voxflow-noise-suppression', String(value)) }
  return <div className="space-y-7">
    <div><p className="text-sm text-cyan-300">Preferences</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">Settings</h1><p className="mt-2 text-sm text-slate-400">Personalize how VoxFlow behaves on this device.</p></div>
    <section className="divide-y divide-slate-800 rounded-2xl border border-slate-800 bg-slate-900/70 px-5 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-5 py-5"><div><h2 className="text-sm font-medium text-white">Preferred language</h2><p className="mt-1 text-xs text-slate-500">Used as a hint for new microphone sessions.</p></div><LanguageSelector value={language} onChange={updateLanguage} label="Preferred language" /></div>
      <div className="flex items-center justify-between gap-5 py-5"><div><h2 className="text-sm font-medium text-white">Appearance</h2><p className="mt-1 text-xs text-slate-500">Choose the theme for this device.</p></div><div role="group" aria-label="Theme preference" className="flex rounded-xl border border-slate-700 p-1"><button onClick={() => setTheme('dark')} aria-pressed={theme === 'dark'} className={`rounded-lg px-3 py-2 text-sm ${theme === 'dark' ? 'bg-cyan-300 text-slate-950' : 'text-slate-300'}`}>Dark</button><button onClick={() => setTheme('light')} aria-pressed={theme === 'light'} className={`rounded-lg px-3 py-2 text-sm ${theme === 'light' ? 'bg-cyan-300 text-slate-950' : 'text-slate-300'}`}>Light</button></div></div>
      <div className="flex items-center justify-between gap-5 py-5"><div><h2 className="text-sm font-medium text-white">Noise suppression</h2><p className="mt-1 text-xs text-slate-500">Request browser audio processing when recording.</p></div><button role="switch" aria-checked={noiseSuppression} onClick={() => updateNoiseSuppression(!noiseSuppression)} className={`relative h-6 w-11 rounded-full transition ${noiseSuppression ? 'bg-cyan-300' : 'bg-slate-700'}`}><span className={`absolute top-1 h-4 w-4 rounded-full bg-slate-950 transition ${noiseSuppression ? 'left-6' : 'left-1'}`} /></button></div>
      <p className="py-4 text-xs text-slate-500">Preferences are stored locally. Account synchronization will be added with the settings API.</p>
    </section>
  </div>
}
