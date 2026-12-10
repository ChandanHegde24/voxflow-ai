import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '../components/AppShell'
import { DashboardPage } from '../features/dashboard/DashboardPage'
import { EditorPage } from '../features/editor/EditorPage'
import { HistoryPage } from '../features/history/HistoryPage'
import { LiveTranscriptionPage } from '../features/live/LiveTranscriptionPage'
import { SettingsPage } from '../features/settings/SettingsPage'

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="live" element={<LiveTranscriptionPage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="transcriptions/:id" element={<EditorPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
