/**
 * DemoDirector — the cinematic two-act autopilot ("SHOWTIME" layer, ~2:00).
 *
 * Renders a gold "▶ RUN THE DEMO" button into `#demo-slot` (TopBar) via
 * createPortal — with a MutationObserver + fixed fallback host when the slot
 * hasn't landed yet — and, while running, a broadcast-title-sequence overlay:
 *
 *   · letterboxed vignette bars sliding in top + bottom
 *   · typewriter narration in the display font with gold keyword highlights
 *     (sponsor names LYZR / QDRANT / ENKRYPT glow gold in every caption)
 *   · a progress constellation (one dot per script step)
 *   · soft camera-pan feel (scroll easing driven by the script's actions)
 *   · ACT II: the scout beat — a brief typed live, character by character
 *     (health-gated: silently skipped when the backend is down)
 *   · tri-lockup finale card — LYZR · QDRANT · ENKRYPT AI + Track 4 lockup
 *
 * Resilience contract: every waitFor advances on timeout; ESC or ✕ exits
 * cleanly (closing any modal/drawer the show opened and wiping a half-typed
 * scout brief); the autopilot can never hard-fail or trap the user.
 * Auto-starts when the URL carries `autopilot=1`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { demoBus } from '../lib/demoBus'
import { DEMO_SCRIPT, segmentNarration, type DemoStep } from '../demo/script'
import { clearScoutTypingTrace, poll, pressEscape, sleep } from '../demo/dom'
import { usePortalTarget, type FallbackSpec } from '../demo/usePortalTarget'
import { DIRECTOR_CSS } from '../demo/styles'

const TYPE_MS_PER_CHAR = 26

// if the integrator's <div id="demo-slot" /> isn't mounted, float the button
const DEMO_SLOT_FALLBACK: FallbackSpec = {
  id: 'demo-slot-fallback',
  style: { position: 'fixed', top: '70px', right: '16px', zIndex: '45' },
}

type ShowPhase = 'idle' | 'running' | 'exiting'

interface CurrentStep {
  step: DemoStep
  index: number
}

function hasAutopilotFlag(): boolean {
  const hashQuery = window.location.hash.split('?')[1] ?? ''
  return (
    new URLSearchParams(window.location.search).get('autopilot') === '1' ||
    new URLSearchParams(hashQuery).get('autopilot') === '1'
  )
}

// ---------- typewriter caption -------------------------------------------------

function TypeCaption({ text, keywords }: { text: string; keywords: string[] }) {
  const [shown, setShown] = useState(0)
  useEffect(() => {
    setShown(0)
    const iv = window.setInterval(() => {
      setShown((n) => {
        if (n >= text.length) {
          window.clearInterval(iv)
          return n
        }
        return n + 1
      })
    }, TYPE_MS_PER_CHAR)
    return () => window.clearInterval(iv)
  }, [text])

  const segments = useMemo(() => segmentNarration(text, keywords), [text, keywords])
  let budget = shown
  return (
    <p className="display-title px-6 text-center text-lg leading-snug text-ink md:text-2xl">
      {segments.map((seg, i) => {
        const take = Math.max(0, Math.min(seg.text.length, budget))
        budget -= take
        return (
          <span
            key={i}
            className={seg.gold ? 'text-gold drop-shadow-[0_0_14px_rgba(201,162,39,0.45)]' : ''}
          >
            {seg.text.slice(0, take)}
          </span>
        )
      })}
      {shown < text.length && <span className="typing-cursor" aria-hidden />}
    </p>
  )
}

// ---------- progress constellation ---------------------------------------------

function Constellation({ activeIndex }: { activeIndex: number }) {
  return (
    <div className="flex items-center justify-center gap-0" aria-hidden>
      {DEMO_SCRIPT.map((step, i) => (
        <span key={step.id} className="flex items-center">
          {i > 0 && (
            <span
              className={[
                'h-px w-4 md:w-6',
                i <= activeIndex ? 'bg-gold/70' : 'bg-pitch-500/60',
              ].join(' ')}
            />
          )}
          <span
            className={[
              'h-1.5 w-1.5 rounded-full transition-all duration-300',
              i < activeIndex
                ? 'bg-gold'
                : i === activeIndex
                  ? 'd26-dot-active scale-125 bg-gold'
                  : 'bg-pitch-500',
            ].join(' ')}
          />
        </span>
      ))}
    </div>
  )
}

// ---------- finale card ---------------------------------------------------------

function FinaleCard() {
  return (
    <div className="pointer-events-none fixed inset-0 z-[64] flex items-center justify-center p-6">
      <div className="d26-finale w-full max-w-xl border-2 border-gold bg-pitch-950/90 px-8 py-9 text-center shadow-glow-gold backdrop-blur-md">
        <div className="border border-gold/30 px-6 py-7">
          <div className="kicker text-[10px] text-ink-muted">The 26 · powered by</div>
          <div className="d26-lockup-sheen display-title mt-3 text-2xl leading-tight md:text-4xl">
            LYZR · QDRANT · ENKRYPT AI
          </div>
          <div className="gold-rule mx-auto mt-5 w-2/3" />
          <p className="mt-5 font-heading text-[13px] uppercase tracking-broad text-ink/90">
            A squad a federation can defend to the press.
          </p>
          <div className="mt-4 flex items-center justify-center gap-4 font-mono text-[9px] uppercase tracking-widest text-ink-muted">
            <span>orchestration</span>
            <span className="text-gold">·</span>
            <span>vector memory</span>
            <span className="text-gold">·</span>
            <span>guardrails</span>
          </div>
          <div className="mt-5 border-t border-pitch-700/60 pt-3 font-mono text-[8px] uppercase tracking-[0.3em] text-ink-muted/70">
            Track 4 — Sports Business &amp; Operations
          </div>
        </div>
      </div>
    </div>
  )
}

// ---------- director -------------------------------------------------------------

export default function DemoDirector() {
  const slot = usePortalTarget('demo-slot', DEMO_SLOT_FALLBACK)
  const [phase, setPhase] = useState<ShowPhase>('idle')
  const [current, setCurrent] = useState<CurrentStep | null>(null)

  const genRef = useRef(0)
  const phaseRef = useRef<ShowPhase>('idle')
  phaseRef.current = phase

  const exitRun = useCallback((reason: 'finished' | 'user' | 'error') => {
    genRef.current++ // cancel the running loop
    // restore whatever the show left open (modal / judges drawer close on Escape)
    pressEscape()
    window.setTimeout(pressEscape, 120)
    // ESC mid-scout-typing: wipe the half-typed brief (a submitted search stays)
    clearScoutTypingTrace()
    setCurrent(null)
    setPhase('exiting')
    window.setTimeout(() => setPhase('idle'), 560)
    demoBus.emit('demo:stop', { reason })
  }, [])

  const runScript = useCallback(
    async (autopilot: boolean) => {
      if (phaseRef.current !== 'idle') return
      const gen = ++genRef.current
      const cancelled = () => gen !== genRef.current
      setPhase('running')
      demoBus.emit('demo:start', { autopilot })

      const html = document.documentElement
      const prevScrollBehavior = html.style.scrollBehavior
      html.style.scrollBehavior = 'smooth' // soft camera-pan feel for every hop

      try {
        for (let i = 0; i < DEMO_SCRIPT.length; i++) {
          if (cancelled()) return
          const step = DEMO_SCRIPT[i]

          if (step.skipUnless) {
            const met = await poll(step.skipUnless.check, step.skipUnless.timeout, cancelled)
            if (cancelled()) return
            if (!met) continue // this beat never materialised — skip silently
          }

          setCurrent({ step, index: i })
          demoBus.emit('demo:step', {
            index: i,
            total: DEMO_SCRIPT.length,
            id: step.id,
            narration: step.narration,
          })

          const startedAt = Date.now()
          try {
            step.action?.({ cancelled })
          } catch {
            /* an action can never sink the show */
          }
          if (step.waitFor) {
            await poll(step.waitFor, step.timeout ?? 8000, cancelled)
            if (cancelled()) return
          }
          // linger: the requested hold, floored so the caption finishes typing
          const minMs = step.narration.length * TYPE_MS_PER_CHAR + 700
          const elapsed = Date.now() - startedAt
          await sleep(Math.max(step.hold ?? 1200, minMs - elapsed))
          if (cancelled()) return
          try {
            step.cleanup?.()
          } catch {
            /* ditto */
          }
        }
      } finally {
        html.style.scrollBehavior = prevScrollBehavior
      }
      if (!cancelled()) exitRun('finished')
    },
    [exitRun],
  )

  // auto-start when the URL carries &autopilot=1 (search or hash query)
  const autoStartedRef = useRef(false)
  useEffect(() => {
    if (autoStartedRef.current || !hasAutopilotFlag()) return
    autoStartedRef.current = true
    const t = window.setTimeout(() => void runScript(true), 900)
    return () => window.clearTimeout(t)
  }, [runScript])

  // a REAL user Escape exits the show (synthetic cleanup presses are isTrusted=false)
  useEffect(() => {
    if (phase !== 'running') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && e.isTrusted) exitRun('user')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase, exitRun])

  const running = phase === 'running'
  const out = phase === 'exiting' ? ' d26-out' : ''

  const button = slot
    ? createPortal(
        running ? (
          <button
            type="button"
            onClick={() => exitRun('user')}
            className="kicker rounded border border-hot/60 bg-hot/10 px-2.5 py-1.5 text-[10px] text-hot transition-all duration-200 hover:bg-hot hover:text-pitch-950 active:scale-[0.97]"
          >
            ■ Stop demo
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void runScript(false)}
            disabled={phase === 'exiting'}
            className="kicker rounded border border-gold bg-gold/10 px-3 py-1.5 text-[10px] text-gold shadow-glow-gold transition-all duration-200 hover:bg-gold hover:text-pitch-950 active:scale-[0.97]"
          >
            ▶ Guided demo
          </button>
        ),
        slot,
      )
    : null

  const overlay =
    phase !== 'idle'
      ? createPortal(
          <div aria-live="polite">
            <style>{DIRECTOR_CSS}</style>

            {/* soft vignette over the whole stage */}
            <div className={`d26-vignette pointer-events-none fixed inset-0 z-[58]${out}`} />

            {/* top letterbox bar */}
            <div
              className={`d26-bar-top pointer-events-none fixed inset-x-0 top-0 z-[60] flex h-14 items-center justify-between bg-gradient-to-b from-black via-black/95 to-black/80 px-5 shadow-[0_10px_40px_rgba(0,0,0,0.6)]${out}`}
            >
              <div className="flex items-center gap-3">
                <span className="h-2 w-2 rounded-full bg-hot anim-pulse-dot" aria-hidden />
                <span className="kicker text-[10px] text-ink-muted">
                  The 26 · <span className="text-gold">Argentina vs Spain</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => exitRun('user')}
                className="kicker pointer-events-auto rounded border border-pitch-700 px-2.5 py-1 text-[10px] text-ink-muted transition-all duration-200 hover:border-hot hover:bg-hot/10 hover:text-hot active:scale-95"
              >
                ✕ Exit · esc
              </button>
            </div>

            {/* bottom letterbox bar — constellation + narration */}
            <div
              className={`d26-bar-bottom pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex h-28 flex-col items-center justify-center gap-3 bg-gradient-to-t from-black via-black/95 to-black/80 shadow-[0_-10px_40px_rgba(0,0,0,0.6)]${out}`}
            >
              <Constellation activeIndex={current?.index ?? -1} />
              {running && current && !current.step.finale && (
                <TypeCaption
                  key={current.step.id}
                  text={current.step.narration}
                  keywords={current.step.keywords}
                />
              )}
              {running && current?.step.finale && (
                <p className="kicker text-[10px] text-ink-muted">The 26 · fin</p>
              )}
            </div>

            {/* tri-lockup finale card */}
            {running && current?.step.finale && <FinaleCard />}
          </div>,
          document.body,
        )
      : null

  return (
    <>
      {button}
      {overlay}
    </>
  )
}
