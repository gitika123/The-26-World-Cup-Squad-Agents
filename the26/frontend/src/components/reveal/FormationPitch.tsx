/**
 * FormationPitch — the hero visual of the finale. A vertical SVG pitch
 * (grass gradient bands, theme pitch lines, boxes, centre circle) with the
 * STARTING XI placed by formation (4-3-3 / 4-4-2 heuristic in formation.ts),
 * each starter a circular PlayerPhoto with a gold ring + surname plate +
 * small flag. The bench 15 sit as an elegant rail below — the whole block
 * should read like an official federation squad-announcement graphic.
 */
import type { Lineup } from './formation'
import { formScore, surname } from './formation'
import Flag from '../Flag'
import PlayerPhoto from '../PlayerPhoto'
import './reveal.css'

/** Vertical pitch — 68x105 "metres" viewBox, subtle mowing bands. */
function PitchSvg() {
  const line = '#2A5C45'
  return (
    <svg
      viewBox="0 0 68 105"
      preserveAspectRatio="none"
      className="absolute inset-0 h-full w-full"
      aria-hidden
    >
      <defs>
        <linearGradient id="pitch-grass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#10241C" />
          <stop offset="55%" stopColor="#0C1B15" />
          <stop offset="100%" stopColor="#0A1612" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="68" height="105" fill="url(#pitch-grass)" />
      {/* mowing bands */}
      {Array.from({ length: 7 }, (_, i) => (
        <rect
          key={i}
          x="0"
          y={i * 15}
          width="68"
          height="7.5"
          fill="#EDF5F0"
          opacity="0.016"
        />
      ))}
      {/* touchline */}
      <rect x="2.5" y="2.5" width="63" height="100" fill="none" stroke={line} strokeWidth="0.55" />
      {/* halfway line + centre circle */}
      <line x1="2.5" y1="52.5" x2="65.5" y2="52.5" stroke={line} strokeWidth="0.5" />
      <circle cx="34" cy="52.5" r="9.15" fill="none" stroke={line} strokeWidth="0.5" />
      <circle cx="34" cy="52.5" r="0.8" fill={line} />
      {/* boxes — top (attack) and bottom (own goal) */}
      <rect x="13.85" y="2.5" width="40.3" height="16.5" fill="none" stroke={line} strokeWidth="0.5" />
      <rect x="24.85" y="2.5" width="18.3" height="5.5" fill="none" stroke={line} strokeWidth="0.5" />
      <rect x="13.85" y="86" width="40.3" height="16.5" fill="none" stroke={line} strokeWidth="0.5" />
      <rect x="24.85" y="97" width="18.3" height="5.5" fill="none" stroke={line} strokeWidth="0.5" />
      {/* penalty arcs */}
      <path d="M 26.7 19 A 9.15 9.15 0 0 0 41.3 19" fill="none" stroke={line} strokeWidth="0.5" />
      <path d="M 26.7 86 A 9.15 9.15 0 0 1 41.3 86" fill="none" stroke={line} strokeWidth="0.5" />
      {/* corner arcs */}
      <path d="M 2.5 5 A 2.5 2.5 0 0 0 5 2.5" fill="none" stroke={line} strokeWidth="0.4" />
      <path d="M 63 2.5 A 2.5 2.5 0 0 0 65.5 5" fill="none" stroke={line} strokeWidth="0.4" />
      <path d="M 5 102.5 A 2.5 2.5 0 0 0 2.5 100" fill="none" stroke={line} strokeWidth="0.4" />
      <path d="M 65.5 100 A 2.5 2.5 0 0 0 63 102.5" fill="none" stroke={line} strokeWidth="0.4" />
    </svg>
  )
}

const GROUP_LABEL: Record<string, string> = {
  GK: 'GK',
  DEF: 'DEF',
  MID: 'MID',
  FWD: 'FWD',
}

export default function FormationPitch({
  lineup,
  overrideSpotsByPlayer = new Set<string>(),
}: {
  lineup: Lineup
  /** player_ids installed by a director override — hot ring on the pitch */
  overrideSpotsByPlayer?: Set<string>
}) {
  const { formation, starters, bench } = lineup
  if (starters.length === 0) return null

  return (
    <div className="mt-6">
      {/* pitch header strip */}
      <div className="mb-2 flex items-center justify-between px-1">
        <span className="kicker text-[10px] text-gold">Starting XI</span>
        <span className="rounded-sm border border-gold/50 bg-gold/10 px-2 py-0.5 font-mono text-[10px] font-bold tracking-widest text-gold">
          {formation}
        </span>
      </div>

      {/* the pitch — vertical, capped width so it reads like a poster */}
      <div className="relative mx-auto w-full max-w-[430px] overflow-hidden rounded-lg border border-pitch-500/50 shadow-glow" style={{ aspectRatio: '68 / 105' }}>
        <PitchSvg />
        {starters.map((s, i) => {
          const isOverride = overrideSpotsByPlayer.has(s.player.player_id)
          return (
            <div
              key={s.player.player_id}
              className="starter-node absolute flex w-[88px] -translate-x-1/2 -translate-y-1/2 flex-col items-center text-center"
              style={{ left: `${s.x}%`, top: `${s.y}%`, animationDelay: `${i * 70}ms` }}
            >
              <div className="relative">
                <PlayerPhoto
                  name={s.player.name}
                  playerId={s.player.player_id}
                  club={s.player.club}
                  size={52}
                  goldRing
                />
                <span className="absolute -bottom-0.5 -right-1.5 drop-shadow">
                  <Flag nation={s.player.nation} size={14} rounded />
                </span>
                {isOverride && (
                  <span
                    className="kicker absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-sm bg-hot px-1 text-[7px] leading-[11px] text-pitch-950"
                    title="Installed by director's call"
                  >
                    DC
                  </span>
                )}
              </div>
              <span className="surname-plate mt-1 max-w-full truncate rounded-sm px-1.5 py-0.5 font-heading text-[10px] font-bold uppercase tracking-wide text-ink">
                {surname(s.player.name)}
              </span>
              <span className="font-mono text-[8px] uppercase tracking-wider text-ink-muted/90">
                {s.player.position} · {formScore(s.player)}
              </span>
            </div>
          )
        })}
      </div>

      {/* bench rail — the other 15 */}
      {bench.length > 0 && (
        <div className="mx-auto mt-3 max-w-[560px]">
          <div className="mb-1.5 flex items-center gap-2 px-1">
            <span className="kicker text-[9px] text-ink-muted">The bench · {bench.length}</span>
            <span className="h-px flex-1 bg-pitch-700" />
          </div>
          <div className="grid grid-cols-3 gap-x-3 gap-y-1.5 sm:grid-cols-5">
            {bench.map((b, i) => (
              <div
                key={b.player.player_id}
                className="bench-entry flex min-w-0 items-center gap-1.5"
                style={{ animationDelay: `${i * 40}ms` }}
                title={`${b.player.name} — ${b.player.club}`}
              >
                <PlayerPhoto name={b.player.name} playerId={b.player.player_id} size={22} />
                <div className="min-w-0 leading-tight">
                  <div className="truncate font-heading text-[10px] font-bold uppercase tracking-wide text-ink/90">
                    {surname(b.player.name)}
                  </div>
                  <div className="font-mono text-[7.5px] uppercase tracking-wider text-ink-muted/80">
                    {GROUP_LABEL[b.group]}
                    {b.debated ? ' · committee pick' : ''}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
