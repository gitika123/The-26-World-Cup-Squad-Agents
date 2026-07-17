/**
 * Player dossier drawer — slides in from the right when a pool card is
 * clicked. Full payload via /api/explorer/player/{id}: scout's-notebook
 * profile quote, animated percentile grid, 3-season trend chart, and a
 * SIMILAR PLAYERS strip (/api/explorer/similar) whose mini cards swap the
 * drawer content in place.
 */
import { useEffect, useState } from 'react'
import { fetchPlayer, fetchSimilar } from '../lib/explorerApi'
import { fmtInt, pctColor, statLabel } from '../lib/format'
import type { Player } from '../types'
import Flag from './Flag'
import PlayerPhoto from './PlayerPhoto'
import TrendChart from './TrendChart'

/** Dossier section rule — mono index, gold kicker, fading hairline. */
function SectionRule({
  index,
  title,
  aside,
}: {
  index: string
  title: string
  aside?: React.ReactNode
}) {
  return (
    <div className="mb-2 flex items-baseline gap-2">
      <span className="font-mono text-[9px] font-bold tabular-nums text-gold/50" aria-hidden>
        {index}
      </span>
      <h3 className="kicker text-[10px] text-gold/90">{title}</h3>
      <span className="section-rule" aria-hidden />
      {aside}
    </div>
  )
}

function AvailabilityChip({ availability }: { availability: Player['availability'] }) {
  const { status, note } = availability
  const style =
    status === 'fit'
      ? 'border-agent-tactical/60 bg-agent-tactical/10 text-agent-tactical'
      : status === 'doubt'
        ? 'border-amber/60 bg-amber/10 text-amber'
        : 'border-hot/60 bg-hot/10 text-hot'
  return (
    <span
      className={`kicker inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-[9px] ${style}`}
      title={note || status}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
      {status === 'fit' ? 'Fit' : status === 'doubt' ? 'Doubt' : 'Ruled out'}
    </span>
  )
}

function SimilarStrip({
  players,
  onPick,
}: {
  players: Player[]
  onPick: (id: string) => void
}) {
  if (players.length === 0) return null
  return (
    <section>
      <SectionRule
        index="04"
        title="Similar players"
        aside={<span className="font-mono text-[9px] text-ink-muted">style vectors · Qdrant</span>}
      />
      <div className="scroll-feed flex gap-2 overflow-x-auto pb-2">
        {players.map((p, i) => (
          <button
            key={p.player_id}
            type="button"
            onClick={() => onPick(p.player_id)}
            className="anim-rise-in group w-[132px] shrink-0 rounded-md border border-pitch-700 bg-pitch-900/80 p-2.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-gold hover:shadow-glow-gold active:translate-y-0"
            style={{ animationDelay: `${i * 50}ms` }}
          >
            <div className="flex items-center gap-1.5">
              <PlayerPhoto name={p.name} playerId={p.player_id} club={p.club} size={24} />
              <span
                className="truncate font-heading text-[11px] font-bold uppercase tracking-wide text-ink group-hover:text-gold-soft"
                title={p.name}
              >
                {p.name}
              </span>
              <Flag nation={p.nation} size={14} rounded className="ml-auto" />
            </div>
            <div className="mt-1 truncate font-mono text-[8.5px] uppercase tracking-wider text-ink-muted">
              {p.club} · {p.position} · {p.age}y
            </div>
          </button>
        ))}
      </div>
    </section>
  )
}

function DrawerSkeleton() {
  return (
    <div className="space-y-6 p-5">
      <div className="flex items-center gap-4">
        <div className="skeleton h-[72px] w-[72px] shrink-0 rounded-full" />
        <div className="space-y-2">
          <div className="skeleton h-6 w-48 rounded" />
          <div className="skeleton h-3 w-36 rounded" />
        </div>
      </div>
      <div className="skeleton h-20 w-full rounded-md" />
      <div className="space-y-2">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="skeleton h-4 w-full rounded" style={{ animationDelay: `${i * 70}ms` }} />
        ))}
      </div>
      <div className="skeleton h-[150px] w-full rounded-md" />
    </div>
  )
}

export default function PlayerDrawer({
  playerId,
  seed,
  onClose,
}: {
  playerId: string
  /** row from the pool grid — instant paint while the full payload loads */
  seed?: Player
  onClose: () => void
}) {
  const [id, setId] = useState(playerId)
  const [player, setPlayer] = useState<Player | null>(seed ?? null)
  const [similar, setSimilar] = useState<Player[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => setId(playerId), [playerId])

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(false)
    setSimilar([])
    fetchPlayer(id)
      .then((p) => {
        if (alive) setPlayer(p)
      })
      .catch(() => {
        // fall back to the seeded pool row if the detail endpoint is down
        if (alive && !seed) setError(true)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    fetchSimilar(id, 8)
      .then((rows) => {
        if (alive) setSimilar(rows.filter((p) => p.player_id !== id))
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const showSkeleton = loading && !player

  return (
    <>
      <div className="anim-fade-in fixed inset-0 z-40 bg-pitch-950/60 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <aside
        className="anim-drawer-in fixed inset-y-0 right-0 z-50 flex w-full max-w-[480px] flex-col border-l border-pitch-700 bg-pitch-950/95 shadow-glow backdrop-blur"
        role="dialog"
        aria-label="Player dossier"
      >
        <header className="flex items-center gap-3 border-b border-pitch-700 px-5 py-3">
          <span className="kicker text-[9px] text-gold">Player dossier</span>
          <span className="h-px flex-1 bg-pitch-700" />
          <button
            type="button"
            onClick={onClose}
            className="kicker rounded border border-pitch-700 px-2.5 py-1.5 text-[10px] text-ink-muted transition-all duration-200 hover:border-gold hover:text-gold active:scale-[0.97]"
          >
            Close ✕
          </button>
        </header>

        <div className="scroll-feed flex-1 overflow-y-auto">
          {showSkeleton ? (
            <DrawerSkeleton />
          ) : error || !player ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
              <span className="text-3xl" aria-hidden>🛰️</span>
              <p className="display-title text-lg text-ink">Dossier unavailable</p>
              <p className="max-w-xs font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                /api/explorer/player is not answering — start the backend to open full dossiers.
              </p>
            </div>
          ) : (
            <div key={player.player_id} className="anim-fade-in space-y-6 p-5">
              {/* identity — broadcast dossier header */}
              <div className="flex items-start gap-4">
                <PlayerPhoto
                  name={player.name}
                  playerId={player.player_id}
                  club={player.club}
                  size={72}
                  goldRing
                  className="drop-shadow-[0_0_14px_rgba(201,162,39,0.25)]"
                />
                <div className="min-w-0 flex-1">
                  <h2 className="display-title text-2xl leading-none text-ink" title={player.name}>
                    {player.name}
                  </h2>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <Flag nation={player.nation} size={20} rounded shadow />
                    <span className="rounded-sm border border-pitch-500/60 bg-pitch-900/60 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-ink-muted">
                      {player.club} · {player.league}
                    </span>
                    <span className="font-mono text-[10px] text-ink-muted">
                      {player.position} · {player.age}y · {fmtInt(player.minutes)}′
                    </span>
                    <AvailabilityChip availability={player.availability} />
                  </div>
                </div>
              </div>

              {/* scout's notebook quote */}
              {player.profile_text && (
                <blockquote className="relative rounded-md border border-pitch-700 bg-pitch-900/70 px-5 py-4">
                  <span
                    className="absolute inset-y-0 left-0 w-[3px] rounded-l-md bg-gradient-to-b from-gold-soft via-gold to-gold-deep"
                    aria-hidden
                  />
                  <span className="kicker mb-1.5 block text-[8px] text-gold/80">
                    <span className="mr-1.5 font-mono text-gold/50" aria-hidden>01</span>
                    Scout’s notebook
                  </span>
                  <p className="font-heading text-[13px] italic leading-relaxed text-ink/90">
                    “{player.profile_text}”
                  </p>
                </blockquote>
              )}

              {/* percentile grid */}
              <section>
                <SectionRule
                  index="02"
                  title={`Percentiles vs ${player.pos_group}`}
                  aside={<span className="font-mono text-[9px] text-ink-muted">0–100 in pos group</span>}
                />
                <div className="grid grid-cols-1 gap-x-5 gap-y-2 sm:grid-cols-2">
                  {Object.entries(player.percentiles).map(([key, value], i) => (
                    <div key={key} className="flex items-center gap-2">
                      <span className="w-[92px] shrink-0 truncate font-mono text-[9px] uppercase tracking-wider text-ink-muted">
                        {statLabel(key)}
                      </span>
                      <div className="h-[5px] flex-1 overflow-hidden rounded-full bg-pitch-700/70">
                        <div
                          className={`anim-bar-fill h-full rounded-full ${pctColor(value)}`}
                          style={{ width: `${value}%`, animationDelay: `${i * 60}ms` }}
                        />
                      </div>
                      <span className="w-6 text-right font-mono text-[10px] font-bold text-ink">
                        {value}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              {/* trend chart */}
              <section>
                <SectionRule
                  index="03"
                  title="3-season trend"
                  aside={<span className="font-mono text-[9px] text-gold/80">● this season</span>}
                />
                <TrendChart player={player} />
              </section>

              <SimilarStrip players={similar} onPick={setId} />
            </div>
          )}
        </div>
      </aside>
    </>
  )
}
