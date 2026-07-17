/**
 * voice — the committee becomes AUDIBLE (VOICE agent, Deepgram Aura-2).
 *
 * A tiny singleton playback engine + external store:
 *   - speakAndWait(persona, text): fetch, play, and resolve when speech finishes
 *   - global enable / mute / skip, preference persisted in localStorage
 *   - one active Deepgram request/audio element with a six-second hard deadline
 *
 * Importing this module bootstraps <VoiceControls /> into a self-created host on
 * document.body. The singleton parks on `window` so HMR shares one engine.
 */
import type { AgentId } from '../types'

declare module './demoBus' {
  interface DemoBusEvents {
    'director:speech': { transcript: string; confidence: number; source: 'push-to-talk' }
  }
}

const PREF_KEY = 'the26:voice-enabled'
const HEALTH_RETRY_MS = 20000
const MAX_SPEAK_CHARS = 300
const FETCH_REVEAL_MS = 2500
const MAX_VOICE_MS = 6000

const CITE_RE = /\[\[cite:[^\]]*\]\]/g

/** Strip [[cite:...]] + emoji-ish clutter + collapse whitespace. */
export function cleanForSpeech(text: string): string {
  return text.replace(CITE_RE, '').replace(/\s+/g, ' ').trim().slice(0, MAX_SPEAK_CHARS)
}

export interface VoiceSnapshot {
  /** voice preference (persisted) */
  enabled: boolean
  /** /api/voice/health said Deepgram is configured (null = still checking) */
  available: boolean | null
  /** persona currently being voiced (null when idle) */
  speaking: AgentId | null
  /** retained for the compact controls status */
  queued: number
}

class VoiceEngine {
  private audio: HTMLAudioElement | null = null
  private abort: AbortController | null = null
  private finishActive: (() => void) | null = null
  private tail = Promise.resolve()
  private listeners = new Set<() => void>()
  private snapshot: VoiceSnapshot
  private healthTimer = 0
  private hasExplicitPreference = false

  constructor() {
    let enabled = false
    try {
      const saved = localStorage.getItem(PREF_KEY)
      this.hasExplicitPreference = saved !== null
      enabled = saved === '1'
    } catch {
      /* storage blocked — default off */
    }
    this.snapshot = { enabled, available: null, speaking: null, queued: 0 }
    void this.checkHealth()
    // Prime audio on the very first user gesture anywhere (covers the guided-demo
    // path where voice is enabled without a direct toggle click).
    try {
      const onFirst = () => this.unlockAudio()
      window.addEventListener('pointerdown', onFirst, { once: true })
      window.addEventListener('keydown', onFirst, { once: true })
    } catch {
      /* SSR/no-window — ignore */
    }
  }

  // ---- external store (React useSyncExternalStore-compatible) ----------------
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  getSnapshot = (): VoiceSnapshot => this.snapshot

  private update(patch: Partial<VoiceSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch }
    for (const fn of [...this.listeners]) {
      try {
        fn()
      } catch {
        /* a bad subscriber must not break playback */
      }
    }
  }

  // ---- health -----------------------------------------------------------------
  private async checkHealth(): Promise<void> {
    try {
      const res = await fetch('/api/voice/health', { headers: { Accept: 'application/json' } })
      const body: unknown = res.ok ? await res.json() : null
      const ok = !!body && (body as { status?: string }).status === 'ok'
      this.update({ available: ok })
      if (ok) return // configured — stop polling
    } catch {
      this.update({ available: false })
    }
    window.clearTimeout(this.healthTimer)
    this.healthTimer = window.setTimeout(() => void this.checkHealth(), HEALTH_RETRY_MS)
  }

  // Browsers block programmatic audio until a user gesture. The toggle click IS
  // a gesture, so we prime playback here by resuming an AudioContext + playing a
  // muted element once — later TTS then plays without an autoplay block.
  private unlocked = false
  private unlockAudio(): void {
    if (this.unlocked) return
    this.unlocked = true
    try {
      const Ctx = (window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
      if (Ctx) {
        const ctx = new Ctx()
        void ctx.resume().catch(() => undefined)
      }
      const a = new Audio()
      a.muted = true
      void a.play().then(() => a.pause()).catch(() => undefined)
    } catch {
      /* non-fatal */
    }
  }

  // ---- controls -----------------------------------------------------------------
  setEnabled(on: boolean): void {
    if (on) this.unlockAudio()
    this.hasExplicitPreference = true
    try {
      localStorage.setItem(PREF_KEY, on ? '1' : '0')
    } catch {
      /* non-fatal */
    }
    this.update({ enabled: on })
    if (!on) this.mute()
  }

  setSessionDefault(on: boolean): void {
    if (this.hasExplicitPreference || this.snapshot.enabled === on) return
    this.update({ enabled: on })
    if (!on) this.mute()
  }

  toggle(): void {
    this.setEnabled(!this.snapshot.enabled)
  }

  /** Stop the current line immediately. */
  skip(): void {
    this.abort?.abort()
    this.finishActive?.()
  }

  /** Stop all speech (stays enabled). */
  mute(): void {
    this.abort?.abort()
    this.finishActive?.()
    this.update({ speaking: null, queued: 0 })
  }

  // ---- speaking -----------------------------------------------------------------
  speakAndWait(persona: AgentId, text: string): Promise<void> {
    const run = () => this.playOne(persona, text)
    const result = this.tail.then(run, run)
    this.tail = result.catch(() => undefined)
    return result
  }

  private async playOne(persona: AgentId, text: string): Promise<void> {
    if (!this.snapshot.enabled || this.snapshot.available === false) return
    const clean = cleanForSpeech(text)
    if (!clean) return

    const abort = new AbortController()
    this.abort = abort
    let objectUrl = ''
    let deadline = 0
    try {
      const params = new URLSearchParams({ text: clean, persona })
      const timeout = window.setTimeout(() => abort.abort(), MAX_VOICE_MS)
      deadline = timeout
      const res = await fetch(`/api/voice/tts?${params.toString()}`, { signal: abort.signal })
      if (!res.ok) return
      const blob = await res.blob()
      if (abort.signal.aborted) return
      objectUrl = URL.createObjectURL(blob)
      const audio = new Audio(objectUrl)
      this.audio = audio
      this.update({ speaking: persona, queued: 0 })
      await new Promise<void>((resolve) => {
        let settled = false
        const finish = () => {
          if (settled) return
          settled = true
          resolve()
        }
        this.finishActive = finish
        abort.signal.addEventListener('abort', finish, { once: true })
        audio.addEventListener('ended', finish, { once: true })
        audio.addEventListener('error', finish, { once: true })
        void audio.play().catch(finish)
      })
    } catch {
      /* timeout, network failure, or cancellation — let the stream continue */
    } finally {
      window.clearTimeout(deadline)
      if (this.abort === abort) this.abort = null
      this.finishActive = null
      this.stopAudio()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
      this.update({ speaking: null, queued: 0 })
    }
  }

  waitForPlaybackStart(persona: AgentId): Promise<void> {
    if (!this.snapshot.enabled || this.snapshot.available === false) return Promise.resolve()
    if (this.snapshot.speaking === persona) return Promise.resolve()
    return new Promise((resolve) => {
      const off = this.subscribe(() => {
        if (this.snapshot.speaking === persona || !this.snapshot.enabled) {
          off()
          resolve()
        }
      })
      window.setTimeout(() => {
        off()
        resolve()
      }, FETCH_REVEAL_MS)
    })
  }

  private stopAudio(): void {
    const audio = this.audio
    this.audio = null
    if (!audio) return
    try {
      audio.pause()
      audio.removeAttribute('src')
    } catch {
      /* non-fatal */
    }
  }
}

declare global {
  interface Window {
    __the26Voice?: VoiceEngine
    __the26VoiceUiMounted?: boolean
    __the26VoiceSingletons?: Set<string>
  }
}

export const voice: VoiceEngine = (window.__the26Voice ??= new VoiceEngine())
export const speakAndWait = (persona: AgentId, text: string): Promise<void> => voice.speakAndWait(persona, text)

// ---- singleton mount guard (bootstrap + optional manual mounts coexist) ---------
export function claimSingleton(key: string): boolean {
  const set = (window.__the26VoiceSingletons ??= new Set<string>())
  if (set.has(key)) return false
  set.add(key)
  return true
}

export function releaseSingleton(key: string): void {
  window.__the26VoiceSingletons?.delete(key)
}

// ---- hash-route helpers (App.tsx uses a tiny hash router) -----------------------
export function isCommitteeRoute(hash: string): boolean {
  return /^#\/committee\//.test(hash)
}

export function isScoutRoute(hash: string): boolean {
  return /^#\/scout(\/|\?|$)/.test(hash)
}

// ---- scout handoff: fill + submit the scout brief with a spoken transcript ------
export function fillScoutInput(transcript: string): boolean {
  const input = document.querySelector<HTMLInputElement>('input[data-demo="scout-input"]')
  if (!input) return false
  // React controlled input: go through the native setter so onChange fires
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, transcript)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  const form = input.closest('form')
  window.setTimeout(() => form?.requestSubmit(), 150)
  return true
}

// ---- self-bootstrap: mount the voice UI with ZERO shared-file edits --------------
function bootstrapVoiceUI(): void {
  if (typeof document === 'undefined') return
  if (window.__the26VoiceUiMounted || document.getElementById('voice-ui-host')) return
  window.__the26VoiceUiMounted = true
  void (async () => {
    try {
      const [react, reactDom, controls] = await Promise.all([
        import('react'),
        import('react-dom/client'),
        import('../components/VoiceControls'),
      ])
      const host = document.createElement('div')
      host.id = 'voice-ui-host'
      document.body.appendChild(host)
      reactDom.createRoot(host).render(react.createElement(controls.default))
    } catch {
      window.__the26VoiceUiMounted = false // never break the app
    }
  })()
}

bootstrapVoiceUI()
