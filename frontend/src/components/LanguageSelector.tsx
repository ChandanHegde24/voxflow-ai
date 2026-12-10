interface LanguageSelectorProps {
  value: string
  onChange: (value: string) => void
  label?: string
  id?: string
}

export function LanguageSelector({ value, onChange, label = 'Language', id = 'language' }: LanguageSelectorProps) {
  return (
    <label className="grid gap-2 text-sm text-slate-400" htmlFor={id}>
      {label}
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className="min-h-11 rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100 outline-none transition focus:border-cyan-300 focus:ring-2 focus:ring-cyan-300/20">
        <option value="auto">Auto detect</option>
        <option value="en">English</option>
        <option value="hi">Hindi</option>
        <option value="hinglish">Hinglish (auto detect)</option>
      </select>
    </label>
  )
}
