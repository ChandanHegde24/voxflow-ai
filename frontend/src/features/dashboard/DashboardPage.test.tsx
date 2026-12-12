import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DashboardPage } from './DashboardPage'
import { getDashboardStats } from '../transcriptions/api'

vi.mock('../transcriptions/api', () => ({ getDashboardStats: vi.fn() }))

const loadStats = vi.mocked(getDashboardStats)

describe('dashboard', () => {
  beforeEach(() => loadStats.mockReset())

  it('renders account metrics, recent history, and navigation links', async () => {
    loadStats.mockResolvedValue({
      total_transcriptions: 3,
      total_duration_seconds: 3661,
      languages: [{ language: 'en', count: 2, duration_seconds: 3000 }],
      recent_transcriptions: [{
        id: 'transcript-1', user_id: 'user-1', title: 'Planning call', original_text: 'Discuss launch',
        edited_text: null, language: 'en', duration: 61, status: 'completed',
        created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
      }],
    })

    render(<MemoryRouter><DashboardPage /></MemoryRouter>)

    expect(await screen.findByText('3')).toBeInTheDocument()
    expect(screen.getByText('1h 1m')).toBeInTheDocument()
    expect(screen.getByText('Planning call')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /start recording/i })).toHaveAttribute('href', '/live')
    expect(screen.getByRole('link', { name: /view history/i })).toHaveAttribute('href', '/history')
  })

})
