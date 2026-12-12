import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HistoryPage } from './HistoryPage'
import { deleteTranscription, listTranscriptions } from '../transcriptions/api'

vi.mock('../transcriptions/api', () => ({
  listTranscriptions: vi.fn(),
  deleteTranscription: vi.fn(),
}))

const list = vi.mocked(listTranscriptions)
const remove = vi.mocked(deleteTranscription)
const row = {
  id: 'transcript-1', user_id: 'user-1', title: 'Planning call', original_text: 'Discuss launch',
  edited_text: null, language: 'en', duration: 61, status: 'completed' as const,
  created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
}

describe('transcription history', () => {
  beforeEach(() => {
    list.mockReset()
    remove.mockReset()
    list.mockResolvedValue({ items: [row], total: 1, limit: 20, offset: 0 })
  })

  it('loads records, applies search, and deletes after confirmation', async () => {
    render(<MemoryRouter><HistoryPage /></MemoryRouter>)
    expect(await screen.findByText('Planning call')).toBeInTheDocument()
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ limit: 20, offset: 0 }))

    fireEvent.change(screen.getByRole('textbox', { name: 'Search transcriptions' }), { target: { value: 'launch' } })
    await waitFor(() => expect(list).toHaveBeenCalledWith(expect.objectContaining({ search: 'launch' })), { timeout: 1000 })

    fireEvent.click(screen.getByRole('button', { name: /delete/i }))
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(remove).toHaveBeenCalledWith('transcript-1'))
    await waitFor(() => expect(list.mock.calls.length).toBeGreaterThanOrEqual(3))
  })

  it('surfaces history and deletion API failures to the user', async () => {
    list.mockRejectedValueOnce(new Error('offline'))
    render(<MemoryRouter><HistoryPage /></MemoryRouter>)
    expect(await screen.findByRole('alert')).toHaveTextContent(/Could not load your transcription history/)
  })

  it('shows an error when deletion fails', async () => {
    render(<MemoryRouter><HistoryPage /></MemoryRouter>)
    expect(await screen.findByText('Planning call')).toBeInTheDocument()
    remove.mockRejectedValue(new Error('offline'))
    fireEvent.click(screen.getByRole('button', { name: 'Delete transcript' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    expect(await screen.findByText(/could not be deleted/i)).toBeInTheDocument()
  })
})
