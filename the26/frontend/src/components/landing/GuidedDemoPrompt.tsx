import { useEffect, useState } from 'react'
import { navigate } from '../../App'

const SESSION_KEY = 'the26-guided-demo-prompt-seen'

export function runGuidedDemo() {
  // Argentina vs Spain: opponent is picked automatically (BriefPanel reads
  // guided=1 and preselects Spain) — the director drives everything else.
  navigate('/committee/Argentina?guided=1')
}

export default function GuidedDemoPrompt() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (sessionStorage.getItem(SESSION_KEY)) return
    const timer = window.setTimeout(() => {
      sessionStorage.setItem(SESSION_KEY, '1')
      setOpen(true)
    }, 15_000)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (!open) return
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', dismiss)
    return () => window.removeEventListener('keydown', dismiss)
  }, [open])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="guided-demo-title"
      className="fixed inset-0 z-[70] grid place-items-center bg-pitch-950/90 p-6 backdrop-blur-md"
    >
      <div className="w-full max-w-lg border border-gold/50 bg-pitch-900 p-8 text-center shadow-glow-gold md:p-11">
        <p className="kicker text-[10px] text-gold">SEE THE COMMITTEE IN MOTION</p>
        <h2 id="guided-demo-title" className="display-title mt-4 text-3xl text-ink md:text-4xl">
          Your 90-second briefing
        </h2>
        <p className="mt-4 text-sm text-ink-muted">90 seconds · no setup</p>
        <button
          type="button"
          onClick={runGuidedDemo}
          className="mt-8 w-full border border-gold bg-gold px-6 py-4 font-heading text-sm font-bold uppercase tracking-broad text-pitch-950 shadow-glow-gold transition hover:bg-gold-soft"
        >
          ▶ RUN GUIDED DEMO
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="mt-5 text-sm text-ink-muted transition hover:text-ink"
        >
          Not now
        </button>
      </div>
    </div>
  )
}
