export interface TranscriptionRecord {
  id: string
  title: string | null
  original_text: string
  edited_text: string | null
  language: string | null
  duration: number | null
  created_at: string
  updated_at: string
}

export type HistorySort = 'newest' | 'oldest'
