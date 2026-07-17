/**
 * demoBus — tiny typed pub/sub shared by the SHOWTIME layer
 * (DemoDirector / AgentRoster / SponsorPulse) and, optionally, the app itself.
 *
 * The singleton is parked on `window` so HMR module duplication (or a second
 * bundle) still shares one bus. Zero dependencies, never throws.
 *
 * Integration is OPTIONAL: if the app never publishes, AgentRoster falls back
 * to a MutationObserver on the debate feed (see src/demo/dom.ts). If the app
 * wants richer signals, one line in the stream hook is enough:
 *
 *   demoBus.emit('agent:speak', { agent: ev.agent, kind: 'argument', source: 'app' })
 */
import type { AgentId } from '../types'

export type SpeakKind = 'argument' | 'dissent' | 'pick'

export interface DemoBusEvents {
  /** a committee persona just produced an argument / dissent / pick */
  'agent:speak': { agent: AgentId; kind: SpeakKind; source: 'app' | 'dom-observer' }
  /** the cinematic autopilot started */
  'demo:start': { autopilot: boolean }
  /** the cinematic autopilot ended */
  'demo:stop': { reason: 'finished' | 'user' | 'error' }
  /** the autopilot advanced to a new script step */
  'demo:step': { index: number; total: number; id: string; narration: string }
}

type AnyHandler = (payload: unknown) => void

class DemoBus {
  private handlers = new Map<keyof DemoBusEvents, Set<AnyHandler>>()

  /** Subscribe. Returns an unsubscribe function. */
  on<K extends keyof DemoBusEvents>(type: K, fn: (payload: DemoBusEvents[K]) => void): () => void {
    let set = this.handlers.get(type)
    if (!set) {
      set = new Set()
      this.handlers.set(type, set)
    }
    const handler = fn as unknown as AnyHandler
    set.add(handler)
    return () => {
      set.delete(handler)
    }
  }

  /** Publish. Handler exceptions are swallowed — the bus can never break the app. */
  emit<K extends keyof DemoBusEvents>(type: K, payload: DemoBusEvents[K]): void {
    const set = this.handlers.get(type)
    if (!set) return
    for (const fn of [...set]) {
      try {
        fn(payload)
      } catch {
        /* a bad subscriber must not break the broadcast */
      }
    }
  }
}

declare global {
  interface Window {
    __the26DemoBus?: DemoBus
  }
}

export const demoBus: DemoBus = (window.__the26DemoBus ??= new DemoBus())
