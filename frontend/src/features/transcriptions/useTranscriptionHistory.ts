import { useCallback, useEffect, useRef, useState } from 'react'
import { listTranscriptions, type HistoryQuery, type TranscriptionPage } from './api'

export function useTranscriptionHistory(query: HistoryQuery) {
  const [data, setData] = useState<TranscriptionPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const requestId = useRef(0)
  const reload = useCallback(async () => {
    const currentRequest = ++requestId.current
    setLoading(true)
    setError(null)
    try {
      const response = await listTranscriptions(query)
      if (currentRequest === requestId.current) setData(response)
    } catch {
      if (currentRequest === requestId.current) setError('Could not load your transcription history. Check your connection and sign-in, then try again.')
    } finally {
      if (currentRequest === requestId.current) setLoading(false)
    }
  }, [query.limit, query.offset, query.search, query.language, query.sort])

  useEffect(() => { void reload() }, [reload])
  useEffect(() => {
    const handleUpdate = () => { void reload() }
    window.addEventListener('voxflow:transcriptions-updated', handleUpdate)
    return () => window.removeEventListener('voxflow:transcriptions-updated', handleUpdate)
  }, [reload])

  return { data, loading, error, reload }
}
