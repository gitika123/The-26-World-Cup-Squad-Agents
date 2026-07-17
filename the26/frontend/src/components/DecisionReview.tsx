import { useEffect, useMemo, useRef, useState } from 'react'
import { consumeSSE } from '../hooks/useCommitteeStream'
import { agentMeta } from '../lib/agents'
import type { FeedItem, PickProposal } from '../state/committeeReducer'
import { briefQuery, type BriefParams, type Claim, type CommitteeEvent, type Player } from '../types'
import CiteText from './CiteText'
import PlayerPhoto from './PlayerPhoto'

type ReviewPhase = 'review' | 'reject' | 'streaming' | 'decide'

interface ExchangeItem {
  key: string
  agent: string
  kind: 'argument' | 'dissent'
  text: string
  claims: Claim[]
}

function scoreOf(player: Player): number {
  const values = Object.values(player.percentiles ?? {})
  return values.length ? values.reduce((total, value) => total + value, 0) / values.length : 0
}

function fallbackExchange(player: Player, alternative: Player | null, reason: string): ExchangeItem[] {
  const excerpt = reason.length > 100 ? `${reason.slice(0, 99)}…` : reason
  return [
    {
      key: 'fallback-tactical',
      agent: 'tactical',
      kind: 'argument',
      text: `Director, we tested “${excerpt}” against the role. ${player.name} remains the cleaner tactical fit for this spot, so the original proposal still has the room's support.`,
      claims: [],
    },
    {
      key: 'fallback-analyst',
      agent: 'analyst',
      kind: 'argument',
      text: `The verified row still supports ${player.name}. Your objection is now in the minutes, but the data desk does not recommend changing the name without a deliberate final ruling.`,
      claims: [],
    },
    {
      key: 'fallback-advocate',
      agent: 'advocate',
      kind: 'dissent',
      text: alternative
        ? `I side with the Director. ${alternative.name} is a credible replacement and the committee should put that choice on the signature line.`
        : `I side with the Director. The objection is specific and the original pick should not become final by inertia.`,
      claims: [],
    },
  ]
}

export default function DecisionReview({
  nation,
  proposal,
  player,
  brief,
  players,
  feed,
  takenIds,
  live,
  onApprove,
  onKeep,
  onReplace,
}: {
  nation: string
  proposal: PickProposal
  player: Player
  brief: BriefParams | null
  players: Record<string, Player>
  feed: FeedItem[]
  takenIds: Set<string>
  live: boolean
  onApprove: (id: string) => void
  onKeep: (id: string, reason: string) => void
  onReplace: (id: string, player: Player, reason: string) => void
}) {
  const [phase, setPhase] = useState<ReviewPhase>('review')
  const [reason, setReason] = useState('')
  const [altId, setAltId] = useState('')
  const [pool, setPool] = useState<Player[]>([])
  const [exchange, setExchange] = useState<ExchangeItem[]>([])
  const [sealed, setSealed] = useState(false)
  const cancelledRef = useRef(false)
  const keyRef = useRef(0)

  useEffect(() => {
    setPhase('review')
    setReason('')
    setAltId('')
    setExchange([])
    setSealed(false)
  }, [proposal.id])

  useEffect(() => {
    cancelledRef.current = false
    return () => {
      cancelledRef.current = true
    }
  }, [proposal.id])

  useEffect(() => {
    let active = true
    const local = Object.values(players)
    if (!live) {
      setPool(local)
      return
    }
    fetch(`/api/players?nation=${encodeURIComponent(nation)}`)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((rows: Player[]) => {
        if (active) setPool(Array.isArray(rows) && rows.length ? rows : local)
      })
      .catch(() => {
        if (active) setPool(local)
      })
    return () => {
      active = false
    }
  }, [live, nation, players, proposal.id])

  const alternatives = useMemo(
    () =>
      pool
        .filter(
          (candidate) =>
            candidate.pos_group === player.pos_group &&
            candidate.player_id !== player.player_id &&
            !takenIds.has(candidate.player_id) &&
            candidate.availability?.status !== 'out',
        )
        .sort((a, b) => scoreOf(b) - scoreOf(a))
        .slice(0, 8),
    [player, pool, takenIds],
  )
  const alternative = alternatives.find((candidate) => candidate.player_id === altId) ?? null
  const argumentsForPick = feed.filter(
    (item) =>
      item.kind === 'argument' &&
      item.ev.spot === proposal.spot &&
      item.ev.player_id === proposal.playerId,
  )
  const dissent = [...feed]
    .reverse()
    .find((item) => item.kind === 'dissent' && item.ev.spot === proposal.spot)
  const verifiedClaims = argumentsForPick.flatMap((item) =>
    item.kind === 'argument' ? item.ev.claims.filter((claim) => claim.verified) : [],
  )

  const approve = () => {
    if (sealed) return
    setSealed(true)
    window.setTimeout(() => onApprove(proposal.id), 450)
  }

  const submitRejection = async () => {
    const text = reason.trim()
    if (text.length < 3 || phase !== 'reject') return
    setPhase('streaming')
    setExchange([])
    const fallback = () => {
      if (cancelledRef.current) return
      setExchange(fallbackExchange(player, alternative, text))
      setPhase('decide')
    }
    if (!live) {
      window.setTimeout(fallback, 700)
      return
    }
    try {
      const url =
        `/api/director/challenge/stream?nation=${encodeURIComponent(nation)}` +
        `&player_id=${encodeURIComponent(player.player_id)}` +
        `&case=${encodeURIComponent(text)}` +
        (alternative ? `&alt_player_id=${encodeURIComponent(alternative.player_id)}` : '') +
        briefQuery(brief)
      const response = await fetch(url, { headers: { Accept: 'text/event-stream' } })
      if (!response.ok) throw new Error(`challenge ${response.status}`)
      let count = 0
      await consumeSSE(
        response,
        (event: CommitteeEvent) => {
          if (event.type !== 'argument' && event.type !== 'dissent') return
          count += 1
          keyRef.current += 1
          setExchange((current) => [
            ...current,
            {
              key: `decision-${keyRef.current}`,
              agent: event.agent,
              kind: event.type,
              text: event.text,
              claims: event.claims ?? [],
            },
          ])
        },
        () => cancelledRef.current,
      )
      if (count < 3) throw new Error('incomplete challenge exchange')
      if (!cancelledRef.current) setPhase('decide')
    } catch {
      fallback()
    }
  }

  return (
    <section
      data-demo="decision-review"
      data-agent="director"
      className="anim-card-in flex min-h-full flex-col overflow-hidden border-2 border-gold bg-pitch-900 shadow-glow-gold"
    >
      <header className="border-b border-gold/30 bg-gradient-to-r from-gold/[0.14] to-transparent px-5 py-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="kicker text-[9px] text-gold">Director approval queue · {proposal.spot}</div>
            <h2 className="display-title mt-1 text-xl text-ink">Committee proposes. The director decides.</h2>
          </div>
          <span className="kicker rounded border border-gold/60 bg-gold/10 px-2 py-1 text-[9px] text-gold">
            Awaiting director
          </span>
        </div>
      </header>

      <div className="scroll-feed flex-1 space-y-4 overflow-y-auto p-5">
        <div className="flex items-start gap-4">
          <PlayerPhoto name={player.name} playerId={player.player_id} club={player.club} size={68} goldRing />
          <div className="min-w-0">
            <h3 className="display-title truncate text-3xl text-ink">{player.name}</h3>
            <p className="font-mono text-[10px] uppercase tracking-widest text-ink-muted">
              {player.club} · {player.position} · age {player.age}
            </p>
            <p className="mt-2 text-[13px] leading-relaxed text-ink/90">{proposal.rationale}</p>
          </div>
        </div>

        {dissent?.kind === 'dissent' && (
          <div className="rounded-md border border-hot/40 bg-hot/[0.06] p-3">
            <div className="kicker mb-1 text-[9px] text-hot">Dissent entered into the minutes</div>
            <p className="text-[12px] italic leading-relaxed text-ink/80">
              “<CiteText
                text={dissent.ev.text}
                claims={(dissent.ev as { claims?: Claim[] }).claims ?? []}
                players={players}
              />”
            </p>
          </div>
        )}

        {verifiedClaims.length > 0 && (
          <div className="rounded-md border border-gold/30 bg-pitch-950/60 p-3">
            <div className="kicker mb-1.5 text-[9px] text-gold">Verified committee claims · {verifiedClaims.length}</div>
            <p className="text-[12px] leading-relaxed text-ink/85">
              <CiteText
                text={argumentsForPick.map((item) => item.kind === 'argument' ? item.ev.text : '').join(' ')}
                claims={verifiedClaims}
                players={players}
              />
            </p>
          </div>
        )}

        {(phase === 'reject' || phase === 'streaming' || phase === 'decide') && (
          <div className="space-y-3 border-t border-pitch-700 pt-4">
            {phase === 'reject' ? (
              <>
                <label className="block">
                  <span className="kicker text-[10px] text-ink">Why are you rejecting this pick?</span>
                  <textarea
                    data-demo="reject-reason"
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    rows={3}
                    autoFocus
                    placeholder="Give the room a specific football reason…"
                    className="mt-1.5 w-full resize-none rounded border border-hot/50 bg-pitch-950/70 px-3 py-2.5 text-[13px] text-ink placeholder:text-ink-muted/50 focus:border-hot focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="kicker text-[9px] text-ink-muted">Alternative player (optional)</span>
                  <select
                    value={altId}
                    onChange={(event) => setAltId(event.target.value)}
                    className="mt-1.5 w-full rounded border border-pitch-700 bg-pitch-950 px-3 py-2 text-[12px] text-ink focus:border-hot focus:outline-none"
                  >
                    <option value="">No alternative named yet</option>
                    {alternatives.map((candidate) => (
                      <option key={candidate.player_id} value={candidate.player_id}>
                        {candidate.name} — {candidate.club}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  data-demo="submit-rejection"
                  disabled={reason.trim().length < 3}
                  onClick={() => void submitRejection()}
                  className="kicker w-full rounded bg-hot px-4 py-3 text-[11px] text-pitch-950 transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Submit rejection to committee
                </button>
              </>
            ) : (
              <>
                <div className="border-l-2 border-hot bg-pitch-950/60 px-3 py-2 text-[12px] italic text-ink/80">
                  “{reason.trim()}” — Sporting Director
                </div>
                {exchange.map((item) => {
                  const meta = agentMeta(item.agent)
                  return (
                    <div key={item.key} className="anim-card-in rounded-md border border-pitch-700 bg-pitch-950/50 p-3">
                      <div className="kicker mb-1 text-[9px]" style={{ color: meta.color }}>{meta.name}</div>
                      <p className="text-[12px] leading-relaxed text-ink/85">
                        <CiteText text={item.text} claims={item.claims} players={players} />
                      </p>
                    </div>
                  )
                })}
                {phase === 'streaming' && (
                  <div className="kicker flex items-center gap-2 text-[9px] text-gold">
                    <span className="h-2 w-2 rounded-full bg-gold anim-pulse-dot" /> Committee desks are answering…
                  </div>
                )}
                {phase === 'decide' && (
                  <>
                    <label className="block">
                      <span className="kicker text-[9px] text-gold">Replacement proposal</span>
                      <select
                        value={altId}
                        onChange={(event) => setAltId(event.target.value)}
                        className="mt-1.5 w-full rounded border border-gold/50 bg-pitch-950 px-3 py-2 text-[12px] text-ink focus:border-gold focus:outline-none"
                      >
                        <option value="">Select a replacement candidate</option>
                        {alternatives.map((candidate) => (
                          <option key={candidate.player_id} value={candidate.player_id}>
                            {candidate.name} — {candidate.club}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        data-demo="approve-replacement"
                        disabled={!alternative}
                        onClick={() => alternative && onReplace(proposal.id, alternative, reason.trim())}
                        className="kicker rounded bg-gold px-3 py-3 text-[10px] text-pitch-950 transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Approve replacement
                      </button>
                      <button
                        type="button"
                        onClick={() => onKeep(proposal.id, reason.trim())}
                        className="kicker rounded border border-ink-muted px-3 py-3 text-[10px] text-ink transition-all hover:border-gold hover:text-gold"
                      >
                        Keep original
                      </button>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {phase === 'review' && (
        <footer className="grid grid-cols-2 gap-2 border-t border-gold/30 p-4">
          <button
            type="button"
            data-demo="approve-pick"
            onClick={approve}
            className="kicker relative overflow-hidden rounded bg-gradient-to-r from-agent-tactical to-gold px-4 py-3 text-[11px] text-pitch-950 transition-all hover:brightness-110"
          >
            {sealed ? <span className="anim-badge-pop">Director sealed · approved</span> : 'Approve pick'}
          </button>
          <button
            type="button"
            data-demo="reject-pick"
            onClick={() => setPhase('reject')}
            className="kicker rounded border border-hot px-4 py-3 text-[11px] text-hot transition-all hover:bg-hot/10"
          >
            Reject & explain
          </button>
        </footer>
      )}
    </section>
  )
}
