/**
 * BriefPanel — the Sporting Director's pre-selection screen (DIRECTOR agent).
 * Renders BEFORE the committee convenes: pick the opponent (flag grid from
 * /api/nations) and set the selection identity (press / youth / flair /
 * durability chips). "CONVENE" starts the stream with these params;
 * "USE COMMITTEE DEFAULTS ▸" skips straight to the neutral session.
 * Replay mode (?replay=1) never reaches this screen.
 */
import { useMemo, useState } from 'react'
import { useNations, FALLBACK_NATIONS } from '../hooks/useNations'
import { DEFAULT_BRIEF, type BriefParams } from '../types'
import Flag from './Flag'

const NOTCHES = [0, 0.25, 0.5, 0.75, 1]

/** One identity axis — a 5-notch segmented chip between two poles. */
function AxisChip({
  left,
  right,
  hint,
  value,
  onChange,
}: {
  left: string
  right: string
  hint: string
  value: number
  onChange: (v: number) => void
}) {
  return (
    <div className="rounded-md border border-pitch-700 bg-pitch-950/50 px-4 py-3">
      <div className="flex items-baseline justify-between">
        <span
          className={[
            'kicker text-[10px] transition-colors',
            value < 0.5 ? 'text-gold' : 'text-ink-muted',
          ].join(' ')}
        >
          {left}
        </span>
        <span className="font-mono text-[8.5px] uppercase tracking-widest text-ink-muted/70">
          {hint}
        </span>
        <span
          className={[
            'kicker text-[10px] transition-colors',
            value > 0.5 ? 'text-gold' : 'text-ink-muted',
          ].join(' ')}
        >
          {right}
        </span>
      </div>
      <div className="mt-2.5 flex items-center gap-1.5">
        {NOTCHES.map((n) => (
          <button
            key={n}
            type="button"
            aria-label={`${left} / ${right} = ${n}`}
            aria-pressed={value === n}
            onClick={() => onChange(n)}
            className={[
              'h-2.5 flex-1 rounded-full border transition-all duration-200',
              value === n
                ? 'border-gold bg-gold shadow-glow-gold'
                : 'border-pitch-500/60 bg-pitch-700/60 hover:border-gold/60 hover:bg-gold/20',
            ].join(' ')}
          />
        ))}
      </div>
    </div>
  )
}

function guidedOpponent(): string | null {
  const hashQuery = window.location.hash.split('?')[1] ?? ''
  const params = new URLSearchParams(hashQuery)
  return params.get('autopilot') === '1' || params.get('guided') === '1' ? 'Spain' : null
}

export default function BriefPanel({
  nation,
  onConvene,
}: {
  nation: string
  onConvene: (brief: BriefParams) => void
}) {
  const { nations } = useNations()
  const [opponent, setOpponent] = useState<string | null>(guidedOpponent)
  const [press, setPress] = useState(0.5)
  const [youth, setYouth] = useState(0.5)
  const [flair, setFlair] = useState(0.5)
  const [durability, setDurability] = useState(0.5)

  const list = nations.length ? nations : FALLBACK_NATIONS
  const foes = useMemo(
    () => list.filter((n) => n.code.toLowerCase() !== nation.toLowerCase()),
    [list, nation],
  )

  const convene = () =>
    onConvene({ press, youth, flair, durability, opponent })

  return (
    <main
      data-agent="director"
      data-demo="brief-panel"
      className="anim-card-in mx-auto w-full max-w-3xl flex-1 p-4 md:p-6"
    >
      <div className="panel overflow-hidden border-gold/30">
        {/* masthead */}
        <header className="border-b border-pitch-700 bg-gradient-to-r from-gold/[0.08] to-transparent px-6 py-5">
          <p className="kicker text-[10px] text-gold">The Sporting Director's Brief</p>
          <h1 className="display-title mt-1 text-2xl text-ink md:text-3xl">
            Set the mission before the committee convenes
          </h1>
          <p className="mt-1.5 font-mono text-[10.5px] uppercase tracking-wider text-ink-muted">
            {nation} · Road to 2026 — your instructions shape every marginal call
          </p>
        </header>

        <div className="space-y-6 p-6">
          {/* opponent picker */}
          <section>
            <div className="flex items-baseline justify-between">
              <h2 className="display-title text-sm text-gold">Who are we facing?</h2>
              <span className="font-mono text-[9px] uppercase tracking-widest text-ink-muted">
                optional · drives opponent-aware selection
              </span>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
              {foes.map((n) => {
                const active = opponent === n.code
                return (
                  <button
                    key={n.code}
                    type="button"
                    data-demo="brief-opponent"
                    aria-pressed={active}
                    onClick={() => setOpponent(active ? null : n.code)}
                    title={n.curated ? `${n.name} — full scouting file` : n.name}
                    className={[
                      'group flex flex-col items-center gap-1.5 rounded-md border px-2 py-2.5 transition-all duration-200',
                      active
                        ? 'border-gold bg-gold/10 shadow-glow-gold'
                        : n.curated
                          ? 'border-gold/40 bg-pitch-950/50 shadow-glow-gold hover:border-gold hover:bg-gold/5'
                          : 'border-pitch-700 bg-pitch-950/50 hover:border-gold/50 hover:bg-gold/5',
                    ].join(' ')}
                  >
                    <Flag nation={n.code} size={28} rounded shadow />
                    <span
                      className={[
                        'w-full truncate text-center font-mono text-[8.5px] uppercase tracking-wider',
                        active ? 'text-gold' : 'text-ink-muted group-hover:text-ink',
                      ].join(' ')}
                    >
                      {n.name}
                    </span>
                    {n.curated && (
                      <span className="kicker -mt-0.5 text-[7px] text-gold/80">scouted</span>
                    )}
                  </button>
                )
              })}
            </div>
            {opponent && (
              <p className="anim-fade-in mt-2 font-mono text-[10px] uppercase tracking-wider text-gold">
                ▸ Preparing for {list.find((n) => n.code === opponent)?.name ?? opponent} — the
                committee will scout their pool and counter-select
              </p>
            )}
          </section>

          <div className="gold-rule" />

          {/* identity chips */}
          <section>
            <h2 className="display-title text-sm text-gold">Selection identity</h2>
            <div className="mt-3 grid gap-2.5 md:grid-cols-2">
              <AxisChip left="Low block" right="High press" hint="out of possession"
                value={press} onChange={setPress} />
              <AxisChip left="Experience" right="Youth" hint="age profile"
                value={youth} onChange={setYouth} />
              <AxisChip left="Discipline" right="Flair" hint="in possession"
                value={flair} onChange={setFlair} />
              <AxisChip left="Flexible" right="Strict" hint="durability policy"
                value={durability} onChange={setDurability} />
            </div>
          </section>

          {/* actions */}
          <footer className="flex flex-col items-center justify-between gap-3 border-t border-pitch-700 pt-5 sm:flex-row">
            <button
              type="button"
              data-demo="brief-defaults"
              onClick={() => onConvene({ ...DEFAULT_BRIEF })}
              className="kicker rounded border border-pitch-700 px-4 py-2.5 text-[10.5px] text-ink-muted transition-all duration-200 hover:border-gold/50 hover:text-ink active:scale-95"
            >
              Use committee defaults ▸
            </button>
            <button
              type="button"
              data-demo="brief-convene"
              onClick={convene}
              className="kicker rounded border-2 border-gold bg-gold/10 px-6 py-3 text-[12px] text-gold shadow-glow-gold transition-all duration-200 hover:bg-gold hover:text-pitch-950 active:scale-95"
            >
              ⚔ Convene the committee ▸
            </button>
          </footer>
        </div>
      </div>
    </main>
  )
}
