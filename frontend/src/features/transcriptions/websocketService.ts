export type ClientControl = 'pause' | 'resume' | 'stop' | 'cancel'

export interface SessionStartedEvent { type: 'session_started'; session_id: string }
export interface PartialTranscriptEvent { type: 'partial_transcript'; session_id: string; segment_id: string; text: string; language: string | null; final: false }
export interface FinalSegmentEvent { type: 'final_segment'; session_id: string; segment_id: string; text: string; language: string | null; final: true }
export interface SessionCompletedEvent { type: 'session_completed'; session_id: string; transcription_id: string | null; text: string; language: string | null; duration: number; cancelled?: boolean }
export interface ProtocolErrorEvent { type: 'error'; code: string; message: string; session_id: string | null }
export type ServerEvent = SessionStartedEvent | PartialTranscriptEvent | FinalSegmentEvent | SessionCompletedEvent | ProtocolErrorEvent

const codecCandidates = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm']

export function getSupportedAudioMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null
  return codecCandidates.find((mimeType) => MediaRecorder.isTypeSupported(mimeType)) ?? null
}

export function getTranscriptionSocketUrl(): string {
  const configuredUrl = import.meta.env.VITE_TRANSCRIPTION_WS_URL
  const localBackend = 'ws://localhost:8000/ws/transcribe'
  const deployedBackend = `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws/transcribe`
  const url = new URL(configuredUrl || (import.meta.env.DEV ? localBackend : deployedBackend))
  if (location.protocol === 'https:' && url.protocol !== 'wss:') {
    throw new Error('Secure pages require a secure transcription connection (WSS).')
  }
  if (url.protocol !== 'ws:' && url.protocol !== 'wss:') throw new Error('The transcription connection URL is invalid.')
  return url.toString()
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requiredString(value: unknown): value is string { return typeof value === 'string' }
function nullableString(value: unknown): value is string | null { return value === null || typeof value === 'string' }

export function parseServerEvent(data: unknown): ServerEvent {
  let value: unknown
  try { value = JSON.parse(typeof data === 'string' ? data : String(data)) as unknown }
  catch { throw new Error('The transcription service sent an unreadable response.') }
  if (!isObject(value) || !requiredString(value.type)) throw new Error('The transcription service sent an invalid response.')
  if (value.type === 'session_started' && requiredString(value.session_id)) return { type: value.type, session_id: value.session_id }
  if (value.type === 'partial_transcript' && requiredString(value.session_id) && requiredString(value.segment_id) && requiredString(value.text) && nullableString(value.language)) {
    return { type: value.type, session_id: value.session_id, segment_id: value.segment_id, text: value.text, language: value.language, final: false }
  }
  if (value.type === 'final_segment' && requiredString(value.session_id) && requiredString(value.segment_id) && requiredString(value.text) && nullableString(value.language)) {
    return { type: value.type, session_id: value.session_id, segment_id: value.segment_id, text: value.text, language: value.language, final: true }
  }
  if (value.type === 'session_completed' && requiredString(value.session_id) && nullableString(value.transcription_id) && requiredString(value.text) && nullableString(value.language) && typeof value.duration === 'number') {
    return { type: value.type, session_id: value.session_id, transcription_id: value.transcription_id, text: value.text, language: value.language, duration: value.duration, cancelled: value.cancelled === true }
  }
  if (value.type === 'error' && requiredString(value.code) && requiredString(value.message) && nullableString(value.session_id)) {
    return { type: value.type, code: value.code, message: value.message, session_id: value.session_id }
  }
  throw new Error('The transcription service sent an incomplete or unsupported response.')
}

export function sendControl(socket: WebSocket, type: ClientControl): void {
  if (socket.readyState !== WebSocket.OPEN) throw new Error('The transcription connection is no longer available.')
  socket.send(JSON.stringify({ type }))
}

export function sendAudioChunk(socket: WebSocket, chunk: Blob): void {
  if (!chunk.size) return
  if (socket.readyState !== WebSocket.OPEN) throw new Error('The transcription connection closed before the audio could be sent.')
  // Preserve the bytes from one continuous MediaRecorder container. The backend
  // appends these binary frames before decoding; each frame is not a standalone file.
  socket.send(chunk)
}

export function chunkIntervalMs(): number {
  const configured = Number(import.meta.env.VITE_AUDIO_CHUNK_INTERVAL_MS)
  return Number.isInteger(configured) && configured >= 250 && configured <= 5000 ? configured : 1000
}
