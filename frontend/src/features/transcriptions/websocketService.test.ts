import { describe, expect, it, vi } from 'vitest'
import { parseServerEvent, sendAudioChunk, sendControl } from './websocketService'

describe('transcription WebSocket protocol', () => {
  it('parses partial and final transcript events with their distinct final states', () => {
    const partial = parseServerEvent(JSON.stringify({
      type: 'partial_transcript', session_id: 's1', segment_id: 's1-p',
      text: 'draft words', language: 'en', final: false,
    }))
    const final = parseServerEvent(JSON.stringify({
      type: 'final_segment', session_id: 's1', segment_id: 's1-1',
      text: 'confirmed words', language: 'en', final: true,
    }))

    expect(partial).toMatchObject({ type: 'partial_transcript', text: 'draft words', final: false })
    expect(final).toMatchObject({ type: 'final_segment', text: 'confirmed words', final: true })
  })

  it.each(['not json', JSON.stringify({ type: 'final_segment', text: 'missing identifiers' })])(
    'rejects malformed server message %s', (message) => {
      expect(() => parseServerEvent(message)).toThrow(/transcription service sent/i)
    },
  )

  it('sends only protocol controls and preserves binary audio chunks', () => {
    const socket = { readyState: WebSocket.OPEN, send: vi.fn() } as unknown as WebSocket
    const audio = new Blob(['audio bytes'], { type: 'audio/webm' })

    sendControl(socket, 'pause')
    sendAudioChunk(socket, audio)

    expect(socket.send).toHaveBeenNthCalledWith(1, JSON.stringify({ type: 'pause' }))
    expect(socket.send).toHaveBeenNthCalledWith(2, audio)
  })
})
