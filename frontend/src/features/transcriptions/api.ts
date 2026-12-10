import { apiClient } from '../../lib/api'
import type { TranscriptionRecord } from './types'

export interface TranscriptionPage {
  items: TranscriptionRecord[]
  total: number
  limit: number
  offset: number
}
export interface HistoryQuery { limit?: number; offset?: number; search?: string; language?: string; sort?: 'asc' | 'desc' }
export interface UpdateTranscription { title?: string | null; edited_text?: string | null }
export interface LanguageDistribution { language: string; count: number; duration_seconds: number }
export interface DashboardStats {
  total_transcriptions: number
  total_duration_seconds: number
  languages: LanguageDistribution[]
  recent_transcriptions: TranscriptionRecord[]
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const { data } = await apiClient.get<DashboardStats>('/transcriptions/dashboard')
  return data
}

export async function listTranscriptions(query: HistoryQuery = {}): Promise<TranscriptionPage> {
  const { data } = await apiClient.get<TranscriptionPage>('/transcriptions', { params: query })
  return data
}

export async function getTranscription(id: string): Promise<TranscriptionRecord> {
  const { data } = await apiClient.get<TranscriptionRecord>(`/transcriptions/${encodeURIComponent(id)}`)
  return data
}

export async function updateTranscription(id: string, values: UpdateTranscription): Promise<TranscriptionRecord> {
  const { data } = await apiClient.put<TranscriptionRecord>(`/transcriptions/${encodeURIComponent(id)}`, values)
  return data
}

export async function deleteTranscription(id: string): Promise<void> {
  await apiClient.delete(`/transcriptions/${encodeURIComponent(id)}`)
}
