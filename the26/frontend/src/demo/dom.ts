/**
 * DOM-level utilities for the SHOWTIME layer.
 *
 * The demo layer may NOT edit any existing component, so it drives the app the
 * way a human would: querySelector + .click(). Every selector below prefers a
 * `data-*` hook (requested from the integrator in INTEGRATION.md) and falls
 * back to a heuristic that works against the components as they exist today —
 * so the autopilot works even before the integrator lands the attributes.
 */
import { AGENTS } from '../lib/agents'
import type { AgentId } from '../types'
import type { SpeakKind } from '../lib/demoBus'

// ---------- timing -----------------------------------------------------------

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => window.setTimeout(resolve, ms))

/**
 * Poll `check` until it returns true, the timeout expires, or `cancelled()`
 * flips. Never throws — a failing check just counts as "not yet".
 */
export async function poll(
  check: () => boolean,
  timeoutMs: number,
  cancelled?: () => boolean,
  intervalMs = 150,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    if (cancelled?.()) return false
    let ok = false
    try {
      ok = check()
    } catch {
      ok = false
    }
    if (ok) return true
    if (Date.now() >= deadline) return false
    await sleep(intervalMs)
  }
}

// ---------- navigation & input -----------------------------------------------

/** Hash-navigate exactly like App.tsx's `navigate` (which we may not import-couple to UI). */
export function navigateHash(to: string): void {
  window.location.hash = to
}

export function isCommitteeRoute(): boolean {
  return /^#?\/committee\//.test(window.location.hash.replace(/^#/, '#'))
}

export function isScoutRoute(): boolean {
  const path = (window.location.hash.replace(/^#/, '') || '/').split('?')[0]
  return /^\/scout\/?$/.test(path)
}

/**
 * Synthetic Escape on `window` — closes WhatIfModal / JudgesPanel (they listen
 * on window keydown). `isTrusted` is false on synthetic events, which is how
 * DemoDirector distinguishes its own cleanup presses from a real user ESC.
 */
export function pressEscape(): void {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
}

export function smoothScrollTo(el: Element | null): void {
  try {
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  } catch {
    /* older engines: ignore */
  }
}

// ---------- selectors (data-attr first, resilient fallback second) -----------

function findButtonByText(needle: string): HTMLElement | null {
  const lower = needle.toLowerCase()
  for (const b of Array.from(document.querySelectorAll<HTMLElement>('button'))) {
    if ((b.textContent ?? '').toLowerCase().includes(lower)) return b
  }
  return null
}

/** Every filled (clickable) squad-board slot, in DOM order GK→DEF→MID→FWD. */
export function filledSlotButtons(): HTMLElement[] {
  const tagged = Array.from(
    document.querySelectorAll<HTMLElement>('[data-demo="squad-slot-filled"]'),
  )
  if (tagged.length > 0) return tagged
  // fallback: SquadBoard sets title="<name> — open injury what-if" on clickable slots
  return Array.from(document.querySelectorAll<HTMLElement>('button[title*="open injury what-if"]'))
}

/** The hot "⚕ Rule out (injury)" button inside the open WhatIfModal. */
export function ruleOutButton(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('[data-demo="rule-out"]') ?? findButtonByText('rule out')
  )
}

/** The "⚖ Judges panel" toggle in the TopBar. */
export function judgesToggleButton(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('[data-demo="judges-toggle"]') ??
    findButtonByText('judges panel')
  )
}

/** True while the injury what-if dialog is open. */
export function whatIfDialogOpen(): boolean {
  return document.querySelector('[role="dialog"]') !== null
}

/** True while the Judges Panel drawer is open. */
export function judgesPanelOpen(): boolean {
  for (const el of Array.from(document.querySelectorAll('aside h2'))) {
    if (/judges panel/i.test(el.textContent ?? '')) return true
  }
  return false
}

/** A rejected-citation marker (Enkrypt catch) somewhere in the feed — the
 * always-visible "✕ BLOCKED" line under the claim, else any legacy amber chip. */
export function amberBadge(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('[data-demo="cite-blocked"]') ??
    document.querySelector<HTMLElement>('.text-amber')
  )
}

/** A "Late call-up" tag — proof the what-if replacement landed on the board. */
export function lateCallUpVisible(): boolean {
  for (const el of Array.from(document.querySelectorAll('span'))) {
    if (/late call-up/i.test(el.textContent ?? '')) return true
  }
  return false
}

/** TopBar's static phase label — reliable phase detection without app coupling. */
export function phaseLabelVisible(label: string): boolean {
  return (document.body.textContent ?? '').includes(label)
}

// ---------- backend health (scout act gate) -----------------------------------

let healthState: 'unknown' | 'up' | 'down' = 'unknown'
let healthProbedAt = 0
const HEALTH_CACHE_MS = 30_000

/**
 * Fire-and-forget probe of /api/health, cached for ~30s. Called at showtime
 * start so the answer is already settled by the time the scout act's
 * `skipUnless` polls `backendUp()` — offline, the scout beats vanish silently
 * and the committee replay beats carry the show.
 */
export function probeBackendHealth(timeoutMs = 2500): void {
  const now = Date.now()
  if (now - healthProbedAt < HEALTH_CACHE_MS) return
  healthProbedAt = now
  const ctrl = new AbortController()
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs)
  fetch('/api/health', { headers: { Accept: 'application/json' }, signal: ctrl.signal })
    .then((res) => {
      healthState = res.ok ? 'up' : 'down'
    })
    .catch(() => {
      healthState = 'down'
    })
    .finally(() => window.clearTimeout(timer))
}

/** Self-priming: polling this also (re)starts the probe when the cache is stale. */
export function backendUp(): boolean {
  probeBackendHealth()
  return healthState === 'up'
}

// ---------- scout screen (human-style typing) ----------------------------------

/** The scout free-text brief input (data-demo hook first — see DEMO-NEEDS.md). */
export function scoutInput(): HTMLInputElement | null {
  return (
    document.querySelector<HTMLInputElement>('input[data-demo="scout-input"]') ??
    document.querySelector<HTMLInputElement>('input[aria-label="Describe the player you need"]') ??
    document.querySelector<HTMLInputElement>('input.scout-input') ??
    (isScoutRoute() ? document.querySelector<HTMLInputElement>('form input') : null)
  )
}

/** The "Run scouts ↵" submit button next to the brief input. */
export function scoutSubmitButton(): HTMLElement | null {
  const tagged = document.querySelector<HTMLElement>('[data-demo="scout-submit"]')
  if (tagged) return tagged
  const form = scoutInput()?.closest('form')
  return (
    form?.querySelector<HTMLElement>('button[type="submit"]') ?? findButtonByText('run scouts')
  )
}

/**
 * Set a React-controlled input's value so React actually sees it: go through
 * the native value setter (bypassing React's own descriptor) then dispatch a
 * bubbling `input` event for the root listener.
 */
export function setInputValueReactively(el: HTMLInputElement, value: string): void {
  const desc = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')
  if (desc?.set) desc.set.call(el, value)
  else el.value = value
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

/** True from the first demo-typed character until submit (or trace wipe). */
let scoutTypingLive = false

/**
 * Type `text` into the scout input character-by-character at a human cadence
 * (jitter + longer beats after punctuation). Resolves true when the full text
 * landed, false when cancelled or the input vanished mid-word.
 */
export async function typeScoutQuery(text: string, cancelled?: () => boolean): Promise<boolean> {
  const el = scoutInput()
  if (!el) return false
  scoutTypingLive = true
  try {
    el.focus()
  } catch {
    /* focus can fail in odd embed contexts — typing still works */
  }
  setInputValueReactively(el, '')
  for (let i = 1; i <= text.length; i++) {
    if (cancelled?.()) return false
    const live = scoutInput()
    if (!live) return false
    setInputValueReactively(live, text.slice(0, i))
    const ch = text[i - 1]
    const beat = /[—,.!?]/.test(ch) ? 120 : ch === ' ' ? 24 : 0
    await sleep(26 + Math.random() * 26 + beat)
  }
  return true
}

/** Submit the typed brief — click the button if enabled, else submit the form. */
export function submitScoutQuery(): void {
  scoutTypingLive = false
  const btn = scoutSubmitButton()
  if (btn instanceof HTMLButtonElement && !btn.disabled) {
    btn.click()
    return
  }
  const form = scoutInput()?.closest('form')
  if (!form) return
  try {
    form.requestSubmit()
  } catch {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  }
}

/**
 * ESC hygiene: wipe a half-typed demo brief so the user never inherits a
 * partial query. No-ops if the demo wasn't mid-typing (a submitted search is
 * legitimate app state and stays).
 */
export function clearScoutTypingTrace(): void {
  if (!scoutTypingLive) return
  scoutTypingLive = false
  const el = scoutInput()
  if (el) setInputValueReactively(el, '')
}

/** True once a scout brief is actually running (pipeline chips on screen). */
export function scoutQuerySubmitted(): boolean {
  return (
    document.querySelector('[data-demo="scout-pipeline"]') !== null ||
    phaseLabelVisible('Lyzr parse') ||
    phaseLabelVisible('Scouting…')
  )
}

/** Scout result cards that have dealt in so far. */
export function scoutPlayerCards(): HTMLElement[] {
  const tagged = Array.from(
    document.querySelectorAll<HTMLElement>('[data-demo="scout-player-card"]'),
  )
  if (tagged.length > 0) return tagged
  // fallback: ScoutPlayerCard is the only article using the deal-in animation
  return Array.from(document.querySelectorAll<HTMLElement>('article.anim-deal-in'))
}

// ---------- debate-card agent inference ---------------------------------------

function hexToRgb(hex: string): string {
  const h = hex.replace('#', '')
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  return `rgb(${r}, ${g}, ${b})`
}

const COLOR_TO_AGENT: Array<[string, AgentId]> = Object.values(AGENTS).flatMap((meta) => [
  [meta.color.toLowerCase(), meta.id] as [string, AgentId],
  [hexToRgb(meta.color), meta.id] as [string, AgentId],
])

/**
 * Given a freshly-mounted debate card element, work out which persona spoke.
 * Priority: explicit `data-agent` attribute (see INTEGRATION.md) → dissent
 * stamp text → gold pick card → the agent-colored border-left inline style.
 */
export function inferAgentFromCard(el: HTMLElement): { agent: AgentId; kind: SpeakKind } | null {
  const attr = el.getAttribute('data-agent')
  if (attr && Object.prototype.hasOwnProperty.call(AGENTS, attr)) {
    const agent = attr as AgentId
    const text = el.textContent ?? ''
    const kind: SpeakKind = /dissent recorded/i.test(text)
      ? 'dissent'
      : /committee ruling/i.test(text)
        ? 'pick'
        : 'argument'
    return { agent, kind }
  }
  const text = el.textContent ?? ''
  if (/dissent recorded/i.test(text)) return { agent: 'advocate', kind: 'dissent' }
  if (/committee ruling/i.test(text)) return { agent: 'gaffer', kind: 'pick' }
  const borderLeft = (el.style.borderLeft || '').toLowerCase()
  if (borderLeft) {
    for (const [color, agent] of COLOR_TO_AGENT) {
      if (borderLeft.includes(color)) return { agent, kind: 'argument' }
    }
  }
  // gaffer argument cards drop the colored border and glow gold instead
  if (el.className.includes('anim-gavel')) return { agent: 'gaffer', kind: 'argument' }
  return null
}

/** At least one debate card (argument/dissent/pick) exists in the feed. */
export function debateCardPresent(): boolean {
  return Array.from(document.querySelectorAll<HTMLElement>('article')).some(
    (el) => inferAgentFromCard(el) !== null,
  )
}
