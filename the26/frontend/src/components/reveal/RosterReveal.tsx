/**
 * RosterReveal — the broadcast squad announcement. Mounted by VerdictSheet
 * when the final `done` event lands: an in-flow takeover that announces the
 * 26 position group by position group (GK → DEF → MID → FWD), each card
 * flipping in staggered. Debated picks land with a gold flash + "COMMITTEE
 * PICK" tag; director overrides with a hot-orange "DIRECTOR'S CALL" tag.
 * "SKIP ▸" is always visible; the announcement auto-plays once per session
 * and can be replayed with "▶ REPLAY ANNOUNCEMENT".
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SQUAD_SHAPE, slotIds, type SlotFill } from '../../state/committeeReducer'
import Flag from '../Flag'
import PlayerPhoto from '../PlayerPhoto'
import './reveal.css'

const GROUP_TITLE: Record<string, string> = {
  GK: 'Goalkeepers',
  DEF: 'Defenders',
  MID: 'Midfielders',
  FWD: 'Forwards',
}

interface Entry {
  slotId: string
  group: string
  fill: SlotFill
  /** first card of its position group — gets the group heading + a beat */
  groupStart: boolean
}

function buildEntries(slots: Record<string, SlotFill>): Entry[] {
  const out: Entry[] = []
  for (const { group, count } of SQUAD_SHAPE) {
    let first = true
    for (const id of slotIds(group, count)) {
      const fill = slots[id]
      if (!fill || fill.injured) continue
      out.push({ slotId: id, group, fill, groupStart: first })
      first = false
    }
  }
  return out
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

function sessionKey(nationName: string): string {
  return `the26:reveal-played:${nationName}`
}

export default function RosterReveal({
  slots,
  nationName,
  opponent,
  overridePlayerIds,
  onPlayingChange,
}: {
  slots: Record<string, SlotFill>
  nationName: string
  /** e.g. "Brazil" — renders the "vs BRAZIL · ROAD TO 2026" strap */
  opponent: string | null
  /** player_ids installed by director overrides → "DIRECTOR'S CALL" tag */
  overridePlayerIds: Set<string>
  /** parent hides the rest of the verdict sheet while the takeover plays */
  onPlayingChange: (playing: boolean) => void
}) {
  const entries = useMemo(() => buildEntries(slots), [slots])
  const alreadyPlayed = useMemo(() => {
    try {
      return sessionStorage.getItem(sessionKey(nationName)) === '1'
    } catch {
      return false
    }
  }, [nationName])

  const [playing, setPlaying] = useState(!alreadyPlayed)
  const [revealed, setRevealed] = useState(0)
  const timerRef = useRef<number | null>(null)

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  const finish = useCallback(() => {
    clearTimer()
    try {
      sessionStorage.setItem(sessionKey(nationName), '1')
    } catch {
      /* private mode — replay guard just won't persist */
    }
    setPlaying(false)
  }, [nationName])

  // announcement pacing — masthead beat, then card-by-card with a breath
  // between position groups; reduced motion collapses to a single fade
  useEffect(() => {
    if (!playing) return
    onPlayingChange(true)
    if (prefersReducedMotion()) {
      setRevealed(entries.length)
      timerRef.current = window.setTimeout(finish, 1200)
      return clearTimer
    }
    setRevealed(0)
    const step = (i: number) => {
      if (i > entries.length) return
      if (i === entries.length) {
        // hold on the completed 26, then hand back to the verdict sheet
        timerRef.current = window.setTimeout(finish, 2000)
        return
      }
      const delay = i === 0 ? 1500 : entries[i].groupStart ? 950 : 330
      timerRef.current = window.setTimeout(() => {
        setRevealed(i + 1)
        step(i + 1)
      }, delay)
    }
    step(0)
    return clearTimer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, entries.length])

  useEffect(() => {
    if (!playing) onPlayingChange(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing])

  // ---- finished / already played → offer replay --------------------------------
  if (!playing) {
    return (
      <div className="no-print mt-3 flex justify-center">
        <button
          type="button"
          onClick={() => setPlaying(true)}
          className="kicker rounded border border-gold/50 px-3 py-1.5 text-[10px] text-gold/90 transition-all duration-200 hover:bg-gold hover:text-pitch-950 active:scale-[0.97]"
        >
          ▶ Replay announcement
        </button>
      </div>
    )
  }

  // ---- the takeover --------------------------------------------------------------
  const visible = entries.slice(0, revealed)
  return (
    <div className="no-print relative min-h-[440px] overflow-hidden py-6">
      <span className="reveal-sheen" aria-hidden />

      {/* SKIP — always visible */}
      <button
        type="button"
        onClick={finish}
        className="kicker absolute right-1 top-1 z-10 rounded border border-pitch-500/70 bg-pitch-950/70 px-2.5 py-1 text-[10px] text-ink-muted transition-all duration-200 hover:border-gold hover:text-gold active:scale-[0.97]"
      >
        Skip ▸
      </button>

      {/* masthead */}
      <header className="text-center">
        <div className="reveal-sub kicker text-[9px] text-gold/80">
          Official squad announcement
        </div>
        <div className="reveal-masthead mt-3 flex items-center justify-center gap-3">
          <Flag nation={nationName} size={40} rounded shadow />
          <h2 className="display-title gold-foil text-3xl leading-none md:text-5xl">
            The 26 — {nationName}
          </h2>
        </div>
        <div className="reveal-sub mt-2 font-heading text-[11px] font-bold uppercase tracking-broad text-ink-muted">
          {opponent ? (
            <span className="inline-flex items-center gap-1.5">
              vs <Flag nation={opponent} size={16} rounded /> {opponent} · Road to 2026
            </span>
          ) : (
            <span>Road to 2026</span>
          )}
        </div>
        <div className="gold-rule reveal-sub mt-4" />
      </header>

      {/* group-by-group announcement */}
      <div className="mx-auto mt-5 max-w-3xl space-y-4 px-1">
        {SQUAD_SHAPE.map(({ group }) => {
          const groupVisible = visible.filter((e) => e.group === group)
          if (groupVisible.length === 0) return null
          return (
            <section key={group}>
              <div className="reveal-group-label mb-2 flex items-center gap-2">
                <span className="kicker text-[10px] text-gold">{GROUP_TITLE[group]}</span>
                <span className="h-px flex-1 bg-gold/25" />
                <span className="font-mono text-[9px] text-ink-muted">{groupVisible.length}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {groupVisible.map((e) => {
                  const p = e.fill.player
                  const isOverride = overridePlayerIds.has(p.player_id)
                  const debated = !e.fill.auto && !isOverride
                  return (
                    <div
                      key={e.slotId}
                      className={[
                        'reveal-card relative flex items-center gap-2 rounded-md border p-2',
                        isOverride
                          ? 'reveal-flash-hot border-hot/60 bg-gradient-to-br from-hot/[0.10] to-pitch-900'
                          : debated
                            ? 'reveal-flash-gold border-gold/60 bg-gradient-to-br from-gold/[0.10] to-pitch-900'
                            : 'border-pitch-700 bg-pitch-900',
                      ].join(' ')}
                    >
                      <PlayerPhoto
                        name={p.name}
                        playerId={p.player_id}
                        club={p.club}
                        size={40}
                        goldRing={debated || isOverride}
                      />
                      <div className="min-w-0 flex-1 leading-tight">
                        <div className="truncate font-heading text-[12px] font-bold uppercase tracking-wide text-ink" title={p.name}>
                          {p.name}
                        </div>
                        <div className="truncate font-mono text-[8.5px] uppercase tracking-wider text-ink-muted">
                          {p.club} · {p.age}
                        </div>
                      </div>
                      {isOverride && (
                        <span className="anim-badge-pop kicker absolute -right-px -top-px rounded-bl-md bg-hot px-1.5 py-0.5 text-[7.5px] text-pitch-950">
                          Director's call
                        </span>
                      )}
                      {debated && (
                        <span className="anim-badge-pop kicker absolute -right-px -top-px rounded-bl-md bg-gold px-1.5 py-0.5 text-[7.5px] text-pitch-950">
                          Committee pick
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>

      {/* running count */}
      <div className="mt-5 text-center font-mono text-[11px] tracking-widest text-gold/80">
        {Math.min(revealed, entries.length)} / {entries.length} announced
      </div>
    </div>
  )
}
