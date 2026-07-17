/**
 * Judges Panel — collapsible right drawer. Terminal-esque trace of every
 * step_start/step_done: tool name, detail, expandable raw JSON in
 * JetBrains Mono. The transparency layer that wins hackathons.
 * Closes on ✕, backdrop click, or Escape.
 */
import { useEffect, useRef, useState } from 'react'
import type { StepEntry } from '../state/committeeReducer'

// tool → agent-token colors (§8): qdrant=analyst blue, guardrails=durability
// violet, lyzr=gaffer gold
const TOOL_COLOR: Record<string, string> = {
  'qdrant.search': '#58A6FF',
  'qdrant.recommend': '#58A6FF',
  'guardrails.verify': '#D2A8FF',
  'enkrypt.input': '#D2A8FF',
  'lyzr.run': '#C9A227',
}

function StepRow({ step, timing }: { step: StepEntry; timing?: number }) {
  const [open, setOpen] = useState(false)
  const color = TOOL_COLOR[step.tool] ?? '#8FA89C'
  const isGuardrail = step.tool.includes('guardrail') || step.tool.includes('enkrypt')
  const guardrailBlocked = isGuardrail && /blocked|false/i.test(`${step.result_summary ?? ''} ${JSON.stringify(step.raw ?? '')}`)
  const detector = isGuardrail
    ? (/injection/i.test(`${step.result_summary} ${JSON.stringify(step.raw)}`) ? 'PROMPT INJECTION'
      : /keyword|profan/i.test(`${step.result_summary} ${JSON.stringify(step.raw)}`) ? 'KEYWORD'
        : /toxicity/i.test(`${step.result_summary} ${JSON.stringify(step.raw)}`) ? 'TOXICITY'
          : /pii|secret/i.test(`${step.result_summary} ${JSON.stringify(step.raw)}`) ? 'PII' : 'ALL DETECTORS')
    : ''
  const expandable = step.status === 'done' && step.raw !== undefined
  return (
    <div
      className={[
        'border-b border-pitch-700/60 px-3 py-2.5 font-mono text-[11px] leading-relaxed transition-colors duration-150',
        expandable ? 'hover:bg-pitch-900/70' : '',
        open ? 'bg-pitch-900/50' : '',
      ].join(' ')}
    >
      <button
        type="button"
        onClick={() => expandable && setOpen((o) => !o)}
        aria-expanded={expandable ? open : undefined}
        className={['flex w-full items-start gap-2 text-left', expandable ? 'cursor-pointer' : 'cursor-default'].join(' ')}
      >
        {/* brand-colored monitor dot — pulses while the tool is on the wire */}
        <span className="mt-[5px] shrink-0" title={step.status === 'running' ? 'running' : 'done'}>
          <span
            className={['inline-block h-2 w-2 rounded-full', step.status === 'running' ? 'animate-pulse' : ''].join(' ')}
            style={{
              background: color,
              boxShadow: step.status === 'running' ? `0 0 8px ${color}` : `0 0 4px ${color}66`,
              opacity: step.status === 'running' ? 1 : 0.85,
            }}
          />
        </span>
        <span className="min-w-0 flex-1">
          <span className="font-bold" style={{ color }}>
            {step.tool}
          </span>
          <span className="text-ink-muted"> · {step.detail}</span>
          {isGuardrail && step.status === 'done' && (
            <span className={[
              'mt-1 inline-flex rounded border px-2 py-0.5 text-[9px] font-bold tracking-widest',
              guardrailBlocked ? 'border-hot bg-hot/10 text-hot' : 'border-gold/60 bg-gold/10 text-gold',
            ].join(' ')}>
              {guardrailBlocked ? 'BLOCKED' : 'ALLOWED'} · {detector}
            </span>
          )}
          {step.result_summary && (
            <span className="mt-0.5 block text-ink/80">→ {step.result_summary}</span>
          )}
        </span>
        {/* right-aligned mono timing — broadcast-truck readout */}
        <span className="shrink-0 pt-px text-right text-[9px] tabular-nums text-ink-muted/70">
          {step.status === 'running' ? '···' : timing !== undefined ? `${Math.max(1, Math.round(timing))}ms` : `#${String(step.seq + 1).padStart(2, '0')}`}
        </span>
        {expandable && (
          <span
            className={[
              'shrink-0 text-ink-muted transition-transform duration-200',
              open ? 'rotate-90' : '',
            ].join(' ')}
          >
            ▸
          </span>
        )}
      </button>
      {open && (
        <pre className="anim-fade-in scroll-feed mt-2 max-h-64 overflow-auto rounded border border-pitch-700 bg-pitch-950 p-2.5 text-[10px] text-terminal">
          {JSON.stringify(step.raw, null, 2)}
        </pre>
      )}
    </div>
  )
}

export default function JudgesPanel({
  steps,
  open,
  onClose,
}: {
  steps: StepEntry[]
  open: boolean
  onClose: () => void
}) {
  // wall-clock per-step timings measured as the trace streams in — the
  // reducer carries no timestamps, so the panel keeps its own stopwatch.
  const timingsRef = useRef<Map<string, { start: number; ms?: number }>>(new Map())
  const now = performance.now()
  for (const s of steps) {
    const key = `${s.id}-${s.seq}`
    const t = timingsRef.current.get(key)
    if (!t) {
      timingsRef.current.set(key, { start: now, ms: undefined })
    } else if (s.status === 'done' && t.ms === undefined) {
      t.ms = now - t.start
    }
  }

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  return (
    <>
      {/* click-away backdrop — keeps the room visible but dismissible */}
      <div
        className="no-print anim-fade-in fixed inset-0 z-30 bg-pitch-950/40"
        onClick={onClose}
        aria-hidden
      />
      <aside className="no-print anim-drawer-in fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-pitch-700 bg-pitch-950/95 shadow-glow backdrop-blur">
        <header className="flex items-center justify-between border-b border-gold/40 px-4 py-3">
          <div>
            <h2 className="display-title text-sm text-gold">Judges panel</h2>
            <p className="font-mono text-[10px] text-ink-muted">
              raw tool trace · {steps.length} calls · lyzr / qdrant / enkrypt
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="kicker rounded border border-pitch-700 px-2 py-1 text-[10px] text-ink-muted transition-all duration-200 hover:border-hot hover:bg-hot/5 hover:text-hot active:scale-95"
          >
            Close ✕
          </button>
        </header>
        {/* monitor glass — scanline overlay wraps the scrolling trace */}
        <div className="scanlines min-h-0 flex-1">
          <div className="scroll-feed h-full overflow-y-auto">
            {steps.length === 0 ? (
              <div className="flex flex-col items-center gap-3 p-8 text-center">
                <span className="h-2 w-2 rounded-full bg-gold anim-pulse-dot" />
                <p className="font-mono text-[11px] text-ink-muted">
                  // no tool calls yet — the trace appears as the committee works
                </p>
              </div>
            ) : (
              steps.map((s) => (
                <StepRow
                  key={`${s.id}-${s.seq}`}
                  step={s}
                  timing={timingsRef.current.get(`${s.id}-${s.seq}`)?.ms}
                />
              ))
            )}
          </div>
        </div>
        <footer className="border-t border-pitch-700 px-4 py-2">
          <p className="font-mono text-[9px] uppercase tracking-widest text-ink-muted/60">
            every claim traced · nothing invented
          </p>
        </footer>
      </aside>
    </>
  )
}
