/**
 * Nation rail — left column of the Explorer. Federation directory from
 * /api/explorer/facets: flag + name + pool count, gold highlight on the
 * active nation, live search filter. Styled offline panel when facets 404.
 */
import { useMemo, useState } from 'react'
import type { FacetNation } from '../lib/explorerApi'
import { fmtInt } from '../lib/format'
import Flag from './Flag'

export default function NationRail({
  facets,
  loading,
  offline,
  active,
  onSelect,
  onRetry,
}: {
  facets: FacetNation[]
  loading: boolean
  offline: boolean
  active: string | null
  onSelect: (nation: string) => void
  onRetry: () => void
}) {
  const [q, setQ] = useState('')
  const filtered = useMemo(
    () => facets.filter((f) => f.nation.toLowerCase().includes(q.trim().toLowerCase())),
    [facets, q],
  )

  return (
    <aside className="panel flex h-full flex-col overflow-hidden">
      <header className="border-b border-pitch-700 px-4 py-3">
        <h2 className="display-title text-sm text-ink">Federations</h2>
        <p className="kicker mt-0.5 text-[9px] text-ink-muted">World Cup player pools</p>
        <div className="relative mt-3">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search nations…"
            aria-label="Search nations"
            className="scout-input w-full rounded border border-pitch-700 bg-pitch-950/70 py-2 pl-8 pr-2 font-mono text-[11px] text-ink placeholder:text-ink-muted/50"
          />
          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-ink-muted/70" aria-hidden>
            ⌕
          </span>
        </div>
      </header>

      <div className="scroll-feed flex-1 overflow-y-auto p-2">
        {loading ? (
          <div className="space-y-1.5">
            {Array.from({ length: 9 }, (_, i) => (
              <div key={i} className="skeleton h-11 rounded-md" style={{ animationDelay: `${i * 60}ms` }} />
            ))}
          </div>
        ) : offline ? (
          <div className="flex flex-col items-center gap-3 px-3 py-10 text-center">
            <span className="text-2xl" aria-hidden>📡</span>
            <p className="display-title text-sm text-ink">Directory offline</p>
            <p className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
              /api/explorer/facets is not answering
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="kicker mt-1 rounded border border-gold/70 bg-gold/10 px-3 py-1.5 text-[9px] text-gold transition-all duration-200 hover:bg-gold hover:text-pitch-950 active:scale-[0.97]"
            >
              ↻ Retry
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <p className="px-3 py-8 text-center font-mono text-[10px] uppercase tracking-widest text-ink-muted/70">
            No federation matches “{q}”
          </p>
        ) : (
          <ul className="space-y-1">
            {filtered.map((f, i) => {
              const on = f.nation === active
              return (
                <li key={f.nation} className="anim-rise-in" style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}>
                  <button
                    type="button"
                    onClick={() => onSelect(f.nation)}
                    aria-current={on ? 'true' : undefined}
                    title={`${f.nation} — ${f.count > 0 ? `${fmtInt(f.count)} players in the pool` : 'pool size unknown'}`}
                    className={[
                      'group flex w-full items-center gap-2.5 rounded-md border px-2.5 py-[9px] text-left transition-all duration-200',
                      on
                        ? 'border-gold/70 bg-gold/10 shadow-glow-gold'
                        : 'border-transparent hover:border-pitch-500/70 hover:bg-pitch-800/60',
                    ].join(' ')}
                  >
                    <span className={on ? 'drop-shadow-[0_0_10px_rgba(201,162,39,0.5)]' : ''}>
                      <Flag nation={f.nation} size={26} rounded shadow />
                    </span>
                    <span
                      className={[
                        'flex-1 truncate font-heading text-[11.5px] font-bold uppercase tracking-[0.12em] transition-colors duration-200',
                        on ? 'text-gold-soft' : 'text-ink group-hover:text-ink',
                      ].join(' ')}
                    >
                      {f.nation}
                    </span>
                    <span
                      className={[
                        'font-mono text-[10px] tabular-nums',
                        on ? 'font-bold text-gold' : 'text-ink-muted/80 group-hover:text-ink-muted',
                      ].join(' ')}
                    >
                      {f.count > 0 ? fmtInt(f.count) : '—'}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <footer className="border-t border-pitch-700 px-4 py-2.5">
        <p className="font-mono text-[9px] uppercase tracking-widest text-ink-muted/60">
          {offline ? 'Backend required for pools' : `${fmtInt(facets.reduce((a, f) => a + f.count, 0))} players indexed`}
        </p>
      </footer>
    </aside>
  )
}
