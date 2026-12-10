export interface TranscriptionRecord {
  id: string
  user_id: string
  title: string | null
  original_text: string
  edited_text: string | null
  language: string | null
  duration: number | null
  status: 'recording' | 'processing' | 'completed' | 'failed' | 'interrupted'
  created_at: string
  updated_at: string
}

export type HistorySort = 'newest' | 'oldest'
