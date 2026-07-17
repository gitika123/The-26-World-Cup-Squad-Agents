/**
 * Squad board — the left zone. 26 slots grouped GK(3)/DEF(9)/MID(8)/FWD(6) as
 * a matchday-sheet grid. Empty slots show a position silhouette + slot label;
 * slots flip-fill as `player` events arrive (gold flash; hot-orange when the
 * spot was won in debate). Filled slots are clickable → injury what-if.
 */
import { SQUAD_SHAPE, slotIds, type SlotFill } from '../state/committeeReducer'
import type { Player } from '../types'
import PlayerPhoto from './PlayerPhoto'

function Silhouette({ group }: { group: string }) {
  // simple kit silhouette; keepers get gloves-up pose via a wider stance mark
  return (
    <svg viewBox="0 0 24 24" className="h-7 w-7 fill-pitch-500/50" aria-hidden>
      {group === 'GK' ? (
        <path d="M4 7.5 6.5 5l2-1.5h7L17.5 5 20 7.5l-1.4 1.4L17 7.4V21H7V7.4L5.4 8.9 4 7.5ZM12 2.2a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6Z" />
      ) : (
        <path d="M12 2.5a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2ZM6.8 9.6 9 8h6l2.2 1.6L19 13l-1.7.9-1.3-2V21H8v-9.1l-1.3 2L5 13l1.8-3.4Z" />
      )}
    </svg>
  )
}

/** Headline form score = mean of the player's three best percentiles. */
function formScore(p: Player): number {
  const vals = Object.values(p.percentiles).sort((a, b) => b - a).slice(0, 3)
  if (vals.length === 0) return 0
  return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)
}

function lastName(name: string): string {
  const parts = name.split(' ')
  return parts.length > 1 ? parts.slice(1).join(' ') : name
}

function SlotCard({
  slotId,
  fill,
  onClick,
}: {
  slotId: string
  fill: SlotFill | undefined
  onClick?: (slotId: string, fill: SlotFill) => void
}) {
  if (!fill) {
    return (
      <div className="flex h-[72px] flex-col items-center justify-center gap-1 rounded-md border border-dashed border-pitch-700/80 bg-pitch-950/40 transition-colors duration-300">
        <Silhouette group={slotId.split('-')[0]} />
        <span className="font-mono text-[9px] uppercase tracking-widest text-ink-muted/60">
          {slotId}
        </span>
      </div>
    )
  }

  const { player, auto, decisionStatus, lateCallUp, injured, override } = fill
  const score = formScore(player)
  const debated = !auto
  const awaitingDirector = decisionStatus === 'pending'
  const clickable = !injured && !awaitingDirector && onClick

  return (
    <button
      type="button"
      data-demo="squad-slot-filled"
      disabled={!clickable}
      onClick={() => clickable && onClick(slotId, fill)}
      key={fill.fillSeq}
      title={clickable ? `${player.name} — open injury what-if` : player.name}
      className={[
        'anim-slot-flip group relative flex h-[72px] w-full flex-col justify-between overflow-hidden rounded-md border p-1.5 text-left transition-all duration-200',
        injured
          ? 'border-hot/70 bg-hot/[0.06] opacity-60'
          : debated
            ? 'anim-slot-flash-hot border-hot/60 bg-gradient-to-br from-hot/[0.10] to-pitch-900'
            : 'anim-slot-flash border-gold/40 bg-gradient-to-br from-gold/[0.06] to-pitch-900',
        clickable
          ? 'cursor-pointer hover:-translate-y-px hover:border-gold hover:shadow-glow-gold active:translate-y-0 active:scale-[0.98]'
          : '',
      ].join(' ')}
    >
      <div className="flex w-full items-start gap-1.5">
        <PlayerPhoto
          name={player.name}
          playerId={player.player_id}
          club={player.club}
          size={26}
          className="mt-px"
        />
        <div className="min-w-0 flex-1">
          <div className="flex w-full items-start justify-between gap-1">
            <span
              className="truncate font-heading text-[11.5px] font-bold uppercase leading-tight tracking-wide text-ink"
              title={player.name}
            >
              {lastName(player.name)}
            </span>
            <span className="shrink-0 font-mono text-[8.5px] text-ink-muted/80">{slotId}</span>
          </div>
          <div className="truncate font-mono text-[9px] uppercase tracking-wider text-ink-muted" title={player.club}>
            {player.club} · {player.age}
          </div>
        </div>
      </div>
      <div className="flex w-full items-center gap-1.5">
        <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-pitch-700/70">
          <div
            className={['anim-bar-fill h-full rounded-full', debated ? 'bg-hot' : 'bg-gold'].join(' ')}
            style={{ width: `${score}%` }}
          />
        </div>
        <span className={['font-mono text-[8.5px] font-bold', debated ? 'text-hot-soft' : 'text-gold-soft'].join(' ')}>
          {score}
        </span>
      </div>
      {injured && (
        <span className="kicker absolute inset-0 flex items-center justify-center bg-pitch-950/70 text-[10px] text-hot">
          Ruled out
        </span>
      )}
      {awaitingDirector && !injured && (
        <span className="anim-badge-pop kicker absolute inset-x-0 bottom-0 bg-gold px-1 py-0.5 text-center text-[7px] text-pitch-950 shadow-glow-gold">
          Awaiting director
        </span>
      )}
      {override && !injured && !awaitingDirector && (
        <span
          data-demo="override-tag"
          className="anim-badge-pop kicker absolute -right-px -top-px rounded-bl-md bg-hot px-1.5 py-0.5 text-[8px] text-pitch-950 shadow-glow-hot"
        >
          Director's override
        </span>
      )}
      {lateCallUp && !injured && !override && !awaitingDirector && (
        <span className="anim-badge-pop kicker absolute -right-px -top-px rounded-bl-md bg-hot px-1.5 py-0.5 text-[8px] text-pitch-950">
          Late call-up
        </span>
      )}
    </button>
  )
}

const GROUP_LABEL: Record<string, string> = {
  GK: 'Goalkeepers',
  DEF: 'Defenders',
  MID: 'Midfielders',
  FWD: 'Forwards',
}

export default function SquadBoard({
  slots,
  pendingCount = 0,
  onSlotClick,
}: {
  slots: Record<string, SlotFill>
  pendingCount?: number
  onSlotClick?: (slotId: string, fill: SlotFill) => void
}) {
  const filled = Object.values(slots).filter((s) => !s.injured).length
  const complete = filled === 26 && pendingCount === 0
  return (
    <div
      className={[
        'panel flex h-full flex-col overflow-hidden transition-shadow duration-700',
        complete ? 'border-gold/60 shadow-glow-gold' : '',
      ].join(' ')}
    >
      <header className="flex items-center justify-between border-b border-pitch-700 px-4 py-3">
        <div>
          <h2 className="display-title text-sm text-ink">Squad sheet</h2>
          <p className="kicker mt-0.5 text-[9px] text-ink-muted">Matchday roster · exactly 26</p>
        </div>
        <div
          className={[
            'rounded px-1.5 text-right transition-all duration-500',
            complete ? 'bg-gold/10 shadow-glow-gold' : '',
          ].join(' ')}
        >
          <span
            className={['font-mono text-xl font-bold transition-colors duration-500', complete ? 'gold-foil' : 'text-gold'].join(' ')}
          >
            {filled}
          </span>
          <span className="font-mono text-xs text-ink-muted">/26</span>
        </div>
      </header>
      {/* the 26th name lands — a quiet gold moment, not confetti */}
      {complete && (
        <div className="anim-banner-in relative overflow-hidden border-b border-gold/40 bg-gradient-to-r from-gold/[0.14] via-gold/[0.06] to-transparent px-4 py-2">
          <span className="banner-sheen" aria-hidden />
          <div className="flex items-center gap-2">
            <span className="anim-badge-pop flex h-4 w-4 items-center justify-center rounded-full bg-gold font-mono text-[9px] font-bold text-pitch-950">
              ✓
            </span>
            <span className="display-title text-[11px] leading-none text-gold">Squad complete</span>
            <span className="kicker ml-auto text-[8px] text-gold/70">Director sign-off · 26/26</span>
          </div>
        </div>
      )}
      <div className="scroll-feed flex-1 space-y-4 overflow-y-auto p-3">
        {SQUAD_SHAPE.map(({ group, count }) => (
          <section key={group}>
            <div className="mb-1.5 flex items-center gap-2">
              <span className="kicker text-[10px] text-gold/90">{GROUP_LABEL[group]}</span>
              <span className="h-px flex-1 bg-pitch-700" />
              <span className="font-mono text-[9px] text-ink-muted">
                {slotIds(group, count).filter((id) => slots[id] && !slots[id].injured).length}/{count}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 xl:grid-cols-3">
              {slotIds(group, count).map((id) => (
                <SlotCard key={id} slotId={id} fill={slots[id]} onClick={onSlotClick} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
