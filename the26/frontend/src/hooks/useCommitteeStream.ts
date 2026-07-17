/**
 * useCommitteeStream — consumes the committee SSE stream and dispatches every
 * §5 event into the reducer.
 *
 * RESILIENCE CONTRACT (CONTRACTS.md §8 + SPEC §11): if /api/health is
 * unreachable, the stream fetch fails, or ?replay=1 is set, we transparently
 * switch to the bundled replay session (src/assets/replay_usa.jsonl) played on
 * a 100–250 ms randomized timer. The demo can never break.
 */
import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import {
  committeeReducer,
  initialCommitteeState,
  type CommitteeState,
} from '../state/committeeReducer'
import {
  briefQuery,
  DEFAULT_BRIEF,
  type AgentId,
  type BriefParams,
  type CommitteeEvent,
  type Player,
} from '../types'
import { loadReplayEvents } from '../replay/replaySource'
import { synthesizeWhatIf } from '../replay/whatif'
import { demoBus } from '../lib/demoBus'
import { speakAndWait, voice } from '../lib/voice'
import poolJson from '../replay/usaPool.json'

/** Publish agent activity to the SHOWTIME layer (AgentRoster dock). */
function announce(ev: CommitteeEvent): void {
  if (ev.type === 'argument' || ev.type === 'dissent' || ev.type === 'pick') {
    demoBus.emit('agent:speak', {
      agent: ev.type === 'pick' ? 'gaffer' : ev.agent,
      kind: ev.type,
      source: 'app',
    })
  }
}

function voicedEvent(ev: CommitteeEvent): { persona: AgentId; text: string } | null {
  if (ev.type === 'argument' && ev.spot) return { persona: ev.agent, text: ev.text }
  if (ev.type === 'dissent' && ev.spot) return { persona: ev.agent, text: ev.text }
  if (ev.type === 'pick' && ev.spot) return { persona: 'gaffer', text: ev.rationale }
  return null
}

const BUNDLED_POOL = poolJson as Player[]

export type StreamMode = 'connecting' | 'live' | 'replay'

const HEALTH_TIMEOUT_MS = 2500

async function backendHealthy(): Promise<boolean> {
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), HEALTH_TIMEOUT_MS)
    const res = await fetch('/api/health', { signal: ctrl.signal })
    clearTimeout(timer)
    if (!res.ok) return false
    const body = await res.json().catch(() => null)
    return !!body && body.status === 'ok'
  } catch {
    return false
  }
}

/** Parse a fetch-streamed SSE body, invoking onEvent per `data: {json}` block.
 *  (exported so the director's ChallengeModal can consume its own stream) */
export async function consumeSSE(
  res: Response,
  onEvent: (ev: CommitteeEvent) => void | Promise<void>,
  cancelled: () => boolean,
): Promise<void> {
  if (!res.body) throw new Error('no response body')
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (cancelled()) {
      await reader.cancel().catch(() => undefined)
      return
    }
    if (done) break
    buf += decoder.decode(value, { stream: true })
    let idx: number
    while ((idx = buf.indexOf('\n\n')) !== -1) {
      const block = buf.slice(0, idx)
      buf = buf.slice(idx + 2)
      for (const line of block.split('\n')) {
        const t = line.trim()
        if (!t.startsWith('data:')) continue
        try {
          await onEvent(JSON.parse(t.slice(5).trim()) as CommitteeEvent)
        } catch {
          /* malformed line — skip */
        }
      }
    }
  }
}

const delayFor = (ev: CommitteeEvent): number =>
  ev.type === 'text'
    ? 60 + Math.random() * 90 // minutes type on briskly
    : 100 + Math.random() * 150 // 100–250 ms per the replay contract

export interface CommitteeStream {
  state: CommitteeState
  mode: StreamMode
  /** rule a filled slot's player out with injury; triggers the what-if flow */
  ruleOut: (slot: string, player: Player) => void
  /** true while a what-if mini-session is streaming */
  whatifBusy: boolean
  /** director override after a challenge — swaps the board player on `spot` */
  applyOverride: (spot: string, player: Player, caseText: string) => void
  approveProposal: (id: string) => void
  keepProposal: (id: string, reason: string) => void
  replaceProposal: (id: string, player: Player, reason: string) => void
}

/**
 * `brief` gates the session: while it is null (and not in replay mode) the
 * stream never starts — CommitteeRoom shows the BriefPanel instead. Replay
 * mode (?replay=1 / backend down) bypasses the gate with committee defaults
 * so the demo autopilot's straight navigation keeps working.
 */
export function useCommitteeStream(
  nation: string,
  forceReplay: boolean,
  brief: BriefParams | null,
): CommitteeStream {
  const [state, dispatch] = useReducer(committeeReducer, initialCommitteeState)
  const [mode, setMode] = useState<StreamMode>('connecting')
  const [whatifBusy, setWhatifBusy] = useState(false)

  // generation token — bump to cancel any in-flight session/timers
  const genRef = useRef(0)
  const stateRef = useRef(state)
  stateRef.current = state
  const modeRef = useRef(mode)
  modeRef.current = mode

  const dispatchEvent = useCallback(async (ev: CommitteeEvent, gen: number) => {
    const voiced = voicedEvent(ev)
    if (!voiced) {
      dispatch({ type: 'event', ev })
      announce(ev)
      return
    }
    const speech = speakAndWait(voiced.persona, voiced.text)
    await Promise.race([voice.waitForPlaybackStart(voiced.persona), speech])
    if (gen !== genRef.current) return
    dispatch({ type: 'event', ev })
    announce(ev)
    await speech
  }, [])

  const playEvents = useCallback((events: CommitteeEvent[], gen: number, onDone?: () => void) => {
    const run = async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 300))
      for (const ev of events) {
        if (gen !== genRef.current) return
        await dispatchEvent(ev, gen)
        await new Promise((resolve) => window.setTimeout(resolve, delayFor(ev)))
      }
      onDone?.()
    }
    void run()
  }, [dispatchEvent])

  const startReplay = useCallback(
    (gen: number) => {
      voice.setSessionDefault(true)
      setMode('replay')
      dispatch({ type: 'reset' })
      dispatch({ type: 'stream_open' })
      // seed source rows so cite badges verify claims about snubbed players too
      dispatch({ type: 'seed_players', players: BUNDLED_POOL })
      playEvents(loadReplayEvents(), gen)
    },
    [playEvents],
  )

  useEffect(() => {
    // gate: no brief yet and not in replay mode → BriefPanel is on screen
    if (!forceReplay && brief === null) return

    const gen = ++genRef.current
    const cancelled = () => gen !== genRef.current
    const guided =
      forceReplay ||
      new URLSearchParams(window.location.search).get('autopilot') === '1' ||
      new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('autopilot') === '1'
    voice.setSessionDefault(guided)
    dispatch({ type: 'reset' })
    dispatch({ type: 'set_brief', brief: brief ?? DEFAULT_BRIEF })
    setMode('connecting')
    setWhatifBusy(false)

    const run = async () => {
      if (forceReplay) {
        startReplay(gen)
        return
      }
      const healthy = await backendHealthy()
      if (cancelled()) return
      if (!healthy) {
        startReplay(gen)
        return
      }
      try {
        const res = await fetch(
          `/api/committee/select/stream?nation=${encodeURIComponent(nation)}${briefQuery(brief)}`,
          { headers: { Accept: 'text/event-stream' } },
        )
        if (!res.ok) throw new Error(`stream ${res.status}`)
        if (cancelled()) return
        setMode('live')
        dispatch({ type: 'stream_open' })
        // non-blocking: pull the nation pool so dissent cites about snubs can verify
        void fetch(`/api/players?nation=${encodeURIComponent(nation)}`)
          .then((r) => (r.ok ? r.json() : []))
          .then((rows: Player[]) => {
            if (!cancelled() && Array.isArray(rows) && rows.length) {
              dispatch({ type: 'seed_players', players: rows })
            }
          })
          .catch(() => undefined)
        let sawEvent = false
        await consumeSSE(
          res,
          async (ev) => {
            sawEvent = true
            await dispatchEvent(ev, gen)
          },
          cancelled,
        )
        if (!sawEvent) throw new Error('empty stream')
      } catch {
        if (!cancelled()) startReplay(gen)
      }
    }
    void run()

    return () => {
      genRef.current++
    }
  }, [nation, forceReplay, brief, dispatchEvent, startReplay])

  const ruleOut = useCallback(
    (slot: string, player: Player) => {
      const gen = genRef.current
      dispatch({ type: 'rule_out', slot })
      setWhatifBusy(true)
      const finish = () => setWhatifBusy(false)

      if (modeRef.current === 'live') {
        const run = async () => {
          try {
            const res = await fetch(
              `/api/committee/whatif/stream?nation=${encodeURIComponent(nation)}&player_id=${encodeURIComponent(player.player_id)}`,
              { headers: { Accept: 'text/event-stream' } },
            )
            if (!res.ok) throw new Error(`whatif ${res.status}`)
            await consumeSSE(
              res,
              (ev) => dispatchEvent(ev, gen),
              () => gen !== genRef.current,
            )
            finish()
          } catch {
            // even a live session degrades gracefully to the synthesizer
            const taken = new Set(
              Object.values(stateRef.current.slots)
                .filter((s) => !s.injured)
                .map((s) => s.player.player_id),
            )
            const { events } = synthesizeWhatIf(player, slot, taken)
            playEvents(events, gen, finish)
          }
        }
        void run()
        return
      }

      const taken = new Set(
        Object.values(stateRef.current.slots)
          .filter((s) => !s.injured)
          .map((s) => s.player.player_id),
      )
      const { events } = synthesizeWhatIf(player, slot, taken)
      playEvents(events, gen, finish)
    },
    [nation, dispatchEvent, playEvents],
  )

  const applyOverride = useCallback((spot: string, player: Player, caseText: string) => {
    dispatch({ type: 'override', spot, player, caseText })
    demoBus.emit('agent:speak', { agent: 'gaffer', kind: 'pick', source: 'app' })
  }, [])
  const approveProposal = useCallback((id: string) => {
    dispatch({ type: 'approve_proposal', id })
  }, [])
  const keepProposal = useCallback((id: string, reason: string) => {
    dispatch({ type: 'keep_proposal', id, reason })
  }, [])
  const replaceProposal = useCallback((id: string, player: Player, reason: string) => {
    dispatch({ type: 'replace_proposal', id, player, reason })
    demoBus.emit('agent:speak', { agent: 'gaffer', kind: 'pick', source: 'app' })
  }, [])

  return {
    state,
    mode,
    ruleOut,
    whatifBusy,
    applyOverride,
    approveProposal,
    keepProposal,
    replaceProposal,
  }
}
