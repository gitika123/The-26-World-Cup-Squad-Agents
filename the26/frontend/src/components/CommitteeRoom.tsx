/**
 * Committee Room — the money screen. Three zones:
 *   LEFT   26-slot squad board (matchday sheet, live flip-fills)
 *   CENTER live debate feed + verdict sheet
 *   RIGHT  Judges Panel drawer (collapsible)
 * Any screenshot of this must read "selection-committee room".
 *
 * DIRECTOR flow: before convening, the BriefPanel gates this screen — the
 * human sets opponent + identity (or skips with committee defaults). Replay
 * mode (?replay=1) bypasses the gate entirely so the autopilot never stalls.
 */
import { useState } from 'react'
import { useCommitteeStream } from '../hooks/useCommitteeStream'
import { useNations, FALLBACK_NATIONS } from '../hooks/useNations'
import type { SlotFill } from '../state/committeeReducer'
import { DEFAULT_BRIEF, type BriefParams } from '../types'
import TopBar from './TopBar'
import SquadBoard from './SquadBoard'
import DebateFeed from './DebateFeed'
import VerdictSheet from './VerdictSheet'
import JudgesPanel from './JudgesPanel'
import WhatIfModal from './WhatIfModal'
import BriefPanel from './BriefPanel'
import ChallengeModal from './ChallengeModal'
import DecisionReview from './DecisionReview'
import Flag from './Flag'

export default function CommitteeRoom({
  nation,
  forceReplay,
  onBack,
}: {
  nation: string
  forceReplay: boolean
  onBack: () => void
}) {
  // replay mode bypasses the brief gate with committee defaults
  const [brief, setBrief] = useState<BriefParams | null>(forceReplay ? DEFAULT_BRIEF : null)
  const {
    state,
    mode,
    ruleOut,
    whatifBusy,
    applyOverride,
    approveProposal,
    keepProposal,
    replaceProposal,
  } = useCommitteeStream(nation, forceReplay, brief)
  const { nations } = useNations()
  const [judgesOpen, setJudgesOpen] = useState(false)
  const [modal, setModal] = useState<{ slotId: string; fill: SlotFill } | null>(null)
  const [challenge, setChallenge] = useState<{ slotId: string; fill: SlotFill } | null>(null)

  const routed =
    nations.find((n) => n.code === nation) ??
    FALLBACK_NATIONS.find((n) => n.code === nation) ?? {
      code: nation,
      name: nation,
      flag: '🏳️',
      curated: false,
    }
  // the bundled replay is a recorded USA session — present it honestly
  const nationInfo = mode === 'replay' ? FALLBACK_NATIONS[0] : routed

  const opponentInfo = state.opponent
    ? (nations.find((n) => n.code === state.opponent) ??
       FALLBACK_NATIONS.find((n) => n.code === state.opponent) ?? {
        code: state.opponent,
        name: state.opponent,
        flag: '🏳️',
        curated: false,
      })
    : null

  const handleRuleOut = () => {
    if (!modal) return
    ruleOut(modal.slotId, modal.fill.player)
    setModal(null)
  }

  // ---- brief gate: the Sporting Director speaks before the committee does
  if (brief === null && !forceReplay) {
    return (
      <div className="flex min-h-screen flex-col">
        <TopBar
          nationName={routed.name}
          nationCode={routed.code}
          phase={null}
          mode={mode}
          judgesOpen={false}
          onToggleJudges={() => undefined}
          onBack={onBack}
        />
        <BriefPanel nation={nation} onConvene={setBrief} />
      </div>
    )
  }

  const takenIds = new Set(
    Object.values(state.slots)
      .filter((s) => !s.injured)
      .map((s) => s.player.player_id),
  )
  const pendingProposals = state.proposals.filter((proposal) => proposal.status === 'pending')
  const activeProposal = pendingProposals[0] ?? null
  const activeProposalPlayer = activeProposal ? state.players[activeProposal.playerId] : null
  const directorSignedOff =
    state.done && state.proposals.length >= 3 && pendingProposals.length === 0

  return (
    <div className="flex min-h-screen flex-col">
      <TopBar
        nationName={nationInfo.name}
        nationCode={nationInfo.code}
        phase={state.phase}
        mode={mode}
        judgesOpen={judgesOpen}
        onToggleJudges={() => setJudgesOpen((o) => !o)}
        onBack={onBack}
      />

      {/* fixture masthead — "USA vs BRAZIL — ROAD TO 2026" (opponent-aware) */}
      {opponentInfo && (
        <div
          data-demo="fixture-masthead"
          data-agent="director"
          className="anim-card-in flex items-center justify-center gap-3 border-b border-gold/30 bg-gradient-to-r from-transparent via-gold/[0.08] to-transparent px-6 py-2"
        >
          <Flag nation={nationInfo.code} size={22} rounded shadow />
          <span className="display-title text-[13px] tracking-wide text-ink">
            {nationInfo.name.toUpperCase()}
            <span className="mx-2 text-gold">vs</span>
            {opponentInfo.name.toUpperCase()}
          </span>
          <Flag nation={opponentInfo.code} size={22} rounded shadow />
          <span className="kicker ml-2 text-[9px] text-gold/80">Road to 2026 · counter-selection in effect</span>
        </div>
      )}

      {state.error && (
        <div className="no-print anim-card-in flex items-center gap-3 border-b border-hot/50 bg-gradient-to-r from-hot/[0.14] to-transparent px-6 py-2.5">
          <span className="kicker rounded-sm border border-hot px-1.5 py-0.5 text-[9px] text-hot">
            Session halted
          </span>
          <span className="font-mono text-[11px] uppercase tracking-wider text-hot">
            Committee interrupted — {state.error}
          </span>
          <span className="ml-auto hidden font-mono text-[10px] text-ink-muted md:block">
            add ?replay=1 to run the recorded session
          </span>
        </div>
      )}

      <main className="mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 gap-4 p-4 md:p-5 lg:grid-cols-[minmax(300px,380px)_1fr]">
        {/* LEFT — squad board */}
        <div className="lg:h-[calc(100vh-10rem)] lg:sticky lg:top-[7.5rem]">
          {mode === 'connecting' ? (
            <div className="panel flex h-full min-h-[300px] flex-col overflow-hidden">
              <header className="flex items-center justify-between border-b border-pitch-700 px-4 py-3">
                <div className="space-y-1.5">
                  <div className="skeleton h-3.5 w-28 rounded" />
                  <div className="skeleton h-2 w-40 rounded" />
                </div>
                <div className="skeleton h-6 w-12 rounded" />
              </header>
              <div className="flex-1 space-y-4 overflow-hidden p-3">
                {[3, 9, 8, 6].map((count, gi) => (
                  <div key={gi}>
                    <div className="skeleton mb-1.5 h-2.5 w-24 rounded" />
                    <div className="grid grid-cols-2 gap-1.5 xl:grid-cols-3">
                      {Array.from({ length: count }, (_, i) => (
                        <div
                          key={i}
                          className="skeleton h-[72px] rounded-md"
                          style={{ animationDelay: `${(gi * 4 + i) * 60}ms` }}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <footer className="flex items-center justify-center gap-2 border-t border-pitch-700 px-4 py-2.5">
                <span className="h-2 w-2 rounded-full bg-gold anim-pulse-dot" />
                <p className="kicker text-[10px] text-ink-muted">Reaching the federation…</p>
              </footer>
            </div>
          ) : (
            <SquadBoard
              slots={state.slots}
              pendingCount={pendingProposals.length}
              onSlotClick={(slotId, fill) => setModal({ slotId, fill })}
            />
          )}
        </div>

        {/* CENTER — debate feed + director review + verdict sheet */}
        <div className="min-w-0 lg:h-[calc(100vh-10rem)]">
          {activeProposal && activeProposalPlayer ? (
            <DecisionReview
              nation={nation}
              proposal={activeProposal}
              player={activeProposalPlayer}
              brief={state.brief}
              players={state.players}
              feed={state.feed}
              takenIds={takenIds}
              live={mode === 'live'}
              onApprove={approveProposal}
              onKeep={keepProposal}
              onReplace={replaceProposal}
            />
          ) : (
            <DebateFeed feed={state.feed} players={state.players} streaming={state.streaming}>
              {directorSignedOff && (
                <div className="anim-banner-in mb-4 border border-gold bg-gold/10 px-4 py-3 text-center shadow-glow-gold">
                  <div className="display-title text-base text-gold">Director sign-off · 26/26</div>
                  <div className="kicker mt-1 text-[9px] text-ink-muted">Committee proposes. The director decides.</div>
                </div>
              )}
              {directorSignedOff && (
                <VerdictSheet
                  minutes={state.minutes}
                  done={state.done}
                  slots={state.slots}
                  feed={state.feed}
                  players={state.players}
                  nationName={nationInfo.name}
                />
              )}
            </DebateFeed>
          )}
        </div>
      </main>

      {/* RIGHT — judges drawer */}
      <JudgesPanel steps={state.steps} open={judgesOpen} onClose={() => setJudgesOpen(false)} />

      {modal && (
        <WhatIfModal
          nation={nation}
          slotId={modal.slotId}
          fill={modal.fill}
          busy={whatifBusy}
          brief={state.brief}
          players={state.players}
          live={mode === 'live'}
          onRuleOut={handleRuleOut}
          onChallenge={() => {
            setChallenge(modal)
            setModal(null)
          }}
          onClose={() => setModal(null)}
        />
      )}

      {challenge && (
        <ChallengeModal
          nation={nation}
          slotId={challenge.slotId}
          fill={challenge.fill}
          brief={state.brief}
          players={state.players}
          takenIds={takenIds}
          live={mode === 'live'}
          onOverride={applyOverride}
          onClose={() => setChallenge(null)}
        />
      )}
    </div>
  )
}
