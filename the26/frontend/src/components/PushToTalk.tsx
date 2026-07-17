/**
 * PushToTalk — "🎙 ADDRESS THE COMMITTEE" hold-to-record mic dock.
 *
 * Hold the button → MediaRecorder captures webm/opus → POST /api/voice/stt
 * (Deepgram Nova-3) → emits demoBus 'director:speech' { transcript } for the
 * DIRECTOR agent. On #/scout the transcript also fills + submits the scout
 * brief input, so you can literally *speak* a player brief.
 *
 * Fixed bottom-center, committee + scout routes. Pulsing hot ring while
 * recording; graceful permission-denied state. Self-mounted via src/lib/voice.ts.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { demoBus } from '../lib/demoBus'
import {
  claimSingleton,
  fillScoutInput,
  isCommitteeRoute,
  isScoutRoute,
  releaseSingleton,
  voice,
} from '../lib/voice'

const PTT_CSS = `
@keyframes v26-ring {
  0%   { box-shadow: 0 0 0 0 rgba(228, 87, 46, .55); }
  70%  { box-shadow: 0 0 0 14px rgba(228, 87, 46, 0); }
  100% { box-shadow: 0 0 0 0 rgba(228, 87, 46, 0); }
}
.v26-recording { animation: v26-ring 1.1s ease-out infinite; }
@keyframes v26-toast-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
.v26-toast { animation: v26-toast-in .25s ease-out both; }
`

type PttState = 'idle' | 'recording' | 'busy' | 'denied' | 'error'

const MIN_RECORD_MS = 350
const TOAST_MS = 4000

function pickMime(): string {
  if (typeof MediaRecorder === 'undefined') return ''
  for (const m of ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']) {
    if (MediaRecorder.isTypeSupported(m)) return m
  }
  return ''
}

function useHash(): string {
  const [hash, setHash] = useState(() => window.location.hash)
  useEffect(() => {
    const onHash = () => setHash(window.location.hash)
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  return hash
}

export default function PushToTalk() {
  const [primary, setPrimary] = useState(false)
  useEffect(() => {
    if (!claimSingleton('push-to-talk')) return
    setPrimary(true)
    return () => releaseSingleton('push-to-talk')
  }, [])

  const hash = useHash()
  const snap = useSyncExternalStore(voice.subscribe, voice.getSnapshot)

  const [state, setState] = useState<PttState>('idle')
  const [toast, setToast] = useState<string | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const startedAtRef = useRef(0)
  const toastTimerRef = useRef(0)

  // cleanup on unmount
  useEffect(
    () => () => {
      recorderRef.current?.state === 'recording' && recorderRef.current.stop()
      streamRef.current?.getTracks().forEach((t) => t.stop())
      window.clearTimeout(toastTimerRef.current)
    },
    [],
  )

  if (!primary) return null
  const onScout = isScoutRoute(hash)
  if (!isCommitteeRoute(hash) && !onScout) return null
  if (snap.available !== true) return null // Deepgram unconfigured → hide

  const showToast = (msg: string) => {
    setToast(msg)
    window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(null), TOAST_MS)
  }

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
  }

  const transcribe = async (blob: Blob) => {
    setState('busy')
    try {
      const res = await fetch('/api/voice/stt', {
        method: 'POST',
        headers: { 'Content-Type': blob.type || 'audio/webm' },
        body: blob,
      })
      if (!res.ok) throw new Error(`stt ${res.status}`)
      const body = (await res.json()) as { transcript?: string; confidence?: number }
      const transcript = (body.transcript ?? '').trim()
      if (!transcript) {
        showToast('Nothing heard — hold and speak clearly.')
        setState('idle')
        return
      }
      // the DIRECTOR agent listens for this
      demoBus.emit('director:speech', {
        transcript,
        confidence: body.confidence ?? 0,
        source: 'push-to-talk',
      })
      if (isScoutRoute(window.location.hash)) fillScoutInput(transcript)
      showToast(`“${transcript}”`)
      setState('idle')
    } catch {
      showToast('Transcription failed — is the backend up?')
      setState('error')
      window.setTimeout(() => setState('idle'), 1500)
    }
  }

  const startRecording = async () => {
    if (state === 'recording' || state === 'busy') return
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setState('denied')
      showToast('Microphone not supported in this browser.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      const mime = pickMime()
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
      recorderRef.current = recorder
      chunksRef.current = []
      startedAtRef.current = Date.now()
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }
      recorder.onstop = () => {
        stopTracks()
        const tooShort = Date.now() - startedAtRef.current < MIN_RECORD_MS
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' })
        chunksRef.current = []
        if (tooShort || blob.size < 1024) {
          setState('idle')
          showToast('Hold the mic while you speak.')
          return
        }
        void transcribe(blob)
      }
      voice.mute() // the committee yields the floor while the director speaks
      recorder.start()
      setState('recording')
    } catch {
      stopTracks()
      setState('denied')
      showToast('Mic blocked — allow microphone access and try again.')
    }
  }

  const stopRecording = () => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
    else stopTracks()
  }

  const recording = state === 'recording'
  const busy = state === 'busy'
  const denied = state === 'denied'

  const label = recording
    ? 'The floor is yours…'
    : busy
      ? 'Transcribing…'
      : denied
        ? 'Mic blocked'
        : onScout
          ? 'Speak a scout brief'
          : 'Address the committee'

  return (
    <div className="no-print fixed bottom-4 left-1/2 z-[35] flex -translate-x-1/2 flex-col items-center gap-1.5">
      <style>{PTT_CSS}</style>

      {toast && (
        <div className="v26-toast max-w-[420px] rounded-md border border-pitch-700 bg-pitch-950/90 px-3 py-2 text-center font-mono text-[10px] text-ink/90 shadow-card backdrop-blur-md">
          {toast}
        </div>
      )}

      <button
        type="button"
        disabled={busy}
        onPointerDown={(e) => {
          e.preventDefault()
          void startRecording()
        }}
        onPointerUp={stopRecording}
        onPointerLeave={() => recording && stopRecording()}
        onPointerCancel={stopRecording}
        onContextMenu={(e) => e.preventDefault()}
        title="Hold to speak — Deepgram Nova-3 transcribes you live"
        className={[
          'kicker flex select-none items-center gap-2 rounded-full border px-4 py-2.5 text-[10px] shadow-card backdrop-blur-md transition-all duration-200 active:scale-[0.97]',
          recording
            ? 'v26-recording border-hot bg-hot/20 text-hot'
            : denied
              ? 'cursor-not-allowed border-hot/50 bg-pitch-950/85 text-hot/70'
              : busy
                ? 'cursor-wait border-gold/50 bg-pitch-950/85 text-gold/70'
                : 'border-pitch-500 bg-pitch-950/85 text-ink-muted hover:border-gold hover:text-gold',
        ].join(' ')}
      >
        <span className="text-sm leading-none" aria-hidden>
          🎙
        </span>
        {label}
        {recording && <span className="h-1.5 w-1.5 rounded-full bg-hot" aria-hidden />}
      </button>

      <p className="font-mono text-[8px] uppercase tracking-widest text-ink-muted/60">
        hold to talk · Deepgram Nova-3
      </p>
    </div>
  )
}
