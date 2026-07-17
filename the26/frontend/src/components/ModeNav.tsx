/**
 * Global mode navigation — COMMITTEE / SCOUT / EXPLORER tabs with a sliding
 * gold underline (broadcast-package chrome, always visible above every
 * screen). Hosts the `#demo-slot` mount point for the demo-director agent.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { navigate } from '../App'

export type Mode = 'committee' | 'scout' | 'explorer'

const TABS: Array<{ id: Mode; label: string; hash: string; hint: string }> = [
  { id: 'committee', label: 'Committee', hash: '/', hint: 'Five agents argue the squad of 26' },
  { id: 'scout', label: 'Scout', hash: '/scout', hint: 'Describe a player — the scouts find them' },
  { id: 'explorer', label: 'Explorer', hash: '/explorer', hint: 'Browse every federation pool' },
]

export default function ModeNav({ active }: { active: Mode }) {
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const rowRef = useRef<HTMLDivElement>(null)
  const [bar, setBar] = useState<{ left: number; width: number } | null>(null)

  const measure = () => {
    const btn = btnRefs.current[active]
    const row = rowRef.current
    if (!btn || !row) return
    const b = btn.getBoundingClientRect()
    const r = row.getBoundingClientRect()
    setBar({ left: b.left - r.left + 6, width: b.width - 12 })
  }

  useLayoutEffect(measure, [active]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // re-measure once webfonts land + on resize so the underline never drifts
    window.addEventListener('resize', measure)
    const t = window.setTimeout(measure, 350)
    document.fonts?.ready?.then(measure).catch(() => undefined)
    return () => {
      window.removeEventListener('resize', measure)
      window.clearTimeout(t)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <nav className="no-print sticky top-0 z-40 h-12 border-b border-pitch-700 bg-pitch-950/85 backdrop-blur">
      {/* hairline gold sheen along the top edge — the broadcast package chrome */}
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold/30 to-transparent"
        aria-hidden
      />
      <div className="mx-auto flex h-full max-w-[1600px] items-center gap-4 px-4 md:px-6">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="flex items-baseline gap-2"
          title="THE 26 — home"
        >
          <span className="display-title gold-foil text-lg leading-none">The 26</span>
          <span className="kicker hidden text-[8px] text-ink-muted sm:block">Road to 2026</span>
        </button>

        <div className="mx-1 h-6 w-px bg-pitch-700" />

        <div ref={rowRef} className="relative flex h-full items-stretch">
          {TABS.map((t, i) => {
            const on = t.id === active
            return (
              <button
                key={t.id}
                ref={(el) => {
                  btnRefs.current[t.id] = el
                }}
                type="button"
                onClick={() => navigate(t.hash)}
                aria-current={on ? 'page' : undefined}
                title={t.hint}
                className={[
                  'display-title group inline-flex items-baseline gap-1.5 px-3.5 text-[13px] leading-none transition-colors duration-200 sm:px-5',
                  on ? 'text-gold' : 'text-ink-muted hover:text-ink',
                ].join(' ')}
              >
                <span
                  className={[
                    'font-mono text-[8px] font-medium tracking-widest transition-colors duration-200',
                    on ? 'text-gold/70' : 'text-ink-muted/40 group-hover:text-ink-muted/70',
                  ].join(' ')}
                  aria-hidden
                >
                  0{i + 1}
                </span>
                {t.label}
              </button>
            )
          })}
          {bar && <span className="mode-underline" style={{ left: bar.left, width: bar.width }} aria-hidden />}
        </div>

        {/* mount point for the DemoDirector agent — do not remove */}
        <div id="demo-slot" className="ml-auto flex items-center" />
      </div>
    </nav>
  )
}
