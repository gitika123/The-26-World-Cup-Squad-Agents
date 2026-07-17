/**
 * Live debate feed — the center zone of the Committee Room.
 * Argument cards slide+fade in per agent; dissent cards get the hot-orange
 * "DISSENT RECORDED" stamp; Gaffer picks get the gold gavel treatment; phase
 * transitions render as full-width banner dividers with a gold sheen sweep.
 */
import { useEffect, useRef, useState } from 'react'
import type { FeedItem } from '../state/committeeReducer'
import type { Player, PhaseId } from '../types'
import AgentChip from './AgentChip'
import CiteText from './CiteText'
import PlayerPhoto from './PlayerPhoto'
import { agentMeta } from '../lib/agents'

// ---------- cards ------------------------------------------------------------

const PHASE_KICKER: Record<PhaseId, string> = {
  convening: 'Session opens',
  autopicks: 'Clear selections',
  debate: 'The floor is open',
  verdict: 'The gaffer rules',
  whatif: 'Emergency session',
}

export function PhaseBanner({ phase, label }: { phase: PhaseId; label: string }) {
  const hot = phase === 'whatif'
  return (
    <div className="anim-banner-in relative my-2 overflow-hidden">
      <div
        className={[
          'relative flex items-center gap-4 border-y px-4 py-3',
          hot ? 'border-hot/50 bg-hot/[0.07]' : 'border-gold/40 bg-gold/[0.05]',
        ].join(' ')}
      >
        <span className={['h-px flex-1', hot ? 'bg-hot/50' : 'bg-gold/50'].join(' ')} />
        <span className={['text-[7px] leading-none', hot ? 'text-hot/70' : 'text-gold/60'].join(' ')} aria-hidden>
          ◆
        </span>
        <div className="text-center leading-none">
          <div className={['kicker text-[8px]', hot ? 'text-hot/70' : 'text-gold/60'].join(' ')}>
            {PHASE_KICKER[phase]}
          </div>
          <div
            className={[
              'display-title mt-1 whitespace-nowrap text-sm md:text-base',
              hot ? 'text-hot' : 'text-gold',
            ].join(' ')}
          >
            {label}
          </div>
        </div>
        <span className={['text-[7px] leading-none', hot ? 'text-hot/70' : 'text-gold/60'].join(' ')} aria-hidden>
          ◆
        </span>
        <span className={['h-px flex-1', hot ? 'bg-hot/50' : 'bg-gold/50'].join(' ')} />
        <span className="banner-sheen" />
      </div>
    </div>
  )
}

function SpotTag({ spot, hot = false }: { spot: string; hot?: boolean }) {
  return (
    <span
      className={[
        'rounded-sm border px-1.5 py-px font-mono text-[10px] font-bold tracking-wider',
        hot ? 'border-hot/60 text-hot' : 'border-pitch-500 text-ink-muted',
      ].join(' ')}
    >
      {spot}
    </span>
  )
}

function ArgumentCard({
  item,
  players,
}: {
  item: Extract<FeedItem, { kind: 'argument' }>
  players: Record<string, Player>
}) {
  const { ev, whatif } = item
  const meta = agentMeta(ev.agent)
  const isGaffer = ev.agent === 'gaffer'
  const subject = ev.player_id ? players[ev.player_id] : undefined
  return (
    <article
      data-agent={ev.agent}
      className={[
        'anim-card-in panel relative p-4 transition-shadow duration-200 hover:shadow-glow',
        isGaffer ? 'anim-gavel border-gold/60 bg-gradient-to-br from-gold/[0.08] to-transparent' : '',
        whatif && !isGaffer ? 'border-hot/30' : '',
      ].join(' ')}
      style={!isGaffer ? { borderLeft: `3px solid ${meta.color}` } : undefined}
    >
      <header className="mb-2.5 flex items-center justify-between gap-3">
        <AgentChip agent={ev.agent} />
        <div className="flex items-center gap-2">
          {whatif && (
            <span className="kicker rounded-sm bg-hot/15 px-1.5 py-0.5 text-[9px] text-hot">
              Style match
            </span>
          )}
          {isGaffer && (
            <span className="text-base leading-none" title="The Gaffer rules" aria-hidden>
              🔨
            </span>
          )}
          {ev.spot && <SpotTag spot={ev.spot} hot={whatif} />}
        </div>
      </header>
      {subject && (
        <div className="mb-2 flex items-center gap-2" title={`${subject.name} — ${subject.club}`}>
          <PlayerPhoto
            name={subject.name}
            playerId={subject.player_id}
            club={subject.club}
            size={24}
          />
          <div className="min-w-0 truncate font-mono text-[10px] uppercase tracking-widest text-ink-muted">
            re: <span className="text-ink">{subject.name}</span> · {subject.club}
          </div>
        </div>
      )}
      <p className="text-[13.5px] leading-relaxed text-ink/90">
        <CiteText text={ev.text} claims={ev.claims} players={players} />
      </p>
    </article>
  )
}

function DissentCard({
  item,
  players,
}: {
  item: Extract<FeedItem, { kind: 'dissent' }>
  players: Record<string, Player>
}) {
  const { ev } = item
  const forPlayer = players[ev.for_player_id]
  return (
    <article
      data-agent="advocate"
      className="anim-card-in panel relative overflow-hidden border-hot/60 bg-gradient-to-br from-hot/[0.10] to-transparent p-4 shadow-glow-hot"
    >
      <span className="anim-stamp stamp-texture kicker absolute right-3 top-3 rounded border-2 border-hot px-2 py-1 text-[10px] text-hot">
        Dissent recorded
      </span>
      <header className="mb-2.5 flex items-center gap-3 pr-36">
        <AgentChip agent="advocate" />
        <SpotTag spot={ev.spot} hot />
      </header>
      {forPlayer && (
        <div className="mb-2 flex items-center gap-2" title={`${forPlayer.name} — ${forPlayer.club}`}>
          <PlayerPhoto
            name={forPlayer.name}
            playerId={forPlayer.player_id}
            club={forPlayer.club}
            size={24}
          />
          <div className="min-w-0 truncate font-mono text-[10px] uppercase tracking-widest text-hot/90">
            the case for <span className="font-bold">{forPlayer.name}</span> · {forPlayer.club}
          </div>
        </div>
      )}
      <p className="text-[13.5px] leading-relaxed text-ink/90">
        <CiteText text={ev.text} players={players} />
      </p>
    </article>
  )
}

function PickCard({
  item,
  players,
}: {
  item: Extract<FeedItem, { kind: 'pick' }>
  players: Record<string, Player>
}) {
  const { ev } = item
  const player = players[ev.player_id]
  return (
    <article
      data-agent="gaffer"
      className="anim-card-in anim-gavel relative overflow-hidden rounded-lg border border-gold bg-gradient-to-r from-gold/[0.14] via-gold/[0.06] to-transparent p-4"
    >
      {/* gold foil edge + sheen — the ruling reads as the trophy moment */}
      <span
        className="pointer-events-none absolute inset-y-0 left-0 w-[3px] bg-gradient-to-b from-gold-soft via-gold to-gold-deep"
        aria-hidden
      />
      <span className="banner-sheen" aria-hidden />
      <div className="flex items-start gap-3">
        {player ? (
          <PlayerPhoto
            name={player.name}
            playerId={player.player_id}
            club={player.club}
            size={48}
            goldRing
            className="mt-0.5"
          />
        ) : (
          <span className="mt-0.5 text-2xl leading-none" aria-hidden>
            🔨
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="kicker text-[10px] text-gold">🔨 Committee ruling</span>
            <SpotTag spot={ev.spot} />
            {ev.dissent_recorded && (
              <span className="kicker rounded-sm border border-hot/50 px-1.5 py-0.5 text-[9px] text-hot">
                Dissent on record
              </span>
            )}
          </div>
          <div className="display-title gold-foil mt-1 truncate text-lg" title={player?.name}>
            {player ? player.name : ev.player_id}
          </div>
          {player && (
            <div className="truncate font-mono text-[10px] uppercase tracking-widest text-ink-muted">
              {player.club} · {player.position} · age {player.age}
            </div>
          )}
          <p className="mt-1.5 border-l border-gold/30 pl-2.5 text-[13px] italic leading-relaxed text-ink/80">
            “{ev.rationale}”
          </p>
        </div>
      </div>
    </article>
  )
}

// ---------- feed -------------------------------------------------------------

export default function DebateFeed({
  feed,
  players,
  streaming,
  children,
}: {
  feed: FeedItem[]
  players: Record<string, Player>
  streaming: boolean
  /** rendered after the feed — the Verdict Sheet mounts here */
  children?: React.ReactNode
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [pinned, setPinned] = useState(true)

  useEffect(() => {
    if (pinned && scrollRef.current) {
      scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
    }
  })

  const onScroll = () => {
    const el = scrollRef.current
    if (!el) return
    setPinned(el.scrollHeight - el.scrollTop - el.clientHeight < 120)
  }

  const jumpToLatest = () => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
    setPinned(true)
  }

  return (
    <div className="relative h-full">
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="scroll-feed h-full space-y-2.5 overflow-y-auto pb-10 pr-1"
      >
        {feed.length === 0 && (
          <div className="flex h-48 flex-col items-center justify-center gap-3 text-center">
            <span className="h-2 w-2 rounded-full bg-gold anim-pulse-dot" />
            <p className="kicker text-[11px] text-ink-muted">
              {streaming ? 'The committee is taking its seats…' : 'Awaiting the committee…'}
            </p>
          </div>
        )}
        {feed.map((item) => {
          switch (item.kind) {
            case 'phase':
              return <PhaseBanner key={item.key} phase={item.phase} label={item.label} />
            case 'argument':
              return <ArgumentCard key={item.key} item={item} players={players} />
            case 'dissent':
              return <DissentCard key={item.key} item={item} players={players} />
            case 'pick':
              return <PickCard key={item.key} item={item} players={players} />
          }
        })}
        {children}
      </div>

      {/* un-pinned while the committee is still talking → offer a way back down */}
      {!pinned && streaming && (
        <button
          type="button"
          onClick={jumpToLatest}
          className="anim-badge-pop kicker absolute bottom-3 left-1/2 z-20 -translate-x-1/2 rounded-full border border-gold/60 bg-pitch-950/90 px-3.5 py-1.5 text-[10px] text-gold shadow-glow-gold backdrop-blur transition-all duration-200 hover:bg-gold hover:text-pitch-950 active:scale-95"
        >
          ↓ Live debate below
        </button>
      )}
    </div>
  )
}
