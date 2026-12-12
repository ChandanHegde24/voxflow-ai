import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { EditorPage } from './EditorPage'
import { getTranscription, updateTranscription } from '../transcriptions/api'

vi.mock('../transcriptions/api', () => ({
  getTranscription: vi.fn(),
  updateTranscription: vi.fn(),
}))

const loadRecord = vi.mocked(getTranscription)
const saveRecord = vi.mocked(updateTranscription)
const record = {
  id: 'abc', user_id: 'user-1', title: 'Call', original_text: 'Original words', edited_text: null,
  language: 'en', duration: 10, status: 'completed' as const,
  created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
}

function renderEditor() {
  return render(<MemoryRouter initialEntries={['/transcriptions/abc']}>
    <Routes><Route path="/transcriptions/:id" element={<EditorPage />} /></Routes>
  </MemoryRouter>)
}

describe('transcript editor', () => {
  it('loads a transcript, saves edits, and announces completion', async () => {
    loadRecord.mockResolvedValue(record)
    saveRecord.mockResolvedValue({ ...record, title: 'Reviewed call', edited_text: 'Corrected words' })
    renderEditor()

    expect(await screen.findByDisplayValue('Call')).toBeInTheDocument()
    const editor = screen.getByRole('textbox', { name: 'Edit transcript' })
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Reviewed call' } })
    fireEvent.change(editor, { target: { value: 'Corrected words' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(saveRecord).toHaveBeenCalledWith('abc', {
      title: 'Reviewed call', edited_text: 'Corrected words',
    }))
    expect(await screen.findByRole('status')).toHaveTextContent('Changes saved.')
  })

  it('shows an error if the transcript cannot be loaded', async () => {
    loadRecord.mockRejectedValue(new Error('not found'))
    renderEditor()

    expect(await screen.findByRole('alert')).toHaveTextContent('This transcription could not be loaded')
  })
})
