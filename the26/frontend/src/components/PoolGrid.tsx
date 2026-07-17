/**
 * Pool grid — player cards (never a boring table). Rank chip, name, club
 * chip, age, one hero stat driven by the active sort, mini percentile
 * sparkline. Hover lift + gold glow; click opens the dossier drawer.
 */
import type { SortOption } from '../lib/explorerApi'
import type { Player } from '../types'
import Flag from './Flag'
import PlayerPhoto from './PlayerPhoto'

/** Fixed key order so sparklines are comparable card-to-card. */
const SPARK_KEYS = ['goals', 'assists', 'xg', 'xa', 'key_passes', 'prog_carries', 'tackles', 'press_regains']

function Spark({ percentiles }: { percentiles: Record<string, number> }) {
  return (
    <div className="flex h-6 items-end gap-[3px]" aria-hidden>
      {SPARK_KEYS.map((k, i) => {
        const v = percentiles[k] ?? 0
        return (
          <span
            key={k}
            className={[
              'w-[5px] rounded-[1px] transition-all duration-300',
              v >= 80 ? 'bg-gold' : v >= 55 ? 'bg-agent-tactical/80' : 'bg-pitch-500/70',
            ].join(' ')}
            style={{ height: `${Math.max(8, v)}%`, transitionDelay: `${i * 30}ms` }}
          />
        )
      })}
    </div>
  )
}

function AvailabilityDot({ status }: { status: Player['availability']['status'] }) {
  if (status === 'fit') return null
  return (
    <span
      className={[
        'absolute right-2.5 top-2.5 h-2 w-2 rounded-full',
        status === 'doubt' ? 'bg-amber shadow-[0_0_8px_rgba(227,179,65,0.8)]' : 'bg-hot shadow-[0_0_8px_rgba(228,87,46,0.8)]',
      ].join(' ')}
      title={status === 'doubt' ? 'Fitness doubt' : 'Ruled out'}
    />
  )
}

export function PoolCard({
  player,
  rank,
  sort,
  onOpen,
  delay,
}: {
  player: Player
  rank: number
  sort: SortOption
  onOpen: (p: Player) => void
  delay: number
}) {
  const heroValue = sort.get(player)
  return (
    <button
      type="button"
      onClick={() => onOpen(player)}
      className="pool-card anim-rise-in group relative flex w-full flex-col gap-3 rounded-lg border border-pitch-700 bg-gradient-to-b from-pitch-800/90 to-pitch-900 p-3.5 text-left hover:border-gold/70 hover:shadow-glow-gold active:translate-y-0 active:scale-[0.99]"
      style={{ animationDelay: `${delay}ms` }}
      title={`${player.name} — open dossier`}
    >
      <AvailabilityDot status={player.availability?.status ?? 'fit'} />
      <div className="flex items-center gap-2.5">
        <span
          className={[
            'flex h-6 min-w-6 items-center justify-center rounded-sm border px-1 font-mono text-[10px] font-bold',
            rank <= 3 ? 'border-gold/70 bg-gold/15 text-gold' : 'border-pitch-500/60 bg-pitch-950/60 text-ink-muted',
          ].join(' ')}
        >
          {rank}
        </span>
        <PlayerPhoto
          name={player.name}
          playerId={player.player_id}
          club={player.club}
          size={38}
          goldRing={rank <= 3}
        />
        <div className="min-w-0">
          <div
            className="truncate font-heading text-[13px] font-bold uppercase tracking-wide text-ink group-hover:text-gold-soft"
            title={player.name}
          >
            {player.name}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5">
            <Flag nation={player.nation} size={14} rounded />
            <span
              className="truncate rounded-sm border border-pitch-500/50 bg-pitch-950/60 px-1 py-px font-mono text-[8.5px] uppercase tracking-wider text-ink-muted"
              title={player.club}
            >
              {player.club}
            </span>
            <span className="shrink-0 font-mono text-[9px] text-ink-muted">
              {player.position} · {player.age}y
            </span>
          </div>
        </div>
      </div>
      <div className="mt-auto flex items-end justify-between gap-2">
        <div>
          <div className="font-mono text-2xl font-bold leading-none tracking-tight text-gold-soft transition-colors duration-200 group-hover:text-gold">
            {sort.fmt(heroValue)}
          </div>
          <div className="kicker mt-1 text-[8px] text-ink-muted">{sort.stat}</div>
        </div>
        <Spark percentiles={player.percentiles} />
      </div>
      {/* baseline hairline warms up on hover — dossier-invite affordance */}
      <span
        className="pointer-events-none absolute inset-x-3 bottom-0 h-px bg-gradient-to-r from-transparent via-gold/0 to-transparent transition-all duration-300 group-hover:via-gold/60"
        aria-hidden
      />
    </button>
  )
}

export function PoolSkeletonGrid({ count = 12 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className="space-y-3 rounded-lg border border-pitch-700/60 p-3.5"
          style={{ animationDelay: `${i * 50}ms` }}
        >
          <div className="flex items-center gap-2.5">
            <div className="skeleton h-6 w-6 rounded-sm" />
            <div className="skeleton h-[38px] w-[38px] shrink-0 rounded-full" />
            <div className="space-y-1.5">
              <div className="skeleton h-3.5 w-32 rounded" />
              <div className="skeleton h-2.5 w-24 rounded" />
            </div>
          </div>
          <div className="flex items-end justify-between">
            <div className="skeleton h-7 w-16 rounded" />
            <div className="skeleton h-6 w-16 rounded" />
          </div>
        </div>
      ))}
    </div>
  )
}
