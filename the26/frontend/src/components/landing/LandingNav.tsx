/**
 * LandingNav — fixed transparent navbar for the monochrome landing page.
 * Concentric-circles logo, smooth-scroll anchor links, liquid-glass socials.
 */
import { runGuidedDemo } from './GuidedDemoPrompt'

const LINKS: Array<{ label: string; target: string }> = [
  { label: 'How it works', target: 'how' },
  { label: 'Nations', target: 'nations' },
]

function scrollTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
}

export default function LandingNav() {
  return (
    <header className="fixed inset-x-0 top-0 z-50 flex items-center px-8 py-4 md:px-28">
      {/* readability scrim — keeps nav text crisp over the bright video frames */}
      <span
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-24 bg-gradient-to-b from-black/70 via-black/25 to-transparent"
        aria-hidden
      />
      {/* logo */}
      <button
        type="button"
        onClick={() => scrollTo('home')}
        className="flex items-center gap-2.5"
        title="The 26 — home"
      >
        <span className="grid h-7 w-7 place-items-center rounded-full border-2 border-white/60">
          <span className="h-3 w-3 rounded-full border border-white/60" />
        </span>
        <span className="font-bold">The 26</span>
      </button>

      {/* anchor links */}
      <nav className="ml-10 hidden items-center gap-3 text-sm md:flex">
        {LINKS.map((l, i) => (
          <span key={l.target} className="flex items-center gap-3">
            {i > 0 && <span className="text-white/25">•</span>}
            <a
              href={`#${l.target}`}
              onClick={(e) => {
                e.preventDefault()
                scrollTo(l.target)
              }}
              className="text-white/65 transition hover:text-white"
            >
              {l.label}
            </a>
          </span>
        ))}
      </nav>

      {/* quiet demo entry — the hero and nations banner carry the loud CTAs */}
      <button
        type="button"
        onClick={runGuidedDemo}
        className="ml-auto font-heading text-[10px] font-bold uppercase tracking-broad text-white/65 transition hover:text-gold"
      >
        ▶ Guided demo
      </button>
    </header>
  )
}
