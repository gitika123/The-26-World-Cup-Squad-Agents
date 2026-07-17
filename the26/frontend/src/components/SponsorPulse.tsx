/**
 * SponsorPulse — bottom-right collapsible glass widget proving the sponsor
 * stack is doing real work. Polls `/api/sponsors/stats` every 3s and shows
 * three brand rows with mono counters that flash on increment:
 *
 *   LYZR       agent calls
 *   QDRANT     searches + recommends
 *   ENKRYPT    checks (+ flagged)
 *
 * Portals into `#sponsor-slot` (App root) when the integrator lands it, with a
 * self-created fallback host otherwise. Hides gracefully (renders nothing, and
 * backs polling off to 15s) when the endpoint 404s or the backend is offline.
 */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePortalTarget, type FallbackSpec } from '../demo/usePortalTarget'
import { SPONSOR_CSS } from '../demo/styles'

const POLL_MS = 3000
const BACKOFF_MS = 15000

const SPONSOR_SLOT_FALLBACK: FallbackSpec = { id: 'sponsor-slot-fallback' }

interface SponsorStats {
  lyzrCalls: number
  qdrantSearches: number
  qdrantRecommends: number
  enkryptChecks: number
  enkryptBlocked: number
  enkryptVerified: number
}

// ---------- permissive stats parsing -------------------------------------------

function dig(obj: unknown, path: string): number | null {
  let cur: unknown = obj
  for (const key of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return null
    cur = (cur as Record<string, unknown>)[key]
  }
  return typeof cur === 'number' && Number.isFinite(cur) ? cur : null
}

function firstNum(obj: unknown, paths: string[]): number {
  for (const p of paths) {
    const v = dig(obj, p)
    if (v !== null) return v
  }
  return 0
}

/** Accepts nested ({lyzr:{agent_calls}}) or flat (lyzr_agent_calls) shapes. */
function parseStats(body: unknown): SponsorStats {
  return {
    lyzrCalls: firstNum(body, ['lyzr.agent_calls', 'lyzr.calls', 'lyzr_agent_calls', 'lyzr_calls', 'agent_calls']),
    qdrantSearches: firstNum(body, ['qdrant.searches', 'qdrant.search', 'qdrant_searches', 'searches']),
    qdrantRecommends: firstNum(body, ['qdrant.recommends', 'qdrant.recommend', 'qdrant_recommends', 'recommends']),
    enkryptChecks: firstNum(body, ['enkrypt.input_checks', 'enkrypt.checks', 'enkrypt.check', 'enkrypt_checks', 'guardrails.checks', 'checks']),
    enkryptBlocked: firstNum(body, ['enkrypt.inputs_blocked', 'enkrypt.blocked', 'enkrypt_blocked', 'guardrails.blocked']),
    enkryptVerified: firstNum(body, ['enkrypt.claims_verified', 'enkrypt.verified', 'enkrypt_claims_verified']),
  }
}

// ---------- flash-increment counter --------------------------------------------

function Counter({ value, color }: { value: number; color: string }) {
  const prevRef = useRef(value)
  const [flash, setFlash] = useState(0)
  useEffect(() => {
    if (value > prevRef.current) setFlash((f) => f + 1)
    prevRef.current = value
  }, [value])
  return (
    <span
      key={flash} // remount on increment → the flash animation replays
      className={['font-mono text-sm font-bold tabular-nums', flash > 0 ? 'd26-flash' : ''].join(' ')}
      style={{ color }}
    >
      {value.toLocaleString()}
    </span>
  )
}

// ---------- widget ---------------------------------------------------------------

const BRAND = {
  lyzr: '#C9A227', // gold — orchestration (matches JudgesPanel lyzr.run)
  qdrant: '#58A6FF', // analyst blue — vector search
  enkrypt: '#D2A8FF', // violet — guardrails
}

export default function SponsorPulse() {
  const target = usePortalTarget('sponsor-slot', SPONSOR_SLOT_FALLBACK)
  const [stats, setStats] = useState<SponsorStats | null>(null)
  const [available, setAvailable] = useState(false)
  const [collapsed, setCollapsed] = useState(false)

  useEffect(() => {
    let disposed = false
    let timer = 0

    const tick = async () => {
      let delay = POLL_MS
      try {
        const res = await fetch('/api/sponsors/stats', { headers: { Accept: 'application/json' } })
        if (res.ok) {
          const body: unknown = await res.json()
          if (!disposed) {
            setStats(parseStats(body))
            setAvailable(true)
          }
        } else {
          // 404 (endpoint not shipped) or 5xx — hide and back off
          if (!disposed) setAvailable(false)
          delay = BACKOFF_MS
        }
      } catch {
        if (!disposed) setAvailable(false)
        delay = BACKOFF_MS
      }
      if (!disposed) timer = window.setTimeout(() => void tick(), delay)
    }

    void tick()
    return () => {
      disposed = true
      window.clearTimeout(timer)
    }
  }, [])

  if (!target || !available || !stats) return null

  const rows: Array<{
    brand: string
    sub: string
    color: string
    value: number
    extra?: Array<{ text: string; hot?: boolean }>
  }> = [
    { brand: 'LYZR', sub: 'agent calls', color: BRAND.lyzr, value: stats.lyzrCalls },
    {
      brand: 'QDRANT',
      sub: 'searches + recommends',
      color: BRAND.qdrant,
      value: stats.qdrantSearches + stats.qdrantRecommends,
    },
    {
      brand: 'ENKRYPT',
      sub: 'input checks',
      color: BRAND.enkrypt,
      value: stats.enkryptChecks,
      extra: [
        { text: `${stats.enkryptBlocked} blocked`, hot: stats.enkryptBlocked > 0 },
        { text: `${stats.enkryptVerified} claims verified` },
      ],
    },
  ]

  return createPortal(
    <div className="no-print fixed bottom-4 right-4 z-[36]">
      <style>{SPONSOR_CSS}</style>
      {collapsed ? (
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          title="Sponsor pulse — live stack telemetry"
          className="anim-badge-pop flex items-center gap-2 rounded-full border border-pitch-700 bg-pitch-950/80 px-3 py-2 shadow-card backdrop-blur-md transition-all duration-200 hover:border-gold hover:shadow-glow-gold"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-gold anim-pulse-dot" aria-hidden />
          <span className="kicker text-[9px] text-gold">Stack live</span>
        </button>
      ) : (
        <div className="anim-card-in w-60 overflow-hidden rounded-lg border border-pitch-700 bg-pitch-950/80 shadow-card backdrop-blur-md">
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            className="flex w-full items-center justify-between border-b border-pitch-700/70 px-3 py-2 text-left transition-colors duration-150 hover:bg-pitch-900/60"
            aria-expanded
          >
            <span className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-gold anim-pulse-dot" aria-hidden />
              <span className="kicker text-[9px] text-gold">Sponsor pulse</span>
            </span>
            <span className="font-mono text-[10px] text-ink-muted" aria-hidden>
              —
            </span>
          </button>
          <div className="divide-y divide-pitch-700/50">
            {rows.map((row) => (
              <div key={row.brand} className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="min-w-0 leading-tight">
                  <div
                    className="font-heading text-[10px] font-bold uppercase tracking-widest"
                    style={{ color: row.color }}
                  >
                    {row.brand}
                  </div>
                  <div className="font-mono text-[8.5px] uppercase tracking-wider text-ink-muted">
                    {row.sub}
                  </div>
                  {/* extras on their own line — never truncated */}
                  {row.extra && (
                    <div className="mt-0.5 font-mono text-[8.5px] uppercase tracking-wider">
                      {row.extra.map((part, i) => (
                        <span key={part.text} className={part.hot ? 'text-hot' : 'text-ink-muted'}>
                          {i > 0 && ' · '}
                          {part.text}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <Counter value={row.value} color={row.color} />
              </div>
            ))}
          </div>
          <div className="border-t border-pitch-700/70 px-3 py-1.5">
            <p className="font-mono text-[8px] uppercase tracking-widest text-ink-muted/70">
              live telemetry · /api/sponsors/stats
            </p>
          </div>
        </div>
      )}
    </div>,
    target,
  )
}
