/**
 * AgentRoster — the "show, don't tell" multi-agent proof.
 *
 * A persistent glass dock fixed to the left edge of the Committee Room with
 * the five committee personas (colors from lib/agents.ts). When an agent
 * speaks (argument / dissent / pick):
 *
 *   · its avatar ring IGNITES in the persona color and scales up briefly
 *   · a speaking waveform animates beside the avatar
 *   · its message counter ticks with a pop
 *
 * Idle agents dim; hovering reveals name + role tag. Events arrive on the
 * demoBus (`agent:speak`) when the app publishes them — with a zero-integration
 * fallback: a MutationObserver watches for freshly-mounted debate cards and
 * infers the persona (data-agent attribute preferred, style heuristics
 * otherwise — see INTEGRATION.md). Once real bus events flow, the observer
 * defers to them to avoid double counting.
 *
 * SHOWTIME sync: while the autopilot runs, a subtle gold spotlight halo tracks
 * whichever persona the active narration beat is about (demo:step on the bus),
 * and the header reads LIVE COMMITTEE.
 */
import { useEffect, useRef, useState } from 'react'
import { AGENTS } from '../lib/agents'
import { demoBus } from '../lib/demoBus'
import { inferAgentFromCard } from '../demo/dom'
import { ROSTER_CSS } from '../demo/styles'
import type { AgentId } from '../types'

const ORDER: AgentId[] = ['gaffer', 'tactical', 'analyst', 'durability', 'advocate']
const SPEAK_GLOW_MS = 2400

/** which persona each narration beat is "about" — spotlight target per step id */
const STEP_SPOTLIGHT: Partial<Record<string, AgentId>> = {
  convene: 'gaffer',
  autopicks: 'analyst',
  debate: 'tactical',
  guardrail: 'advocate',
  injury: 'durability',
  replacement: 'analyst',
  judges: 'gaffer',
}

interface LiveState {
  count: number
  speaking: boolean
}

const initialLive = (): Record<AgentId, LiveState> => ({
  gaffer: { count: 0, speaking: false },
  tactical: { count: 0, speaking: false },
  analyst: { count: 0, speaking: false },
  durability: { count: 0, speaking: false },
  advocate: { count: 0, speaking: false },
})

function onCommitteeRoute(): boolean {
  return window.location.hash.replace(/^#/, '').startsWith('/committee/')
}

function Waveform({ color, active }: { color: string; active: boolean }) {
  return (
    <span
      className={[
        'd26-wave flex h-5 items-center gap-[2px] transition-opacity duration-300',
        active ? 'opacity-100' : 'opacity-0',
      ].join(' ')}
      aria-hidden
    >
      {[10, 16, 12, 18].map((h, i) => (
        <span
          key={i}
          style={{
            height: `${h}px`,
            background: color,
            animationPlayState: active ? 'running' : 'paused',
          }}
        />
      ))}
    </span>
  )
}

export default function AgentRoster() {
  const [live, setLive] = useState<Record<AgentId, LiveState>>(initialLive)
  const [visible, setVisible] = useState<boolean>(onCommitteeRoute)
  const [demoOn, setDemoOn] = useState(false)
  const [spotlight, setSpotlight] = useState<AgentId | null>(null)
  const timersRef = useRef<Partial<Record<AgentId, number>>>({})
  const busSeenRef = useRef(false)

  // SHOWTIME sync — spotlight follows the active narration beat
  useEffect(() => {
    const offStart = demoBus.on('demo:start', () => {
      setDemoOn(true)
      setSpotlight(null)
    })
    const offStop = demoBus.on('demo:stop', () => {
      setDemoOn(false)
      setSpotlight(null)
    })
    const offStep = demoBus.on('demo:step', ({ id }) => {
      setSpotlight(STEP_SPOTLIGHT[id] ?? null)
    })
    return () => {
      offStart()
      offStop()
      offStep()
    }
  }, [])

  // route awareness — the dock only makes sense inside the Committee Room
  useEffect(() => {
    const onHash = () => {
      setVisible(onCommitteeRoute())
      if (!onCommitteeRoute()) setLive(initialLive()) // fresh session, fresh counters
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    const speak = (agent: AgentId) => {
      setLive((prev) => ({
        ...prev,
        [agent]: { count: prev[agent].count + 1, speaking: true },
      }))
      const timers = timersRef.current
      if (timers[agent]) window.clearTimeout(timers[agent])
      timers[agent] = window.setTimeout(() => {
        setLive((prev) => ({ ...prev, [agent]: { ...prev[agent], speaking: false } }))
      }, SPEAK_GLOW_MS)
    }

    // primary source: the demoBus (published by the app if wired — optional)
    const offBus = demoBus.on('agent:speak', ({ agent, source }) => {
      if (source === 'app') busSeenRef.current = true
      speak(agent)
    })

    // fallback source: watch the debate feed for freshly-mounted cards
    const seenCards = new WeakSet<Element>()
    const observer = new MutationObserver((mutations) => {
      if (busSeenRef.current) return // real events flow — don't double count
      for (const mutation of mutations) {
        for (const node of Array.from(mutation.addedNodes)) {
          if (!(node instanceof HTMLElement)) continue
          const cards: HTMLElement[] =
            node.tagName === 'ARTICLE'
              ? [node]
              : Array.from(node.querySelectorAll<HTMLElement>('article'))
          for (const card of cards) {
            if (seenCards.has(card)) continue
            seenCards.add(card)
            const hit = inferAgentFromCard(card)
            if (hit) speak(hit.agent)
          }
        }
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })

    const timers = timersRef.current
    return () => {
      offBus()
      observer.disconnect()
      for (const id of Object.values(timers)) {
        if (id) window.clearTimeout(id)
      }
    }
  }, [])

  if (!visible) return null

  const anySpeaking = ORDER.some((id) => live[id].speaking)

  return (
    <aside
      className="no-print fixed left-2 top-1/2 z-[34] hidden -translate-y-1/2 lg:block"
      aria-label="Committee agents on air"
    >
      <style>{ROSTER_CSS}</style>
      <div className="flex flex-col items-center gap-1 rounded-xl border border-pitch-700/80 bg-pitch-950/70 px-1.5 py-2.5 shadow-card backdrop-blur-md">
        <div className="mb-1 flex flex-col items-center gap-1">
          <span
            className={[
              'h-1.5 w-1.5 rounded-full transition-colors duration-300',
              anySpeaking
                ? 'bg-hot anim-pulse-dot'
                : demoOn
                  ? 'bg-gold anim-pulse-dot'
                  : 'bg-pitch-500',
            ].join(' ')}
            aria-hidden
          />
          <span
            className={[
              'text-center font-mono text-[7px] uppercase leading-[1.5] tracking-[0.22em] transition-colors duration-300',
              demoOn ? 'text-gold' : 'text-ink-muted',
            ].join(' ')}
          >
            live
            <br />
            committee
          </span>
        </div>

        {ORDER.map((id) => {
          const meta = AGENTS[id]
          const { count, speaking } = live[id]
          const spotlit = demoOn && spotlight === id
          // while a spotlight is live, the rest of the bench recedes a touch
          const dimmed =
            !speaking && !spotlit && (demoOn && spotlight !== null ? true : count === 0)
          return (
            <div key={id} className="group relative flex items-center gap-1 py-1">
              <span
                className={[
                  'relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-heading text-[11px] font-bold transition-all duration-300',
                  speaking ? 'd26-ignite' : '',
                  spotlit && !speaking ? 'd26-spotlight' : '',
                  dimmed
                    ? 'opacity-40 saturate-50'
                    : speaking || spotlit
                      ? 'opacity-100'
                      : 'opacity-75',
                ].join(' ')}
                style={{
                  color: meta.color,
                  border: `2px solid ${meta.color}`,
                  background: `${meta.color}14`,
                  boxShadow: speaking
                    ? `0 0 0 3px ${meta.color}33, 0 0 20px ${meta.color}aa, inset 0 0 10px ${meta.color}33`
                    : `0 0 8px ${meta.color}22`,
                }}
              >
                {meta.initials}
                {count > 0 && (
                  <span
                    key={count} // remount per tick → badge-pop replays
                    className="anim-badge-pop absolute -right-1.5 -top-1 rounded-full border border-pitch-700 bg-pitch-950 px-1 font-mono text-[8px] leading-3 text-ink"
                  >
                    {count}
                  </span>
                )}
              </span>

              <Waveform color={meta.color} active={speaking} />

              {/* hover: name + role tag */}
              <div className="pointer-events-none absolute left-full top-1/2 z-10 ml-2 -translate-y-1/2 whitespace-nowrap rounded border border-pitch-700 bg-pitch-950/95 px-2.5 py-1.5 opacity-0 shadow-card backdrop-blur transition-opacity duration-150 group-hover:opacity-100">
                <div
                  className="font-heading text-[10px] font-bold uppercase tracking-widest"
                  style={{ color: meta.color }}
                >
                  {meta.name}
                </div>
                <div className="kicker text-[8px] text-ink-muted">
                  {meta.role} · {count} message{count === 1 ? '' : 's'}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </aside>
  )
}
