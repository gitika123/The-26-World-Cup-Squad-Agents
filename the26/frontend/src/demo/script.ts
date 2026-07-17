/**
 * The broadcast script — declarative beats consumed by DemoDirector.
 * Two acts inside ~2:00 at natural pace (≤2:30 worst case):
 *
 *   ACT I  — the committee replay (works fully offline)
 *   ACT II — the scout ("type anything") beat, gated on a /api/health probe
 *            so a dead backend silently skips it instead of stalling the show
 *
 * Every step is resilient by construction:
 *   - `waitFor` always carries a `timeout` and the director ADVANCES ANYWAY
 *     when it expires — the show can never stall.
 *   - `skipUnless` steps (e.g. the Enkrypt ⚠️ catch, the whole scout act)
 *     simply vanish from the runtime if their moment never materialises.
 *   - `action`s are DOM-level (querySelector + click) and no-op safely when a
 *     target is missing; long-running actions honour `ctx.cancelled` so a real
 *     ESC stops them mid-keystroke.
 */
import {
  amberBadge,
  backendUp,
  debateCardPresent,
  filledSlotButtons,
  isCommitteeRoute,
  judgesPanelOpen,
  judgesToggleButton,
  lateCallUpVisible,
  navigateHash,
  phaseLabelVisible,
  poll,
  pressEscape,
  probeBackendHealth,
  ruleOutButton,
  scoutInput,
  scoutPlayerCards,
  scoutQuerySubmitted,
  sleep,
  smoothScrollTo,
  submitScoutQuery,
  typeScoutQuery,
  whatIfDialogOpen,
} from './dom'

/** Passed to actions so long-running ones can bail the instant the run ends. */
export interface StepContext {
  cancelled: () => boolean
}

export interface DemoStep {
  id: string
  /** typewriter caption shown in the bottom letterbox bar */
  narration: string
  /** substrings of `narration` painted gold (sponsor names are always gold) */
  keywords: string[]
  /** poll this first — if it never passes, skip the step entirely */
  skipUnless?: { check: () => boolean; timeout: number }
  /** DOM-level action fired as the caption starts typing (never throws upward) */
  action?: (ctx: StepContext) => void
  /** advance condition — polled every 150ms */
  waitFor?: () => boolean
  /** ms budget for waitFor; on expiry the director advances anyway */
  timeout?: number
  /** ms to linger once waitFor settles (also floors to typewriter duration) */
  hold?: number
  /** fired right before moving on (e.g. close the drawer we opened) */
  cleanup?: () => void
  /** render the tri-lockup finale card during this step */
  finale?: boolean
}

/** committee route used by the show — guided brief preselects Spain */
const COMMITTEE_ROUTE = '/committee/Argentina?autopilot=1'

/** the scout brief, typed live, character by character */
const SCOUT_QUERY = 'Find the next Kanté — a destroyer who wins everything'

/**
 * ACT II opener: hop to #/scout, wait for the brief input, type like a human,
 * breathe, submit. Every await checks `ctx.cancelled` so ESC stops it cold
 * (DemoDirector then wipes the half-typed brief via clearScoutTypingTrace).
 */
async function runScoutAsk(ctx: StepContext): Promise<void> {
  navigateHash('/scout')
  const ready = await poll(() => scoutInput() !== null, 4000, ctx.cancelled)
  if (!ready || ctx.cancelled()) return
  await sleep(400) // let the hero settle before the first keystroke
  if (ctx.cancelled()) return
  const typed = await typeScoutQuery(SCOUT_QUERY, ctx.cancelled)
  if (!typed || ctx.cancelled()) return
  await sleep(450) // the human beat before hitting enter
  if (ctx.cancelled()) return
  submitScoutQuery()
}

export const DEMO_SCRIPT: DemoStep[] = [
  // ---------------------------------------------------------------- ACT I --
  {
    id: 'opening',
    narration: 'THE 26 — five AI scouts. one squad. every claim verified.',
    keywords: ['THE 26', 'five AI scouts', 'verified'],
    action: () => {
      probeBackendHealth() // settle the ACT II gate long before we need it
      navigateHash('/')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    hold: 2400,
  },
  {
    id: 'convene',
    narration: 'ARGENTINA convenes around MESSI — with SPAIN waiting across the pitch.',
    keywords: ['ARGENTINA', 'MESSI', 'SPAIN'],
    action: () => navigateHash(COMMITTEE_ROUTE),
    waitFor: () => isCommitteeRoute() && document.querySelector('main') !== null,
    timeout: 5000,
    hold: 1500,
  },
  {
    id: 'autopicks',
    narration: "Spain's threat is locked into the brief. Messi leads the response.",
    keywords: ["Spain's threat", 'Messi'],
    action: () => {
      document.querySelector<HTMLButtonElement>('[data-demo="brief-convene"]')?.click()
      smoothScrollTo(filledSlotButtons()[0] ?? document.querySelector('main'))
    },
    waitFor: () => filledSlotButtons().length >= 10,
    timeout: 25000,
    hold: 1300,
  },
  {
    id: 'debate',
    narration: 'Now they ARGUE. Five personas — one LYZR multi-agent orchestration.',
    keywords: ['ARGUE'],
    waitFor: () => phaseLabelVisible('Contested spots') || debateCardPresent(),
    timeout: 30000,
    hold: 8000, // let the argument cards stream while the caption sits
  },
  {
    id: 'guardrail',
    narration: "A scout stretched a stat — ENKRYPT stamped it BLOCKED, on screen, live.",
    keywords: ['BLOCKED', 'live'],
    // only tell this beat if a rejected-citation marker actually materialised
    skipUnless: { check: () => amberBadge() !== null, timeout: 6000 },
    action: () => smoothScrollTo(amberBadge()),
    hold: 4200,
  },
  {
    id: 'injury',
    narration: 'Injury strikes the squad.',
    keywords: ['Injury'],
    action: () => {
      const slots = filledSlotButtons()
      // aim deep in the sheet (MID/FWD) for drama; fall back to any filled slot
      const target = slots[Math.min(slots.length - 1, Math.floor(slots.length * 0.8))]
      if (!target) return
      smoothScrollTo(target)
      window.setTimeout(() => target.click(), 450)
    },
    waitFor: whatIfDialogOpen,
    timeout: 5000,
    hold: 1800,
  },
  {
    id: 'replacement',
    narration: 'QDRANT similarity serves the replacement in milliseconds.',
    keywords: ['milliseconds'],
    action: () => ruleOutButton()?.click(),
    waitFor: lateCallUpVisible,
    timeout: 16000,
    hold: 3200,
  },
  {
    id: 'judges',
    narration: 'Every LYZR run, QDRANT query, ENKRYPT verdict — on the record.',
    keywords: ['on the record'],
    action: () => judgesToggleButton()?.click(),
    waitFor: judgesPanelOpen,
    timeout: 4000,
    hold: 3800,
    cleanup: () => {
      if (judgesPanelOpen()) pressEscape()
    },
  },
  // --------------------------------------------------------------- ACT II --
  {
    id: 'scout-ask',
    narration:
      'Ask for any player in plain English — LYZR parses it, QDRANT finds it, every claim verified.',
    keywords: ['plain English', 'verified'],
    // health probe already resolved (fired at 'opening') — dead backend = silent skip
    skipUnless: { check: backendUp, timeout: 2000 },
    action: (ctx) => void runScoutAsk(ctx),
    waitFor: scoutQuerySubmitted,
    timeout: 16000, // covers navigation + ~4s of human typing + submit
    hold: 2400,
  },
  {
    id: 'scout-reveal',
    narration: 'Style-matched by QDRANT. Screened by ENKRYPT. Receipts on every number.',
    keywords: ['Receipts'],
    // needs a submitted brief — if the ask beat never landed, vanish fast
    skipUnless: { check: () => backendUp() && scoutQuerySubmitted(), timeout: 2500 },
    waitFor: () => scoutPlayerCards().length >= 1,
    timeout: 22000, // generous — cards deal in when the stream lands; advance anyway
    hold: 5200,
  },
  // --------------------------------------------------------------- FINALE --
  {
    id: 'finale',
    narration: 'A squad a federation can defend to the press.',
    keywords: ['defend to the press'],
    finale: true,
    hold: 7200,
  },
]

// ---------- caption segmentation (gold keyword highlights) --------------------

export interface CaptionSegment {
  text: string
  gold: boolean
}

/** sponsor names glow gold in EVERY caption, no per-step opt-in needed */
const ALWAYS_GOLD = ['LYZR', 'QDRANT', 'ENKRYPT AI', 'ENKRYPT']

/** Split a narration line into plain / gold segments by keyword occurrence. */
export function segmentNarration(narration: string, keywords: string[]): CaptionSegment[] {
  const allKeywords = [...keywords, ...ALWAYS_GOLD]
  if (allKeywords.length === 0 || narration.length === 0) {
    return [{ text: narration, gold: false }]
  }
  const lower = narration.toLowerCase()
  const marks: boolean[] = new Array(narration.length).fill(false)
  for (const kw of allKeywords) {
    const needle = kw.toLowerCase()
    if (!needle) continue
    let from = 0
    for (;;) {
      const ix = lower.indexOf(needle, from)
      if (ix === -1) break
      for (let i = ix; i < ix + needle.length; i++) marks[i] = true
      from = ix + needle.length
    }
  }
  const segments: CaptionSegment[] = []
  let buf = narration[0]
  let gold = marks[0]
  for (let i = 1; i < narration.length; i++) {
    if (marks[i] === gold) {
      buf += narration[i]
    } else {
      segments.push({ text: buf, gold })
      buf = narration[i]
      gold = marks[i]
    }
  }
  segments.push({ text: buf, gold })
  return segments
}
