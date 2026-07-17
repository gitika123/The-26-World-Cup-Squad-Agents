/**
 * VoiceControls — fixed bottom-left war-room dock (committee routes only).
 *
 * "🔊 VOICE THE DEBATE" gold pill arms the Deepgram Aura-2 pipeline: every new
 * argument / dissent / ruling card is spoken in its persona's voice (see
 * src/lib/voice.ts). Skip and mute buttons manage the sequential queue.
 * Hides gracefully when /api/voice/health reports Deepgram is unconfigured.
 *
 * Self-mounted by importing src/lib/voice.ts — zero shared-file edits needed.
 */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { agentMeta } from '../lib/agents'
import type { AgentId } from '../types'
import { claimSingleton, isCommitteeRoute, releaseSingleton, voice } from '../lib/voice'

const AURA_VOICES: Array<{ id: AgentId; voice: string }> = [
  { id: 'gaffer', voice: 'Draco' },
  { id: 'tactical', voice: 'Thalia' },
  { id: 'analyst', voice: 'Athena' },
  { id: 'durability', voice: 'Orion' },
  { id: 'advocate', voice: 'Hermes' },
]

const VOICE_CSS = `
@keyframes v26-wave { 0%, 100% { transform: scaleY(.25); } 50% { transform: scaleY(1); } }
.v26-wave span {
  display: inline-block;
  width: 3px;
  height: 10px;
  border-radius: 2px;
  transform-origin: center;
  animation: v26-wave .8s ease-in-out infinite;
}
.v26-wave span:nth-child(2) { animation-delay: .12s; }
.v26-wave span:nth-child(3) { animation-delay: .24s; }
.v26-wave span:nth-child(4) { animation-delay: .36s; }
`

function useHash(): string {
  const [hash, setHash] = useState(() => window.location.hash)
  useEffect(() => {
    const onHash = () => setHash(window.location.hash)
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  return hash
}

export default function VoiceControls() {
  const [primary, setPrimary] = useState(false)
  useEffect(() => {
    if (!claimSingleton('voice-controls')) return
    setPrimary(true)
    return () => releaseSingleton('voice-controls')
  }, [])

  const hash = useHash()
  const snap = useSyncExternalStore(voice.subscribe, voice.getSnapshot)

  if (!primary) return null
  if (!isCommitteeRoute(hash)) return null
  if (snap.available !== true) return null // unconfigured / still checking → hide

  const speakingMeta = snap.speaking ? agentMeta(snap.speaking) : null

  return (
    <div className="no-print fixed bottom-4 left-4 z-[35]">
      <style>{VOICE_CSS}</style>
      <div className="anim-card-in flex items-center gap-2 rounded-full border border-pitch-700 bg-pitch-950/85 py-1.5 pl-1.5 pr-4 shadow-card backdrop-blur-md">
        {/* gold pill toggle */}
        <button
          type="button"
          onClick={() => voice.toggle()}
          aria-pressed={snap.enabled}
          title={snap.enabled ? 'Silence the committee' : 'Hear the committee argue (Deepgram Aura-2)'}
          className={[
            'kicker flex items-center gap-2 rounded-full border px-3.5 py-2 text-[10px] transition-all duration-200 active:scale-[0.97]',
            snap.enabled
              ? 'border-gold bg-gold text-pitch-950 shadow-glow-gold'
              : 'border-gold/70 bg-gold/10 text-gold hover:bg-gold/20',
          ].join(' ')}
        >
          Voice the debate
        </button>

        <div className="flex items-center -space-x-1" aria-label="Five Deepgram Aura committee voices">
          {AURA_VOICES.map(({ id, voice: voiceName }) => {
            const meta = agentMeta(id)
            return (
              <span
                key={id}
                title={`${meta.name} — Aura ${voiceName}`}
                className="flex h-7 w-7 items-center justify-center rounded-full border-2 bg-pitch-900 font-mono text-[7px] font-bold"
                style={{ borderColor: meta.color, color: meta.color }}
              >
                {meta.initials}
              </span>
            )
          })}
        </div>

        {snap.enabled && (
          <>
            {/* status: who has the floor */}
            <div className="flex min-w-[92px] items-center gap-2 px-1">
              {speakingMeta ? (
                <>
                  <span className="v26-wave flex items-end gap-[2px]" aria-hidden>
                    <span style={{ background: speakingMeta.color }} />
                    <span style={{ background: speakingMeta.color }} />
                    <span style={{ background: speakingMeta.color }} />
                    <span style={{ background: speakingMeta.color }} />
                  </span>
                  <span
                    className="max-w-[110px] truncate font-mono text-[9px] uppercase tracking-widest"
                    style={{ color: speakingMeta.color }}
                  >
                    {speakingMeta.name}
                  </span>
                </>
              ) : (
                <span className="font-mono text-[9px] uppercase tracking-widest text-ink-muted">
                  {snap.queued > 0 ? `${snap.queued} queued` : 'floor open'}
                </span>
              )}
            </div>

            {/* skip current line */}
            <button
              type="button"
              onClick={() => voice.skip()}
              title="Skip this line"
              className="rounded-full border border-pitch-500 px-2 py-1.5 font-mono text-[10px] text-ink-muted transition-colors duration-150 hover:border-gold hover:text-gold"
            >
              Skip
            </button>

            {/* mute: stop + drop queue */}
            <button
              type="button"
              onClick={() => voice.mute()}
              title="Mute — stop and clear the queue"
              className="rounded-full border border-pitch-500 px-2 py-1.5 font-mono text-[10px] text-ink-muted transition-colors duration-150 hover:border-hot hover:text-hot"
            >
              Mute
            </button>
          </>
        )}
      </div>
      <p className="mt-1 pl-3 font-mono text-[8px] uppercase tracking-widest text-ink-muted/70">
        Deepgram Aura
      </p>
    </div>
  )
}
