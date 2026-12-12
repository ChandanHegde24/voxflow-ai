import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { chunkIntervalMs, getSupportedAudioMimeType, getTranscriptionSocketUrl, parseServerEvent, sendAudioChunk, sendControl, type ClientControl, type ServerEvent } from './websocketService'

export type RecorderStatus = 'idle' | 'requesting_permission' | 'connecting' | 'recording' | 'processing' | 'completed' | 'failed'
export interface FinalTranscriptSegment { id: string; text: string; language: string | null }
export interface RecorderSnapshot {
  status: RecorderStatus
  connection: 'disconnected' | 'connecting' | 'connected'
  duration: number
  language: string | null
  partial: string
  segments: FinalTranscriptSegment[]
  transcriptId: string | null
  error: string | null
  paused: boolean
}

const initialSnapshot: RecorderSnapshot = {
  status: 'idle', connection: 'disconnected', duration: 0, language: null,
  partial: '', segments: [], transcriptId: null, error: null, paused: false,
}
const START_TIMEOUT_MS = 12_000
const PROCESSING_TIMEOUT_MS = 120_000

function friendlyError(error: unknown): string {
  if (error instanceof DOMException && error.name === 'NotAllowedError') return 'Microphone access was denied. Allow microphone access in your browser settings, then try again.'
  if (error instanceof DOMException && error.name === 'NotFoundError') return 'No microphone was found. Connect a microphone and try again.'
  if (error instanceof DOMException && error.name === 'NotReadableError') return 'Your microphone is busy in another app. Close that app and try again.'
  if (error instanceof Error) return error.message
  return 'The recording could not be started. Check your microphone and try again.'
}

function messageError(event: Extract<ServerEvent, { type: 'error' }>): string {
  if (event.code === 'asr_unavailable') return 'Speech recognition is temporarily unavailable. Please try again later.'
  if (event.code === 'audio_decode_failed' || event.code === 'unsupported_codec') return 'This recording format could not be decoded. Try another supported browser or codec.'
  if (event.code.includes('auth') || event.code.includes('unauthorized')) return 'Your session is not authorized for transcription. Sign in again or contact your workspace administrator.'
  if (event.code === 'audio_too_large' || event.code === 'message_too_large') return 'This recording reached the audio size limit. Finish it and start a new recording.'
  return event.message || 'The transcription service could not process this recording.'
}

export function useAudioRecorder() {
  const [snapshot, setSnapshot] = useState<RecorderSnapshot>(initialSnapshot)
  const socketRef = useRef<WebSocket | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const segmentIdsRef = useRef(new Set<string>())
  const pendingControlRef = useRef<ClientControl | null>(null)
  const stopSentRef = useRef(false)
  const sessionStartedRef = useRef(false)
  const completedRef = useRef(false)
  const cancelledRef = useRef(false)
  const lastServerMessageRef = useRef(Date.now())
  const startedAtRef = useRef<number | null>(null)
  const elapsedBeforeRunRef = useRef(0)

  const releaseResources = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    recorderRef.current = null
    if (socketRef.current && socketRef.current.readyState < WebSocket.CLOSING) socketRef.current.close()
    socketRef.current = null
  }, [])

  const fail = useCallback((message: string) => {
    if (completedRef.current || cancelledRef.current) return
    // Recorder cleanup can fire onstop; mark this session terminal first so
    // that handler cannot send a normal stop control and replace the failure.
    cancelledRef.current = true
    setSnapshot((current) => ({ ...current, status: 'failed', connection: 'disconnected', paused: false, error: message }))
    if (recorderRef.current?.state !== 'inactive') recorderRef.current?.stop()
    releaseResources()
  }, [releaseResources])

  const applyEvent = useCallback((event: ServerEvent) => {
    lastServerMessageRef.current = Date.now()
    if (event.type === 'session_started') {
      sessionStartedRef.current = true
      const recorder = recorderRef.current
      if (!recorder || recorder.state !== 'inactive') return
      try {
        recorder.start(chunkIntervalMs())
        startedAtRef.current = Date.now()
        elapsedBeforeRunRef.current = 0
        setSnapshot((current) => ({ ...current, status: 'recording', connection: 'connected', error: null }))
      } catch (error) { fail(friendlyError(error)) }
      return
    }
    if (event.type === 'partial_transcript') {
      setSnapshot((current) => ({ ...current, partial: event.text, language: event.language ?? current.language }))
      return
    }
    if (event.type === 'final_segment') {
      if (segmentIdsRef.current.has(event.segment_id)) return
      segmentIdsRef.current.add(event.segment_id)
      setSnapshot((current) => ({ ...current, segments: [...current.segments, { id: event.segment_id, text: event.text, language: event.language }], partial: '', language: event.language ?? current.language }))
      return
    }
    if (event.type === 'error') { fail(messageError(event)); return }
    if (event.type === 'session_completed') {
      completedRef.current = true
      setSnapshot((current) => ({
        ...current,
        status: event.cancelled ? 'idle' : 'completed', connection: 'disconnected',
        duration: event.duration || current.duration, language: event.language ?? current.language,
        partial: '', transcriptId: event.transcription_id, paused: false,
        segments: event.cancelled ? [] : current.segments,
        error: !event.cancelled && event.text.trim() && !event.transcription_id ? 'The transcript was recognized but could not be confirmed as saved.' : null,
      }))
      if (event.transcription_id) window.dispatchEvent(new Event('voxflow:transcriptions-updated'))
      releaseResources()
    }
  }, [fail, releaseResources])

  const start = useCallback(async (title = '') => {
    releaseResources()
    setSnapshot({ ...initialSnapshot, status: 'requesting_permission' })
    segmentIdsRef.current.clear()
    elapsedBeforeRunRef.current = 0
    startedAtRef.current = null
    completedRef.current = false
    cancelledRef.current = false
    pendingControlRef.current = null
    stopSentRef.current = false
    sessionStartedRef.current = false
    const mimeType = getSupportedAudioMimeType()
    if (!mimeType) { fail('This browser does not support a VoxFlow-compatible audio format. Use a current version of Chrome, Edge, or Firefox.'); return }
    if (!navigator.mediaDevices?.getUserMedia) { fail('Microphone access requires a supported browser and a secure (HTTPS) page.'); return }

    try {
      const noiseSuppression = localStorage.getItem('voxflow-noise-suppression') !== 'false'
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression, echoCancellation: true } })
      streamRef.current = stream
      const recorder = new MediaRecorder(stream, { mimeType })
      recorderRef.current = recorder
      const socket = new WebSocket(getTranscriptionSocketUrl())
      socket.binaryType = 'arraybuffer'
      socketRef.current = socket
      setSnapshot((current) => ({ ...current, status: 'connecting', connection: 'connecting' }))
      lastServerMessageRef.current = Date.now()

      recorder.ondataavailable = (event) => {
        if (event.data.size === 0) return
        try { sendAudioChunk(socket, event.data) }
        catch (error) { fail(friendlyError(error)); return }
        const pending = pendingControlRef.current
        if (pending) {
          pendingControlRef.current = null
          try {
            sendControl(socket, pending)
            if (pending === 'stop') stopSentRef.current = true
            if (pending === 'stop') setSnapshot((current) => ({ ...current, status: 'processing', connection: 'connected', paused: false }))
          } catch (error) { fail(friendlyError(error)) }
        }
      }
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop())
        if (!cancelledRef.current && !completedRef.current && !stopSentRef.current) {
          // A recorder stop always follows a user stop/cancel request. Never drop
          // the last dataavailable event before sending the matching protocol control.
          if (socket.readyState === WebSocket.OPEN) {
            try { sendControl(socket, 'stop'); stopSentRef.current = true; setSnapshot((current) => ({ ...current, status: 'processing', paused: false })) }
            catch (error) { fail(friendlyError(error)) }
          }
        }
      }

      socket.onopen = () => {
        try {
          socket.send(JSON.stringify({ type: 'start', codec: mimeType, language_hint: localStorage.getItem('voxflow-language') ?? 'auto', title: title.trim() || undefined }))
        } catch (error) { fail(friendlyError(error)) }
      }
      socket.onmessage = (message) => {
        try { applyEvent(parseServerEvent(message.data)) }
        catch (error) { fail(friendlyError(error)) }
      }
      socket.onerror = () => { if (!completedRef.current && !cancelledRef.current) fail('Could not connect to VoxFlow. Check the server, sign-in session, and network connection.') }
      socket.onclose = () => {
        if (!completedRef.current && !cancelledRef.current) fail('The transcription server disconnected before completing this recording. Your unfinished audio was discarded; please reconnect and try again.')
      }

      window.setTimeout(() => {
        if (!completedRef.current && !sessionStartedRef.current) fail('The transcription server did not respond in time. Check your connection and try again.')
      }, START_TIMEOUT_MS)
    } catch (error) {
      fail(friendlyError(error))
    }
  }, [applyEvent, fail, releaseResources])

  const pause = useCallback(() => {
    const recorder = recorderRef.current
    const socket = socketRef.current
    if (!recorder || recorder.state !== 'recording' || !socket || socket.readyState !== WebSocket.OPEN) return
    pendingControlRef.current = 'pause'
    if (startedAtRef.current !== null) elapsedBeforeRunRef.current += Math.floor((Date.now() - startedAtRef.current) / 1000)
    startedAtRef.current = null
    recorder.pause()
    recorder.requestData()
    setSnapshot((current) => ({ ...current, paused: true }))
  }, [])

  const resume = useCallback(() => {
    const recorder = recorderRef.current
    const socket = socketRef.current
    if (!recorder || recorder.state !== 'paused' || !socket || socket.readyState !== WebSocket.OPEN) return
    try {
      sendControl(socket, 'resume')
      recorder.resume()
      startedAtRef.current = Date.now()
      setSnapshot((current) => ({ ...current, paused: false, status: 'recording' }))
    } catch (error) { fail(friendlyError(error)) }
  }, [fail])

  const stop = useCallback(() => {
    const recorder = recorderRef.current
    if (!recorder || recorder.state === 'inactive') return
    pendingControlRef.current = 'stop'
    stopSentRef.current = false
    lastServerMessageRef.current = Date.now()
    if (recorder.state === 'paused') recorder.resume()
    recorder.stop()
  }, [])

  const cancel = useCallback(() => {
    cancelledRef.current = true
    pendingControlRef.current = null
    const socket = socketRef.current
    if (socket?.readyState === WebSocket.OPEN) {
      try { sendControl(socket, 'cancel') } catch { /* closing the socket discards the unpersisted session */ }
    }
    if (recorderRef.current?.state !== 'inactive') recorderRef.current?.stop()
    releaseResources()
    setSnapshot({ ...initialSnapshot, status: 'idle' })
  }, [releaseResources])

  useEffect(() => {
    const timer = window.setInterval(() => {
      const status = snapshot.status
      if (status === 'processing' && Date.now() - lastServerMessageRef.current > PROCESSING_TIMEOUT_MS) {
        fail('Transcription is taking too long and the server stopped responding. Please try a shorter recording.')
      }
      if (status === 'recording' && !snapshot.paused) {
        const activeDuration = startedAtRef.current === null ? 0 : Math.floor((Date.now() - startedAtRef.current) / 1000)
        setSnapshot((current) => ({ ...current, duration: elapsedBeforeRunRef.current + activeDuration }))
      }
    }, 1000)
    return () => window.clearInterval(timer)
  }, [snapshot.status, snapshot.paused, fail])

  useEffect(() => () => {
    cancelledRef.current = true
    if (recorderRef.current?.state !== 'inactive') recorderRef.current?.stop()
    releaseResources()
  }, [releaseResources])

  const transcript = useMemo(() => snapshot.segments.map((segment) => segment.text).join(' '), [snapshot.segments])
  return { ...snapshot, stream: streamRef.current, transcript, start, pause, resume, stop, cancel }
}
