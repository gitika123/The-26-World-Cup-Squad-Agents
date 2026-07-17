/**
 * Verdict Sheet — the three-act finale of the committee session.
 *
 *   ACT 1  RosterReveal   broadcast squad announcement (in-flow takeover on
 *                         the final `done`; auto-plays once per session)
 *   ACT 2  FormationPitch official federation-style squad graphic — vertical
 *                         pitch with the starting XI + bench rail
 *   ACT 3  ShareCard      1080x1350 PNG squad graphic download
 *
 * Below the pitch: the committee minutes (typed on live during streaming),
 * the full 26 list, the director's-overrides record and the dissent
 * appendix. The `.verdict-print` hooks are preserved: print = pitch + list.
 */
import { useCallback, useMemo, useState } from 'react'
import type { FeedItem, SlotFill } from '../state/committeeReducer'
import { SQUAD_SHAPE, slotIds } from '../state/committeeReducer'
import type { Player } from '../types'
import CiteText from './CiteText'
import Flag from './Flag'
import PlayerPhoto from './PlayerPhoto'
import { agentMeta } from '../lib/agents'
import RosterReveal from './reveal/RosterReveal'
import FormationPitch from './reveal/FormationPitch'
import ShareCard from './reveal/ShareCard'
import { deriveLineup, readDirectorExtras, type DirectorOverride } from './reveal/formation'

function FinalGrid({ slots }: { slots: Record<string, SlotFill> }) {
  let shirt = 0
  return (
    <div className="mt-6 grid gap-4 sm:grid-cols-2">
      {SQUAD_SHAPE.map(({ group, count }) => (
        <div key={group}>
          <div className="kicker mb-2 flex items-center gap-2 text-[10px] text-gold">
            {group}
            <span className="h-px flex-1 bg-gold/30" />
          </div>
          <ol className="space-y-1">
            {slotIds(group, count).map((id) => {
              const fill = slots[id]
              shirt += 1
              return (
                <li key={id} className="flex items-center gap-2 border-b border-dotted border-pitch-700/70 pb-1">
                  <span className="w-6 shrink-0 text-right font-mono text-[10px] text-gold/80">{shirt}</span>
                  {fill && !fill.injured ? (
                    <>
                      <PlayerPhoto
                        name={fill.player.name}
                        playerId={fill.player.player_id}
                        club={fill.player.club}
                        size={24}
                      />
                      <span
                        title={`${fill.player.name} — ${fill.player.club}`}
                        className="truncate font-heading text-[13px] font-bold uppercase tracking-wide text-ink"
                      >
                        {fill.player.name}
                      </span>
                      <span className="ml-auto shrink-0 font-mono text-[9.5px] uppercase text-ink-muted">
                        {fill.player.club}
                      </span>
                      {fill.lateCallUp && (
                        <span className="kicker shrink-0 rounded-sm bg-hot/20 px-1 text-[8px] text-hot">late</span>
                      )}
                    </>
                  ) : (
                    <>
                      <span className="inline-block h-6 w-6 shrink-0 rounded-full border border-dashed border-pitch-500/50" aria-hidden />
                      <span className="font-mono text-[11px] text-ink-muted/50">— pending —</span>
                    </>
                  )}
                </li>
              )
            })}
          </ol>
        </div>
      ))}
    </div>
  )
}

/** "DIRECTOR'S OVERRIDES — dissent recorded" — the human-in-the-loop record. */
function OverridesSection({
  overrides,
  players,
}: {
  overrides: DirectorOverride[]
  players: Record<string, Player>
}) {
  const nameOf = (id: string) => players[id]?.name ?? id
  return (
    <>
      <div className="gold-rule mt-8" />
      <h3 className="display-title mt-5 text-center text-lg text-hot">
        Director&rsquo;s overrides — dissent recorded
      </h3>
      <div className="mx-auto mt-4 max-w-2xl space-y-3">
        {overrides.map((o, i) => (
          <div key={`${o.spot}-${i}`} className="border-l-2 border-hot/70 bg-hot/[0.05] px-4 py-3">
            <div className="kicker mb-1 flex items-center gap-2 text-[9px] text-hot">
              <span className="rounded-sm bg-hot px-1.5 py-0.5 text-[8px] text-pitch-950">Director&rsquo;s call</span>
              {o.spot}
            </div>
            <p className="text-[12.5px] text-ink/85">
              <span className="font-heading font-bold uppercase tracking-wide">{nameOf(o.in)}</span>
              <span className="text-ink-muted"> installed over </span>
              <span className="font-heading font-bold uppercase tracking-wide text-ink-muted line-through">
                {nameOf(o.out)}
              </span>
              <span className="text-ink-muted"> · the committee&rsquo;s objection stands on the record.</span>
            </p>
            {o.case && (
              <p className="mt-1 text-[12px] italic text-ink/70">
                <CiteText text={o.case} players={players} />
              </p>
            )}
          </div>
        ))}
      </div>
    </>
  )
}

export default function VerdictSheet({
  minutes,
  done,
  slots,
  feed,
  players,
  nationName,
  state,
  opponent: opponentProp,
  overrides: overridesProp,
}: {
  minutes: string
  done: boolean
  slots: Record<string, SlotFill>
  feed: FeedItem[]
  players: Record<string, Player>
  nationName: string
  /** optional full committee state — `{brief, opponent, overrides}` are read
      defensively when a parallel workstream adds them (may never arrive) */
  state?: unknown
  opponent?: string
  overrides?: DirectorOverride[]
}) {
  const [revealPlaying, setRevealPlaying] = useState(false)
  const onPlayingChange = useCallback((p: boolean) => setRevealPlaying(p), [])

  const extras = useMemo(() => readDirectorExtras(state), [state])
  const opponent = opponentProp ?? extras.opponent
  const overrides = overridesProp && overridesProp.length > 0 ? overridesProp : extras.overrides
  const overridePlayerIds = useMemo(() => new Set(overrides.map((o) => o.in)), [overrides])

  const lineup = useMemo(() => deriveLineup(slots), [slots])

  if (!minutes && !done) return null
  const dissents = feed.filter((f): f is Extract<FeedItem, { kind: 'dissent' }> => f.kind === 'dissent')
  const paragraphs = minutes.split('\n\n')

  return (
    <section className="verdict-print anim-card-in relative mt-6 border-2 border-gold/70 bg-pitch-900 p-1 shadow-glow-gold">
      <div className="border border-gold/30 px-5 py-6 md:px-8">
        {/* ACT 1 — the broadcast announcement takeover (once per session) */}
        {done && (
          <RosterReveal
            slots={slots}
            nationName={nationName}
            opponent={opponent}
            overridePlayerIds={overridePlayerIds}
            onPlayingChange={onPlayingChange}
          />
        )}

        {!revealPlaying && (
          <>
            {/* masthead */}
            <header className="text-center">
              <div className="kicker text-[9px] text-gold/80">
                Official matchday programme · committee record
              </div>
              <h2 className="display-title gold-foil mt-2 text-3xl md:text-4xl">
                {done ? `The 26 — ${nationName}` : 'The Verdict'}
              </h2>
              <div className="mt-2 flex items-center justify-center gap-2">
                <Flag nation={nationName} size={22} rounded shadow />
                <span className="font-heading text-xs font-bold uppercase tracking-broad text-ink-muted">
                  {opponent
                    ? `vs ${opponent} · Road to 2026`
                    : `${nationName} · The 26 · World Cup 2026`}
                </span>
                {opponent && <Flag nation={opponent} size={22} rounded shadow />}
              </div>
              <div className="gold-rule mt-4" />
            </header>

            {/* ACT 2 — the formation pitch, hero of the sheet */}
            {done && lineup.starters.length > 0 && (
              <FormationPitch lineup={lineup} overrideSpotsByPlayer={overridePlayerIds} />
            )}

            {/* minutes, typed on live during streaming */}
            {minutes && (
              <div className="mx-auto mt-6 max-w-2xl font-heading text-[13.5px] leading-relaxed text-ink/90">
                {done && (
                  <div className="kicker mb-3 flex items-center gap-2 text-[9px] text-gold/80">
                    Committee minutes
                    <span className="h-px flex-1 bg-gold/25" />
                  </div>
                )}
                {paragraphs.map((p, i) => (
                  <p key={i} className="mb-3">
                    <CiteText text={p} players={players} />
                    {!done && i === paragraphs.length - 1 && <span className="typing-cursor" />}
                  </p>
                ))}
              </div>
            )}

            {done && (
              <>
                <div className="gold-rule mt-2" />
                <h3 className="display-title mt-5 text-center text-lg text-gold">The final twenty-six</h3>
                <FinalGrid slots={slots} />

                {overrides.length > 0 && <OverridesSection overrides={overrides} players={players} />}

                {dissents.length > 0 && (
                  <>
                    <div className="gold-rule mt-8" />
                    <h3 className="display-title mt-5 text-center text-lg text-hot">
                      Appendix — dissents on record
                    </h3>
                    <div className="mx-auto mt-4 max-w-2xl space-y-3">
                      {dissents.map((d) => {
                        const forP = players[d.ev.for_player_id]
                        return (
                          <blockquote key={d.key} className="border-l-2 border-hot/70 bg-hot/[0.05] px-4 py-3">
                            <div className="kicker mb-1 text-[9px] text-hot">
                              {agentMeta(d.ev.agent).name} · {d.ev.spot}
                              {forP ? ` · for ${forP.name}` : ''}
                            </div>
                            <p className="text-[12.5px] italic text-ink/85">
                              <CiteText text={d.ev.text} players={players} />
                            </p>
                          </blockquote>
                        )
                      })}
                    </div>
                  </>
                )}

                {/* ACT 3 — share card + print */}
                <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-gold/30 pt-4">
                  <div className="font-mono text-[9px] uppercase tracking-widest text-ink-muted">
                    signed · the gaffer, chair · claims verified by guardrails
                  </div>
                  <div className="flex items-center gap-2">
                    {lineup.starters.length > 0 && (
                      <ShareCard lineup={lineup} nationName={nationName} opponent={opponent} />
                    )}
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="no-print kicker rounded border border-gold/60 px-3 py-1.5 text-[10px] text-gold transition-all duration-200 hover:bg-gold hover:text-pitch-950 active:scale-[0.97]"
                    >
                      ⎙ Share / print sheet
                    </button>
                  </div>
                </footer>
              </>
            )}
          </>
        )}
      </div>
    </section>
  )
}
