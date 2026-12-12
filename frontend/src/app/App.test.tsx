import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { getDashboardStats, listTranscriptions } from '../features/transcriptions/api'

vi.mock('../features/transcriptions/api', () => ({
  getDashboardStats: vi.fn(),
  listTranscriptions: vi.fn(),
  getTranscription: vi.fn(),
  updateTranscription: vi.fn(),
  deleteTranscription: vi.fn(),
}))

const dashboard = vi.mocked(getDashboardStats)
const history = vi.mocked(listTranscriptions)

describe('application navigation', () => {
  beforeEach(() => {
    dashboard.mockResolvedValue({
      total_transcriptions: 0,
      total_duration_seconds: 0,
      languages: [],
      recent_transcriptions: [],
    })
    history.mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 })
  })

  it('routes between overview, live recording, and history from the primary navigation', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><App /></MemoryRouter>)

    expect(await screen.findByRole('heading', { name: 'Good to see you' })).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Live transcription' }))
    expect(await screen.findAllByRole('heading', { name: 'Live transcription' })).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Start recording' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'History' }))
    expect(await screen.findAllByRole('heading', { name: 'Transcription history' })).toHaveLength(2)
    await waitFor(() => expect(history).toHaveBeenCalled())
  })
})
