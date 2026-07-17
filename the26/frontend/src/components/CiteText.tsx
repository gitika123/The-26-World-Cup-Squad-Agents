/**
 * Renders argument text with [[cite:...]] markers as inline badge chips.
 * ✅ gold = verified against the source row · ⚠️ amber = unverifiable.
 * Hover/focus (250ms intent delay) shows the raw stat in a tooltip with an
 * arrow; the tooltip clamps itself away from the viewport edges.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { segmentText, verifyCite, resolveStat, citeLabel, type CiteInfo } from '../lib/cites'
import { reportLocalCite } from '../lib/citeTelemetry'
import type { Claim, Player } from '../types'

function CiteBadge({
  cite,
  ok,
  player,
}: {
  cite: CiteInfo
  ok: boolean
  player: Player | undefined
}) {
  const tipRef = useRef<HTMLSpanElement>(null)
  const [shift, setShift] = useState(0)

  /** Clamp the tooltip inside the viewport (8px gutter) before it fades in. */
  const measure = () => {
    const el = tipRef.current
    if (!el) return
    const prev = el.style.getPropertyValue('--tt-shift')
    el.style.setProperty('--tt-shift', '0px')
    const r = el.getBoundingClientRect()
    el.style.setProperty('--tt-shift', prev)
    const pad = 8
    let next = 0
    if (r.left < pad) next = pad - r.left
    else if (r.right > window.innerWidth - pad) next = window.innerWidth - pad - r.right
    if (next !== shift) setShift(next)
  }

  const actual = resolveStat(player, cite.path)
  return (
    <span
      className="group/cite relative inline-block align-baseline"
      onMouseEnter={measure}
      onFocus={measure}
    >
      <span
        tabIndex={0}
        className={[
          'anim-badge-pop mx-0.5 inline-flex cursor-help items-center gap-1 rounded-sm border px-1.5 py-px font-mono text-[10.5px] font-medium leading-4',
          'transition-colors duration-150',
          ok
            ? 'border-gold/50 bg-gold/10 text-gold-soft hover:border-gold hover:bg-gold/20'
            : 'border-hot/70 bg-hot/10 text-hot hover:border-hot hover:bg-hot/20',
        ].join(' ')}
      >
        <span className="text-[9px]" aria-hidden>
          {ok ? '✓' : '✕'}
        </span>
        {citeLabel(cite)} {cite.value}
      </span>
      {/* tooltip */}
      <span
        ref={tipRef}
        role="tooltip"
        style={{ ['--tt-shift' as string]: `${shift}px` }}
        className="cite-tooltip rounded border border-pitch-700 bg-pitch-950 px-2.5 py-1.5 font-mono text-[10px] text-ink shadow-card"
      >
        <span className={ok ? 'text-gold' : 'text-hot'}>
          {ok ? 'VERIFIED · ' : 'REJECTED · Enkrypt + source-row verification rejected this claim · '}
        </span>
        {cite.playerId}.{cite.path} = {cite.value}
        {!ok && actual !== undefined && (
          <span className="text-hot"> · source row: {String(actual)}</span>
        )}
        {player && <span className="text-ink-muted"> · {player.name}</span>}
      </span>
    </span>
  )
}

export default function CiteText({
  text,
  claims,
  players,
}: {
  text: string
  claims?: Claim[]
  players: Record<string, Player>
}) {
  const segments = useMemo(() => segmentText(text), [text])
  const cites = useMemo(
    () =>
      segments
        .filter((seg): seg is Extract<typeof seg, { kind: 'cite' }> => seg.kind === 'cite')
        .map((seg) => ({ seg, ok: verifyCite(seg.cite, claims, players) })),
    [segments, claims, players],
  )
  // rejected cites also get an always-visible note under the text — the hover
  // tooltip gets clipped by scroll containers, so "blocked" must not hide there
  const rejected = cites.filter((c) => !c.ok)

  // cites without a server verdict were verified locally — count them in the
  // sponsor telemetry so Sponsor Pulse reflects every cite on screen
  useEffect(() => {
    for (const { seg, ok } of cites) {
      const fromServer = claims?.some((c) => c.cite === seg.cite.raw)
      if (!fromServer) reportLocalCite(seg.cite.raw, ok)
    }
  }, [cites, claims])

  let citeIdx = -1
  return (
    <span className="leading-relaxed">
      {segments.map((seg, i) => {
        if (seg.kind === 'text') return <span key={i}>{seg.text}</span>
        citeIdx += 1
        const ok = cites[citeIdx]?.ok ?? false
        return (
          <CiteBadge key={i} cite={seg.cite} ok={ok} player={players[seg.cite.playerId]} />
        )
      })}
      {rejected.map(({ seg }, i) => {
        const actual = resolveStat(players[seg.cite.playerId], seg.cite.path)
        return (
          <span
            key={`blocked-${i}`}
            data-demo="cite-blocked"
            className="mt-1.5 block border-l-2 border-hot/60 pl-2 font-mono text-[10px] leading-4 text-hot"
          >
            ✕ BLOCKED · {citeLabel(seg.cite)} {seg.cite.value} — Enkrypt + source-row
            verification rejected this claim
            {actual !== undefined && <> · source row: {String(actual)}</>}
          </span>
        )
      })}
    </span>
  )
}
