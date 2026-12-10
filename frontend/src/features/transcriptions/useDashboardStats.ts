import { useCallback, useEffect, useState } from 'react'
import { getDashboardStats, type DashboardStats } from './api'

export function useDashboardStats() {
  const [data, setData] = useState<DashboardStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(async () => {
    setLoading(true)
    setError(null)
    try { setData(await getDashboardStats()) }
    catch { setError('Could not load dashboard statistics. Check your connection and sign-in, then try again.') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { void reload() }, [reload])
  useEffect(() => {
    const handleUpdate = () => { void reload() }
    window.addEventListener('voxflow:transcriptions-updated', handleUpdate)
    return () => window.removeEventListener('voxflow:transcriptions-updated', handleUpdate)
  }, [reload])

  return { data, loading, error, reload }
}
