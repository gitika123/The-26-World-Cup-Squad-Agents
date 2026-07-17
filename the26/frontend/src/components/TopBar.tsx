/**
 * Committee Room top bar — nation identity, live phase indicator, replay
 * badge, Judges Panel toggle.
 */
import type { StreamMode } from '../hooks/useCommitteeStream'
import type { PhaseId } from '../types'
import Flag from './Flag'

const PHASE_LABELS: Record<PhaseId, string> = {
  convening: 'Convening',
  autopicks: 'Automatic selections',
  debate: 'Contested spots',
  verdict: 'Final verdict',
  whatif: 'Late call-up',
}

export default function TopBar({
  nationName,
  nationCode,
  phase,
  mode,
  judgesOpen,
  onToggleJudges,
  onBack,
}: {
  nationName: string
  nationCode: string
  phase: PhaseId | null
  mode: StreamMode
  judgesOpen: boolean
  onToggleJudges: () => void
  onBack: () => void
}) {
  return (
    <header className="no-print sticky top-12 z-30 border-b border-pitch-700 bg-pitch-950/90 backdrop-blur">
      <div className="flex items-center gap-4 px-4 py-2.5 md:px-6">
        <button
          type="button"
          onClick={onBack}
          title="Back to the federation picker"
          className="kicker rounded border border-pitch-700 px-2.5 py-1.5 text-[10px] text-ink-muted transition-all duration-200 hover:border-gold hover:bg-gold/5 hover:text-gold active:scale-[0.97]"
        >
          ← Nations
        </button>

        <div className="flex items-center gap-3">
          <span className="drop-shadow-[0_0_10px_rgba(201,162,39,0.35)]">
            <Flag nation={nationCode || nationName} size={36} rounded shadow />
          </span>
          <div className="leading-tight">
            <div className="display-title text-base text-ink md:text-lg">{nationName}</div>
            <div className="kicker text-[9px] text-gold">Selection committee · WC 2026</div>
          </div>
        </div>

        <div className="mx-2 hidden h-8 w-px bg-pitch-700 md:block" />

        {/* live phase indicator */}
        <div className="hidden items-center gap-2 md:flex">
          <span
            className={[
              'h-2 w-2 rounded-full',
              phase ? 'bg-gold anim-pulse-dot' : 'bg-pitch-500',
            ].join(' ')}
          />
          <span className="font-mono text-[11px] uppercase tracking-widest text-ink-muted">
            {phase ? PHASE_LABELS[phase] : mode === 'connecting' ? 'Connecting…' : 'Standby'}
          </span>
        </div>

        <div className="ml-auto flex items-center gap-2.5">
          {mode === 'replay' && (
            <span
              className="anim-badge-pop kicker inline-flex items-center gap-1.5 rounded-sm border border-gold/50 bg-gold/10 px-2 py-1 text-[9px] text-gold shadow-[0_0_12px_rgba(201,162,39,0.15)]"
              title="Backend unreachable or ?replay=1 — playing the recorded committee session"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-gold" aria-hidden />
              Replay mode
            </span>
          )}
          {mode === 'live' && (
            <span className="anim-badge-pop kicker inline-flex items-center gap-1.5 rounded-sm border border-agent-tactical/50 bg-agent-tactical/10 px-2 py-1 text-[9px] text-agent-tactical shadow-[0_0_12px_rgba(76,159,112,0.2)]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-agent-tactical" aria-hidden />
              Live
            </span>
          )}
          <button
            type="button"
            data-demo="judges-toggle"
            onClick={onToggleJudges}
            aria-pressed={judgesOpen}
            title="Raw tool trace — every Qdrant, Lyzr and Enkrypt call"
            className={[
              'kicker rounded border px-2.5 py-1.5 text-[10px] transition-all duration-200 active:scale-[0.97]',
              judgesOpen
                ? 'border-gold bg-gold/10 text-gold shadow-glow-gold'
                : 'border-pitch-700 text-ink-muted hover:border-gold hover:bg-gold/5 hover:text-gold',
            ].join(' ')}
          >
            ⚖ Judges panel
          </button>
        </div>
      </div>
    </header>
  )
}
