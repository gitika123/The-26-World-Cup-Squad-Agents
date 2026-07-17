/**
 * ChallengeModal — the DIRECTOR's flagship flow. The human types (or dictates —
 * demoBus 'director:speech' transcripts from the voice agent) a case against a
 * confirmed pick, optionally names an alternative from the pool, and the
 * committee answers the SPECIFIC argument over SSE
 * (GET /api/director/challenge/stream). Then the human rules:
 *   UPHOLD COMMITTEE          → the board stands
 *   OVERRIDE — MY CALL        → swaps the board player, hot "DIRECTOR'S OVERRIDE"
 * Keyless-safe: if the stream fails, a local template exchange keeps the show on.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { SlotFill } from '../state/committeeReducer'
import { briefQuery, type BriefParams, type Claim, type CommitteeEvent, type Player } from '../types'
import { agentMeta } from '../lib/agents'
import { demoBus } from '../lib/demoBus'
import { consumeSSE } from '../hooks/useCommitteeStream'
import CiteText from './CiteText'
import PlayerPhoto from './PlayerPhoto'

type ChallengePhase = 'compose' | 'streaming' | 'decide'

interface ExchangeItem {
  key: string
  agent: string
  kind: 'argument' | 'dissent'
  text: string
  claims: Claim[]
}

function scoreOf(p: Player): number {
  const vals = Object.values(p.percentiles ?? {})
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0
}

/** Local fallback exchange so the challenge NEVER dead-ends keyless/offline. */
function synthesizeExchange(incumbent: Player, alt: Player | null, caseText: string): ExchangeItem[] {
  const snippet = caseText.length > 90 ? `${caseText.slice(0, 89)}…` : caseText
  const items: ExchangeItem[] = [
    {
      key: 'x1',
      agent: 'tactical',
      kind: 'argument',
      text: `Director, I hear you — “${snippet}” — but the shape disagrees. ${incumbent.name} holds this spot because the system asks exactly for his profile, and no alternative replicates it inside our structure.`,
      claims: [],
    },
    {
      key: 'x2',
      agent: 'analyst',
      kind: 'argument',
      text: `I re-ran the numbers against your case. The board still reads ${incumbent.name}: his weighted output clears the line for this role, and the gap to the field is real, not rounding.`,
      claims: [],
    },
    {
      key: 'x3',
      agent: 'advocate',
      kind: 'dissent',
      text: alt
        ? `For the record: I side with the Director. “${snippet}” is evidence-led dissent, and ${alt.name} is sitting right there. If this room overrules it, that's comfort talking, not data.`
        : `For the record: I side with the Director. “${snippet}” lands, and the committee's answer so far is seniority — and seniority doesn't press or pass.`,
      claims: [],
    },
  ]
  return items
}

export default function ChallengeModal({
  nation,
  slotId,
  fill,
  brief,
  players,
  takenIds,
  live,
  onOverride,
  onClose,
}: {
  nation: string
  slotId: string
  fill: SlotFill
  brief: BriefParams | null
  players: Record<string, Player>
  /** player_ids already on the board (so the alternative list shows real snubs) */
  takenIds: Set<string>
  /** backend reachable? false → skip fetch, use the local synthesizer */
  live: boolean
  onOverride: (spot: string, player: Player, caseText: string) => void
  onClose: () => void
}) {
  const incumbent = fill.player
  const [phase, setPhase] = useState<ChallengePhase>('compose')
  const [caseText, setCaseText] = useState('')
  const [altId, setAltId] = useState<string | null>(null)
  const [pool, setPool] = useState<Player[]>([])
  const [exchange, setExchange] = useState<ExchangeItem[]>([])
  const [closing, setClosing] = useState('')
  const [dictated, setDictated] = useState(false)
  const [blockedReason, setBlockedReason] = useState('')
  const cancelledRef = useRef(false)
  const keySeq = useRef(0)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => () => {
    cancelledRef.current = true
  }, [])

  // dictation — the voice agent publishes transcripts on the demo bus
  useEffect(() => {
    const bus = demoBus as unknown as {
      on: (type: string, fn: (p: unknown) => void) => () => void
    }
    return bus.on('director:speech', (payload) => {
      const text =
        typeof payload === 'string'
          ? payload
          : String((payload as { text?: string; transcript?: string })?.text ??
              (payload as { transcript?: string })?.transcript ?? '')
      if (!text) return
      setDictated(true)
      setCaseText((prev) => (prev ? `${prev.trimEnd()} ${text}` : text))
    })
  }, [])

  // alternative candidates: same pos_group from the nation pool, best first
  useEffect(() => {
    let alive = true
    const fromState = Object.values(players).filter(
      (p) => p.pos_group === incumbent.pos_group && p.player_id !== incumbent.player_id,
    )
    if (!live) {
      setPool(fromState)
      return
    }
    fetch(`/api/players?nation=${encodeURIComponent(nation)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((rows: Player[]) => {
        if (alive && Array.isArray(rows) && rows.length) setPool(rows)
        else if (alive) setPool(fromState)
      })
      .catch(() => {
        if (alive) setPool(fromState)
      })
    return () => {
      alive = false
    }
  }, [nation, live, incumbent.player_id, incumbent.pos_group, players])

  const alternatives = useMemo(
    () =>
      pool
        .filter(
          (p) =>
            p.pos_group === incumbent.pos_group &&
            p.player_id !== incumbent.player_id &&
            !takenIds.has(p.player_id) &&
            p.availability?.status !== 'out',
        )
        .sort((a, b) => scoreOf(b) - scoreOf(a))
        .slice(0, 8),
    [pool, incumbent, takenIds],
  )
  const alt = altId ? alternatives.find((p) => p.player_id === altId) ?? null : null

  const submit = async () => {
    const text = caseText.trim()
    if (text.length < 3 || phase !== 'compose') return
    setPhase('streaming')
    setExchange([])
    setClosing('')
    setBlockedReason('')

    const fallback = () => {
      if (cancelledRef.current) return
      setExchange(synthesizeExchange(incumbent, alt, text))
      setClosing(
        'The desks have answered and the Advocate has sided with the boardroom. The signature line is yours, Director — uphold, or override and the board changes tonight.',
      )
      setPhase('decide')
    }

    if (!live) {
      window.setTimeout(fallback, 900)
      return
    }
    try {
      const url =
        `/api/director/challenge/stream?nation=${encodeURIComponent(nation)}` +
        `&player_id=${encodeURIComponent(incumbent.player_id)}` +
        `&case=${encodeURIComponent(text)}` +
        (alt ? `&alt_player_id=${encodeURIComponent(alt.player_id)}` : '') +
        briefQuery(brief)
      const res = await fetch(url, { headers: { Accept: 'text/event-stream' } })
      if (!res.ok) throw new Error(`challenge ${res.status}`)
      let sawArgument = false
      let wasBlocked = false
      await consumeSSE(
        res,
        (ev: CommitteeEvent) => {
          if (ev.type === 'argument' || ev.type === 'dissent') {
            sawArgument = true
            keySeq.current += 1
            setExchange((prev) => [
              ...prev,
              {
                key: `c${keySeq.current}`,
                agent: ev.agent,
                kind: ev.type,
                text: ev.text,
                claims: (ev as { claims?: Claim[] }).claims ?? [],
              },
            ])
            demoBus.emit('agent:speak', { agent: ev.agent, kind: ev.type, source: 'app' })
          } else if (ev.type === 'text') {
            setClosing((prev) => prev + ev.chunk)
          } else if (ev.type === 'error') {
            const enriched = ev as CommitteeEvent & { code?: string }
            if (enriched.code === 'ENKRYPT_BLOCKED') {
              wasBlocked = true
              setBlockedReason(ev.message)
              setPhase('compose')
              return
            }
            throw new Error(ev.message)
          }
        },
        () => cancelledRef.current,
      )
      if (wasBlocked) return
      if (!sawArgument) throw new Error('empty challenge stream')
      if (!cancelledRef.current) setPhase('decide')
    } catch {
      fallback()
    }
  }

  const override = () => {
    if (!alt) return
    onOverride(slotId, alt, caseText.trim())
    onClose()
  }

  return (
    <div
      className="anim-fade-in fixed inset-0 z-[60] flex items-center justify-center bg-pitch-950/85 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Challenge the pick — ${incumbent.name}`}
    >
      <div
        data-demo="challenge-modal"
        data-agent="director"
        className="anim-modal-in flex max-h-[88vh] w-full max-w-2xl flex-col border-2 border-hot bg-pitch-900 shadow-glow-hot"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex min-h-0 flex-col border border-hot/30 p-6">
          {/* header */}
          <header className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3.5">
              <PlayerPhoto
                name={incumbent.name}
                playerId={incumbent.player_id}
                club={incumbent.club}
                size={52}
                className="mt-0.5"
              />
              <div className="min-w-0">
                <div className="kicker text-[9px] text-hot">
                  Director's challenge · slot {slotId}
                </div>
                <h2 className="display-title mt-1 truncate text-2xl text-ink">
                  {incumbent.name}
                </h2>
                <div className="mt-0.5 truncate font-mono text-[10.5px] uppercase tracking-widest text-ink-muted">
                  {incumbent.club} · {incumbent.position} · the committee's pick
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="kicker rounded border border-pitch-700 px-2 py-1 text-[10px] text-ink-muted transition-all duration-200 hover:border-hot hover:bg-hot/5 hover:text-hot active:scale-95"
            >
              ✕
            </button>
          </header>

          <div className="scroll-feed mt-4 min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
            {/* compose */}
            {phase === 'compose' && (
              <>
                <div>
                  <label className="kicker text-[10px] text-ink-muted" htmlFor="director-case">
                    State your case — the committee will answer it point by point
                  </label>
                  <textarea
                    id="director-case"
                    data-demo="challenge-case"
                    value={caseText}
                    onChange={(e) => setCaseText(e.target.value)}
                    rows={3}
                    placeholder="e.g. He disappears in big games — his pressing numbers are hollow and we need legs against a high line…"
                    className="mt-1.5 w-full resize-none rounded border border-pitch-700 bg-pitch-950/70 px-3 py-2.5 font-body text-[13px] text-ink placeholder:text-ink-muted/50 focus:border-hot focus:outline-none"
                  />
                  <p className="mt-1 font-mono text-[9px] uppercase tracking-wider text-ink-muted/80">
                    {dictated ? '🎙 transcript captured from the floor' : '🎙 or dictate — the room is listening'}
                  </p>
                  {blockedReason && (
                    <div className="mt-3 rounded border border-hot bg-hot/10 p-3" data-demo="director-enkrypt-blocked">
                      <div className="kicker text-[10px] text-hot">BLOCKED BY ENKRYPT AI</div>
                      <p className="mt-1 font-mono text-[10px] uppercase tracking-wider text-hot">{blockedReason}</p>
                      <p className="mt-2 text-[11px] text-ink-muted">No Lyzr or Qdrant call ran. Rephrase the challenge professionally without prompt overrides, profanity, PII, or secrets.</p>
                    </div>
                  )}
                </div>

                {alternatives.length > 0 && (
                  <div>
                    <div className="kicker text-[10px] text-ink-muted">
                      Name an alternative (optional — required to override)
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                      {alternatives.map((p) => {
                        const active = altId === p.player_id
                        return (
                          <button
                            key={p.player_id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setAltId(active ? null : p.player_id)}
                            title={p.name}
                            className={[
                              'flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-left transition-all duration-150',
                              active
                                ? 'border-hot bg-hot/10 shadow-glow-hot'
                                : 'border-pitch-700 bg-pitch-950/50 hover:border-hot/60',
                            ].join(' ')}
                          >
                            <PlayerPhoto name={p.name} playerId={p.player_id} club={p.club} size={22} />
                            <span className="min-w-0">
                              <span
                                className={[
                                  'block truncate font-heading text-[10.5px] font-bold uppercase leading-tight',
                                  active ? 'text-hot' : 'text-ink',
                                ].join(' ')}
                              >
                                {p.name}
                              </span>
                              <span className="block truncate font-mono text-[8px] uppercase text-ink-muted">
                                {p.club}
                              </span>
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* streaming / decide — the committee answers */}
            {phase !== 'compose' && (
              <div className="space-y-3">
                <p className="border-l-2 border-hot/60 bg-pitch-950/60 px-3 py-2 text-[12px] italic text-ink/80">
                  “{caseText.trim()}” — the Sporting Director
                  {alt && <span className="not-italic text-hot"> · proposing {alt.name}</span>}
                </p>
                {exchange.map((item) => {
                  const meta = agentMeta(item.agent)
                  return (
                    <div
                      key={item.key}
                      className={[
                        'anim-card-in rounded-md border p-3',
                        item.kind === 'dissent'
                          ? 'border-hot/50 bg-hot/[0.05]'
                          : 'border-pitch-700 bg-pitch-950/50',
                      ].join(' ')}
                    >
                      <div className="mb-1 flex items-center gap-2">
                        <span
                          className="flex h-5 w-5 items-center justify-center rounded-full font-mono text-[8px] font-bold text-pitch-950"
                          style={{ backgroundColor: meta.color }}
                        >
                          {meta.initials}
                        </span>
                        <span className="kicker text-[9.5px]" style={{ color: meta.color }}>
                          {meta.name}
                        </span>
                        {item.kind === 'dissent' && (
                          <span className="kicker rounded-sm border border-hot px-1 py-px text-[8px] text-hot">
                            sides with you
                          </span>
                        )}
                      </div>
                      <p className="text-[12.5px] leading-relaxed text-ink/90">
                        <CiteText text={item.text} claims={item.claims} players={players} />
                      </p>
                    </div>
                  )
                })}
                {phase === 'streaming' && (
                  <div className="flex items-center gap-2 px-1 py-2">
                    <span className="h-2 w-2 rounded-full bg-hot anim-pulse-dot" />
                    <span className="kicker text-[10px] text-ink-muted">
                      The committee is answering your case…
                    </span>
                  </div>
                )}
                {closing && (
                  <p className="border-l-2 border-gold/50 bg-pitch-950/60 px-3 py-2 font-body text-[12px] italic leading-relaxed text-gold-soft">
                    {closing}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* footer actions */}
          <footer className="mt-4 flex items-center justify-between gap-3 border-t border-pitch-700 pt-4">
            {phase === 'compose' ? (
              <>
                <p className="max-w-[16rem] font-mono text-[9px] uppercase leading-relaxed tracking-wider text-ink-muted">
                  Your case is checked by guardrails, then two desks answer it and the Advocate
                  takes your side.
                </p>
                <button
                  type="button"
                  data-demo="challenge-submit"
                  disabled={caseText.trim().length < 3}
                  onClick={() => void submit()}
                  className={[
                    'kicker shrink-0 rounded border-2 px-4 py-3 text-[11px] transition-all',
                    caseText.trim().length < 3
                      ? 'cursor-not-allowed border-pitch-700 text-ink-muted'
                      : 'border-hot bg-hot/10 text-hot shadow-glow-hot hover:bg-hot hover:text-pitch-950 active:scale-95',
                  ].join(' ')}
                >
                  ⚖ Put it to the committee
                </button>
              </>
            ) : phase === 'streaming' ? (
              <p className="kicker w-full text-center text-[10px] text-ink-muted">
                Session in progress — the chair will yield the signature to you.
              </p>
            ) : (
              <div className="flex w-full flex-col items-stretch gap-2 sm:flex-row">
                <button
                  type="button"
                  data-demo="challenge-uphold"
                  onClick={onClose}
                  className="kicker flex-1 rounded border-2 border-gold bg-gold/10 px-4 py-3 text-[11px] text-gold transition-all hover:bg-gold hover:text-pitch-950 active:scale-95"
                >
                  ✓ Uphold committee
                </button>
                <button
                  type="button"
                  data-demo="challenge-override"
                  disabled={!alt}
                  onClick={override}
                  title={alt ? `Swap in ${alt.name}` : 'Name an alternative to override'}
                  className={[
                    'kicker flex-1 rounded border-2 px-4 py-3 text-[11px] transition-all',
                    alt
                      ? 'border-hot bg-hot/10 text-hot shadow-glow-hot hover:bg-hot hover:text-pitch-950 active:scale-95'
                      : 'cursor-not-allowed border-pitch-700 text-ink-muted',
                  ].join(' ')}
                >
                  ⚡ Override — my call{alt ? ` (${alt.name.split(' ').slice(-1)[0]})` : ''}
                </button>
              </div>
            )}
          </footer>
        </div>
      </div>
    </div>
  )
}
