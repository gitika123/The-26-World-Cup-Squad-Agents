/**
 * useScoutStream — consumes GET /api/scout/stream?q= (SSE per §5: step_start /
 * step_done, `player` events WITHOUT a slot, ONE `argument` event with claims,
 * `text` chunks, `done`).
 *
 * The scout pipeline is live-backend only; if the fetch fails or the endpoint
 * 404s we surface `status: 'offline'` so the screen shows its styled
 * "SCOUT REQUIRES THE LIVE BACKEND" panel instead of crashing.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { consumeSSE } from '../lib/sse'
import type { Claim, Player } from '../types'

export type ScoutChipKey = 'enkrypt' | 'lyzr' | 'qdrant' | 'verify'
export type ChipState = 'idle' | 'active' | 'done'

export interface ScoutChip {
  key: ScoutChipKey
  label: string
  state: ChipState
  detail?: string
  summary?: string
}

const FRESH_CHIPS = (): ScoutChip[] => [
  { key: 'enkrypt', label: 'Enkrypt check', state: 'idle' },
  { key: 'lyzr', label: 'Lyzr parse', state: 'idle' },
  { key: 'qdrant', label: 'Qdrant search', state: 'idle' },
  { key: 'verify', label: 'Verify', state: 'idle' },
]

/** Map a §5 tool name onto one of the four pipeline chips. */
function chipFor(tool: string): ScoutChipKey {
  const t = tool.toLowerCase()
  if (t.includes('verify')) return 'verify'
  if (t.includes('guardrails') || t.includes('enkrypt')) return 'enkrypt'
  if (t.includes('qdrant') || t.includes('search') || t.includes('recommend')) return 'qdrant'
  return 'lyzr' // lyzr.run / llm parse / anything orchestration-shaped
}

export type ScoutStatus = 'idle' | 'running' | 'done' | 'offline' | 'error'

export interface ScoutState {
  status: ScoutStatus
  query: string
  chips: ScoutChip[]
  players: Player[]
  argument: { text: string; claims: Claim[] } | null
  summary: string
  error: string
}

const INITIAL: ScoutState = {
  status: 'idle',
  query: '',
  chips: FRESH_CHIPS(),
  players: [],
  argument: null,
  summary: '',
  error: '',
}

export function useScoutStream(): { state: ScoutState; run: (q: string) => void; reset: () => void } {
  const [state, setState] = useState<ScoutState>(INITIAL)
  const genRef = useRef(0)

  // cancel any in-flight stream on unmount
  useEffect(() => () => {
    genRef.current++
  }, [])

  const reset = useCallback(() => {
    genRef.current++
    setState(INITIAL)
  }, [])

  const run = useCallback((q: string) => {
    const query = q.trim()
    if (!query) return
    const gen = ++genRef.current
    const cancelled = () => gen !== genRef.current
    // step id → chip key, so step_done lights the right chip even out of order
    const stepChip = new Map<string, ScoutChipKey>()

    setState({ ...INITIAL, status: 'running', query, chips: FRESH_CHIPS() })

    const patchChip = (key: ScoutChipKey, patch: Partial<ScoutChip>) =>
      setState((s) => ({
        ...s,
        chips: s.chips.map((c) => (c.key === key ? { ...c, ...patch } : c)),
      }))

    const runStream = async () => {
      try {
        const res = await fetch(`/api/scout/stream?q=${encodeURIComponent(query)}`, {
          headers: { Accept: 'text/event-stream' },
        })
        if (!res.ok) throw new Error(`scout ${res.status}`)
        let sawEvent = false
        await consumeSSE(
          res,
          (ev) => {
            sawEvent = true
            if (cancelled()) return
            switch (ev.type) {
              case 'step_start': {
                const key = chipFor(ev.tool)
                stepChip.set(ev.id, key)
                patchChip(key, { state: 'active', detail: ev.detail })
                break
              }
              case 'step_done': {
                const key = stepChip.get(ev.id)
                if (key) patchChip(key, { state: 'done', summary: ev.result_summary })
                break
              }
              case 'player':
                setState((s) =>
                  s.players.some((p) => p.player_id === ev.player.player_id)
                    ? s
                    : { ...s, players: [...s.players, ev.player] },
                )
                break
              case 'argument':
                setState((s) => ({ ...s, argument: { text: ev.text, claims: ev.claims ?? [] } }))
                break
              case 'text':
                setState((s) => ({ ...s, summary: s.summary + ev.chunk }))
                break
              case 'done':
                setState((s) => ({
                  ...s,
                  status: 'done',
                  chips: s.chips.map((c) => (c.state === 'active' ? { ...c, state: 'done' } : c)),
                }))
                break
              case 'error':
                setState((s) => ({ ...s, status: 'error', error: ev.message }))
                break
              default:
                break // phases/picks are committee-only — ignore politely
            }
          },
          cancelled,
        )
        if (!sawEvent) throw new Error('empty stream')
        // stream closed without an explicit done — settle whatever we have
        if (!cancelled()) {
          setState((s) => (s.status === 'running' ? { ...s, status: s.players.length ? 'done' : 'offline' } : s))
        }
      } catch {
        if (!cancelled()) setState((s) => ({ ...s, status: 'offline' }))
      }
    }
    void runStream()
  }, [])

  return { state, run, reset }
}
