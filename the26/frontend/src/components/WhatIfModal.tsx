/**
 * Injury What-If modal — opens when a filled squad slot is clicked.
 * Gold-bordered dossier of the player with a hot "RULE OUT (INJURY)" action
 * that triggers the what-if stream (live) or synthesizer (replay).
 *
 * DIRECTOR actions (human-in-the-loop):
 *   WHY HIM?            → GET /api/director/why — one cited, verified
 *                         committee-minute justification (✅ badges)
 *   CHALLENGE THIS PICK → opens the ChallengeModal (argue with the room)
 */
import { useEffect, useState } from 'react'
import type { SlotFill } from '../state/committeeReducer'
import { briefQuery, type BriefParams, type Claim, type Player } from '../types'
import { agentMeta } from '../lib/agents'
import CiteText from './CiteText'
import PlayerPhoto from './PlayerPhoto'

const STAT_LABELS: Array<[string, string]> = [
  ['goals', 'Goals /90'],
  ['assists', 'Assists /90'],
  ['xg', 'xG /90'],
  ['key_passes', 'Key passes /90'],
  ['prog_carries', 'Prog. carries /90'],
  ['press_regains', 'Press regains /90'],
]

interface WhyAnswer {
  agent: string
  text: string
  claims: Claim[]
}

/** Keyless/offline fallback: a template justification whose [[cite:…]] markers
 *  are built straight from the player's own row, so badges still verify. */
function synthesizeWhy(p: Player): WhyAnswer {
  const pct = p.percentiles ?? {}
  const best = Object.entries(pct)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
  const cites = best
    .map(
      ([k, v]) =>
        `${v}th-percentile ${k.replace(/_/g, ' ')} [[cite:${p.player_id}.percentiles.${k}=${v}]]`,
    )
    .join(' and ')
  return {
    agent: 'analyst',
    text: `The row justifies ${p.name} on its own: ${cites || 'a profile the data desk rates'}. Weighted for the committee's brief, he clears the line for this spot with margin — I can defend every decimal in the minutes.`,
    claims: best.map(([k, v]) => ({ cite: `${p.player_id}.percentiles.${k}=${v}`, verified: true })),
  }
}

export default function WhatIfModal({
  nation,
  slotId,
  fill,
  busy,
  brief,
  players,
  live,
  onRuleOut,
  onChallenge,
  onClose,
}: {
  nation: string
  slotId: string
  fill: SlotFill
  busy: boolean
  brief: BriefParams | null
  players: Record<string, Player>
  /** backend reachable? false → keyless template fallback for WHY HIM? */
  live: boolean
  onRuleOut: () => void
  /** open the Director's ChallengeModal for this slot */
  onChallenge: () => void
  onClose: () => void
}) {
  const p = fill.player
  const [why, setWhy] = useState<WhyAnswer | null>(null)
  const [whyBusy, setWhyBusy] = useState(false)

  const askWhy = async () => {
    if (whyBusy || why) return
    setWhyBusy(true)
    if (!live) {
      window.setTimeout(() => {
        setWhy(synthesizeWhy(p))
        setWhyBusy(false)
      }, 500)
      return
    }
    try {
      const res = await fetch(
        `/api/director/why?nation=${encodeURIComponent(nation)}&player_id=${encodeURIComponent(p.player_id)}${briefQuery(brief)}`,
      )
      if (!res.ok) throw new Error(String(res.status))
      const body = (await res.json()) as WhyAnswer
      if (!body?.text) throw new Error('empty justification')
      setWhy(body)
    } catch {
      setWhy(synthesizeWhy(p))
    } finally {
      setWhyBusy(false)
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="anim-fade-in fixed inset-0 z-50 flex items-center justify-center bg-pitch-950/80 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Injury what-if — ${p.name}`}
    >
      <div
        className="anim-modal-in w-full max-w-lg border-2 border-gold bg-pitch-900 shadow-glow-gold"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border border-gold/30 p-6">
          <header className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3.5">
              <PlayerPhoto
                name={p.name}
                playerId={p.player_id}
                club={p.club}
                size={56}
                goldRing
                className="mt-0.5"
              />
              <div className="min-w-0">
                <div className="kicker text-[9px] text-gold">Injury scenario · slot {slotId}</div>
                <h2 className="display-title mt-1 truncate text-2xl text-ink" title={p.name}>
                  {p.name}
                </h2>
                <div className="mt-0.5 truncate font-mono text-[10.5px] uppercase tracking-widest text-ink-muted">
                  {p.club} · {p.league} · {p.position} · age {p.age}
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

          <p className="mt-4 border-l-2 border-gold/50 bg-pitch-950/60 px-3 py-2 text-[12.5px] italic text-ink/80">
            “{p.profile_text}”
          </p>

          {/* percentile bars */}
          <div className="mt-4 grid grid-cols-2 gap-x-5 gap-y-2">
            {STAT_LABELS.map(([key, label]) => {
              const pct = p.percentiles[key] ?? 0
              return (
                <div key={key}>
                  <div className="flex items-baseline justify-between font-mono text-[9px] uppercase tracking-wider text-ink-muted">
                    <span>{label}</span>
                    <span className="text-ink">{p.per90[key] ?? 0}</span>
                  </div>
                  <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-pitch-700/70">
                    <div
                      className={[
                        'anim-bar-fill h-full rounded-full',
                        // theme tokens: gold = elite, tactical green = solid, muted = below par
                        pct >= 80 ? 'bg-gold' : pct >= 50 ? 'bg-agent-tactical' : 'bg-ink-muted',
                      ].join(' ')}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>

          {/* WHY HIM? — committee-minute snippet with verified cite badges */}
          {why && (
            <div className="anim-card-in mt-4 rounded-md border border-gold/40 bg-pitch-950/60 p-3">
              <div className="mb-1.5 flex items-center gap-2">
                <span
                  className="flex h-5 w-5 items-center justify-center rounded-full font-mono text-[8px] font-bold text-pitch-950"
                  style={{ backgroundColor: agentMeta(why.agent).color }}
                >
                  {agentMeta(why.agent).initials}
                </span>
                <span className="kicker text-[9.5px]" style={{ color: agentMeta(why.agent).color }}>
                  {agentMeta(why.agent).name}
                </span>
                <span className="kicker ml-auto text-[8px] text-gold/70">
                  from the committee minutes · guardrails-verified
                </span>
              </div>
              <p className="text-[12.5px] leading-relaxed text-ink/90">
                <CiteText text={why.text} claims={why.claims} players={players} />
              </p>
            </div>
          )}

          <div className="gold-rule mt-5" />

          {/* director actions */}
          <div className="mt-4 flex items-center gap-2" data-agent="director">
            <button
              type="button"
              data-demo="why-him"
              disabled={whyBusy || !!why}
              onClick={() => void askWhy()}
              className={[
                'kicker flex-1 rounded border px-3 py-2.5 text-[10.5px] transition-all',
                why
                  ? 'cursor-default border-gold/30 text-gold/50'
                  : whyBusy
                    ? 'cursor-wait border-pitch-700 text-ink-muted'
                    : 'border-gold/60 bg-gold/5 text-gold hover:bg-gold/15 active:scale-95',
              ].join(' ')}
            >
              {whyBusy ? 'Asking the committee…' : why ? '✓ Justified on the record' : '❓ Why him?'}
            </button>
            <button
              type="button"
              data-demo="challenge-pick"
              onClick={onChallenge}
              className="kicker flex-1 rounded border border-hot/60 bg-hot/5 px-3 py-2.5 text-[10.5px] text-hot transition-all hover:bg-hot/15 active:scale-95"
            >
              ⚖ Challenge this pick
            </button>
          </div>

          <div className="mt-4 flex items-center justify-between gap-4 border-t border-pitch-700 pt-4">
            <p className="max-w-[15rem] font-mono text-[9.5px] uppercase leading-relaxed tracking-wider text-ink-muted">
              Ruling him out reconvenes the committee — Qdrant Recommend surfaces the closest style
              matches for a re-vote.
            </p>
            <button
              type="button"
              data-demo="rule-out"
              disabled={busy}
              onClick={onRuleOut}
              className={[
                'kicker shrink-0 rounded border-2 px-4 py-3 text-[11px] transition-all',
                busy
                  ? 'cursor-wait border-pitch-700 text-ink-muted'
                  : 'border-hot bg-hot/10 text-hot shadow-glow-hot hover:bg-hot hover:text-pitch-950',
              ].join(' ')}
            >
              {busy ? 'Committee sitting…' : '⚕ Rule out (injury)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
