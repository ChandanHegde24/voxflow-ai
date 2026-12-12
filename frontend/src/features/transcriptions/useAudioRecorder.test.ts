import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAudioRecorder } from './useAudioRecorder'

class MockMediaRecorder {
  static isTypeSupported = () => true
  state: RecordingState = 'inactive'
  ondataavailable: ((event: BlobEvent) => void) | null = null
  onstop: (() => void) | null = null

  constructor(...args: unknown[]) { void args }
  start() { this.state = 'recording' }
  pause() { this.state = 'paused' }
  resume() { this.state = 'recording' }
  requestData() { this.ondataavailable?.({ data: new Blob(['last audio']) } as BlobEvent) }
  stop() {
    this.state = 'inactive'
    this.requestData()
    this.onstop?.()
  }
}

class MockWebSocket {
  static OPEN = 1
  static CLOSING = 2
  static CLOSED = 3
  static instances: MockWebSocket[] = []
  readyState = 0
  binaryType = ''
  onopen: (() => void) | null = null
  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: (() => void) | null = null
  onclose: (() => void) | null = null
  send = vi.fn()
  close = vi.fn(() => { this.readyState = MockWebSocket.CLOSED })

  constructor(...args: unknown[]) { void args; MockWebSocket.instances.push(this) }
  open() { this.readyState = MockWebSocket.OPEN; this.onopen?.() }
  message(value: object) { this.onmessage?.({ data: JSON.stringify(value) } as MessageEvent) }
}

function allowMicrophone() {
  const stop = vi.fn()
  const mediaStream = { getTracks: () => [{ stop }] } as unknown as MediaStream
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: vi.fn().mockResolvedValue(mediaStream) },
  })
  return { mediaStream, stop }
}

afterEach(() => {
  vi.unstubAllGlobals()
  MockWebSocket.instances = []
})

describe('useAudioRecorder', () => {
  it('starts recording, displays draft and final speech, then saves on completion', async () => {
    allowMicrophone()
    vi.stubGlobal('MediaRecorder', MockMediaRecorder)
    vi.stubGlobal('WebSocket', MockWebSocket)
    const { result } = renderHook(() => useAudioRecorder())

    await act(async () => { await result.current.start('Planning') })
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalled()
    const socket = MockWebSocket.instances[0]
    act(() => socket.open())
    expect(socket.send).toHaveBeenCalledWith(expect.stringContaining('"type":"start"'))
    act(() => socket.message({ type: 'session_started', session_id: 's1' }))
    expect(result.current.status).toBe('recording')
    expect(result.current.connection).toBe('connected')

    act(() => result.current.pause())
    expect(result.current.paused).toBe(true)
    expect(socket.send).toHaveBeenCalledWith(JSON.stringify({ type: 'pause' }))
    act(() => result.current.resume())
    expect(result.current.paused).toBe(false)
    expect(socket.send).toHaveBeenCalledWith(JSON.stringify({ type: 'resume' }))

    act(() => socket.message({
      type: 'partial_transcript', session_id: 's1', segment_id: 'draft',
      text: 'draft words', language: 'en', final: false,
    }))
    expect(result.current.partial).toBe('draft words')
    act(() => socket.message({
      type: 'final_segment', session_id: 's1', segment_id: 'final-1',
      text: 'confirmed words', language: 'en', final: true,
    }))
    expect(result.current.transcript).toBe('confirmed words')
    expect(result.current.partial).toBe('')

    act(() => result.current.stop())
    expect(result.current.status).toBe('processing')
    expect(socket.send).toHaveBeenCalledWith(expect.any(Blob))
    expect(socket.send).toHaveBeenCalledWith(JSON.stringify({ type: 'stop' }))
    act(() => socket.message({
      type: 'session_completed', session_id: 's1', transcription_id: 'saved-1',
      text: 'confirmed words', language: 'en', duration: 2,
    }))
    expect(result.current.status).toBe('completed')
    expect(result.current.transcriptId).toBe('saved-1')
  })

  it('reports denied microphone permission without opening a socket', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError')) },
    })
    vi.stubGlobal('MediaRecorder', MockMediaRecorder)
    vi.stubGlobal('WebSocket', MockWebSocket)
    const { result } = renderHook(() => useAudioRecorder())

    await act(async () => { await result.current.start() })

    expect(result.current.status).toBe('failed')
    expect(result.current.error).toMatch(/microphone access was denied/i)
    expect(MockWebSocket.instances).toHaveLength(0)
  })

  it('marks the session failed when the server disconnects before completion', async () => {
    allowMicrophone()
    vi.stubGlobal('MediaRecorder', MockMediaRecorder)
    vi.stubGlobal('WebSocket', MockWebSocket)
    const { result } = renderHook(() => useAudioRecorder())
    await act(async () => { await result.current.start() })
    const socket = MockWebSocket.instances[0]

    expect(result.current.connection).toBe('connecting')
    act(() => socket.open())
    act(() => socket.message({ type: 'session_started', session_id: 's1' }))
    act(() => socket.onclose?.())

    expect(result.current.status).toBe('failed')
    expect(result.current.connection).toBe('disconnected')
    expect(result.current.error).toMatch(/server disconnected/i)
  })
})
