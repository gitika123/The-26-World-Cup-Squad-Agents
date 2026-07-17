/**
 * Nation Picker — cinematic broadcast opening. The background dribble video
 * is the star: a fixed "clear window" brightens it behind the gold title, the
 * hero reveals like a title sequence, a live committee ticker runs as a
 * lower-third, and the 12-nation flag grid sits on a frosted panel. Curated
 * nations glow gold and are clickable; the rest are dimmed "POOL COMING SOON".
 */
import { useNations } from '../hooks/useNations'
import type { Nation } from '../types'
import Flag from './Flag'

const TICKER_ITEMS = [
  'Tactical scout on the ball',
  'Form analyst tracking 4,812 match events',
  'Dissent recorded',
  'Every claim cited',
  'Qdrant memory warm',
  'Enkrypt shield active',
  'Five agents · one squad · 26 names',
  'Committee convenes on your call',
]

function BroadcastTicker() {
  // items rendered twice so the marquee loops seamlessly (track slides -50%)
  const reel = [...TICKER_ITEMS, ...TICKER_ITEMS]
  return (
    <div className="anim-hero-ticker relative z-10 mt-12 w-full border-y border-gold/25 bg-pitch-950/70" aria-hidden>
      <div className="ticker-clip py-2">
        <div className="ticker-track font-mono text-[10px] uppercase tracking-widest text-ink-muted">
          {reel.map((t, i) => (
            <span key={i} className="flex items-center">
              <span>{t}</span>
              <span className="mx-5 text-[7px] text-gold/60">◆</span>
            </span>
          ))}
        </div>
      </div>
      <span className="kicker absolute left-3 top-1/2 hidden -translate-y-1/2 items-center gap-2 rounded-sm border border-gold/40 bg-pitch-950/95 px-2 py-0.5 text-[9px] text-gold md:flex">
        <span className="anim-pulse-dot h-1.5 w-1.5 rounded-full bg-gold" /> Live · Committee wire
      </span>
    </div>
  )
}

function PitchLines() {
  // deterministic spread of drifting horizontal pitch lines
  const lines = Array.from({ length: 7 }, (_, i) => ({
    top: `${8 + i * 13}%`,
    delay: `${i * 1.15}s`,
    duration: `${8 + (i % 3) * 2}s`,
  }))
  return (
    <div className="pitch-lines-animated" aria-hidden>
      {lines.map((l, i) => (
        <span key={i} style={{ top: l.top, animationDelay: l.delay, animationDuration: l.duration }} />
      ))}
      {/* centre circle */}
      <div
        className="absolute left-1/2 top-[46%] h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-pitch-500/25"
        style={{ maskImage: 'linear-gradient(to bottom, transparent, black 30%, black 70%, transparent)' }}
      />
    </div>
  )
}

function NationCard({ nation, onSelect }: { nation: Nation; onSelect: (code: string) => void }) {
  const { curated } = nation
  return (
    <button
      type="button"
      disabled={!curated}
      aria-disabled={!curated}
      onClick={() => onSelect(nation.code)}
      title={curated ? `Convene the ${nation.name} committee` : `${nation.name} — pool coming soon`}
      className={[
        'nation-card group relative flex w-full flex-col items-center gap-3 rounded-lg border px-4 pb-5 pt-6 text-center',
        curated
          ? 'cursor-pointer border-gold/60 bg-pitch-900 shadow-glow-gold hover:border-gold hover:shadow-glow-gold active:translate-y-0 active:scale-[0.99]'
          : 'nation-locked cursor-not-allowed border-pitch-700 bg-pitch-900/60 opacity-55 saturate-50',
      ].join(' ')}
    >
      {curated && (
        <span className="kicker absolute -top-2.5 rounded-sm bg-gold px-2 py-0.5 text-[10px] leading-4 text-pitch-950">
          Committee ready
        </span>
      )}
      <span
        className={[
          'flex h-[45px] items-center justify-center',
          curated ? 'drop-shadow-[0_0_14px_rgba(201,162,39,0.45)]' : 'grayscale opacity-80',
        ].join(' ')}
      >
        <Flag nation={nation.code} size={60} rounded shadow />
      </span>
      <span className="font-heading text-sm font-bold uppercase tracking-widest text-ink">
        {nation.name}
      </span>
      <span className={['kicker text-[10px]', curated ? 'text-gold' : 'text-ink-muted'].join(' ')}>
        {curated ? 'Convene the committee →' : 'Pool coming soon'}
      </span>
    </button>
  )
}

export default function NationPicker({ onSelect }: { onSelect: (code: string) => void }) {
  const { nations, loading } = useNations()

  return (
    <div className="relative mx-auto flex min-h-screen max-w-6xl flex-col items-center px-6 pb-20 pt-[9vh]">
      {/* landing-only: brightens the dribble video behind the hero title */}
      <div className="landing-clear-window" aria-hidden />
      <PitchLines />

      {/* hero — broadcast title sequence */}
      <div className="relative z-10 flex flex-col items-center text-center">
        <div className="anim-hero-kicker kicker mb-5 flex items-center gap-3 text-gold/90">
          <span className="inline-block h-px w-10 bg-gold/60" />
          World Cup 2026 · Squad Selection Committee
          <span className="inline-block h-px w-10 bg-gold/60" />
        </div>
        <h1 className="anim-hero-title display-title gold-foil text-[clamp(4.5rem,14vw,10rem)] leading-[0.9]">
          The 26
        </h1>
        <p className="anim-hero-tag mt-6 max-w-xl font-heading text-lg font-medium text-ink-muted md:text-xl">
          Every nation argues about the squad.{' '}
          <span className="text-ink">We convene the committee.</span>
        </p>
        <div className="anim-hero-chips mt-8 flex items-center gap-4 text-[11px] font-mono uppercase tracking-widest text-ink-muted/80">
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-agent-tactical" /> 5 AI scouts
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-agent-analyst" /> Every claim cited
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-agent-advocate" /> Dissent recorded
          </span>
        </div>
      </div>

      {/* live match ticker — lower-third above the nation grid */}
      <BroadcastTicker />

      {/* nation grid — frosted broadcast panel */}
      <div className="anim-hero-grid relative z-10 mt-10 w-full">
        <div className="landing-grid-panel rounded-xl border border-pitch-700/70 px-4 pb-7 pt-6 sm:px-6">
          <div className="mb-7 flex items-center gap-4">
            <span className="gold-rule block flex-1" />
            <span className="kicker text-gold">Select your federation</span>
            <span className="gold-rule block flex-1" />
          </div>
          {loading ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: 12 }, (_, i) => (
                <div key={i} className="skeleton h-36 rounded-lg border border-pitch-700/60" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {nations.map((n, i) => (
                <div key={n.code} className="anim-card-in" style={{ animationDelay: `${i * 45}ms` }}>
                  <NationCard nation={n} onSelect={onSelect} />
                </div>
              ))}
            </div>
          )}
        </div>
        <p className="mt-8 text-center font-mono text-[11px] uppercase tracking-widest text-ink-muted/60">
          Synthetic demo data · Lyzr committee · Qdrant memory · Enkrypt guardrails
        </p>
      </div>
    </div>
  )
}
