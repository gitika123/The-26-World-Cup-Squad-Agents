/**
 * usePortalTarget — resolve a portal host by element id, resiliently.
 *
 * The integrator (parallel FRONTEND agent) is adding `<div id="demo-slot" />`
 * (TopBar) and `<div id="sponsor-slot" />` (App root). Those may not exist yet
 * — or may unmount on route changes (TopBar only renders in the Committee
 * Room). This hook:
 *
 *   1. adopts `#<slotId>` the moment it exists (MutationObserver on body),
 *   2. after a short grace period, creates a styled fallback host on
 *      `document.body` so the SHOWTIME layer works with ZERO integration,
 *   3. swaps back to the real slot whenever it (re)appears, and cleans the
 *      fallback host up on unmount.
 *
 * Pass a module-constant `fallback` spec (stable reference) to avoid effect churn.
 */
import { useEffect, useState } from 'react'

export interface FallbackSpec {
  /** id given to the auto-created host (also guards against duplicates) */
  id: string
  /** inline styles applied to the fallback host (e.g. fixed positioning) */
  style?: Partial<CSSStyleDeclaration>
}

const FALLBACK_GRACE_MS = 900

export function usePortalTarget(slotId: string, fallback?: FallbackSpec): HTMLElement | null {
  const [target, setTarget] = useState<HTMLElement | null>(null)

  useEffect(() => {
    let fallbackHost: HTMLElement | null = null
    let fallbackReady = false

    const ensureFallbackHost = (): HTMLElement | null => {
      if (!fallback) return null
      if (!fallbackHost) {
        const existing = document.getElementById(fallback.id)
        fallbackHost = existing ?? document.createElement('div')
        fallbackHost.id = fallback.id
        if (fallback.style) Object.assign(fallbackHost.style, fallback.style)
      }
      if (!fallbackHost.isConnected) document.body.appendChild(fallbackHost)
      return fallbackHost
    }

    const sync = () => {
      const slot = document.getElementById(slotId)
      if (slot && slot.isConnected) {
        // real slot wins — park the fallback host
        if (fallbackHost?.isConnected && fallbackHost !== slot) fallbackHost.remove()
        setTarget(slot)
        return
      }
      if (fallbackReady) {
        setTarget(ensureFallbackHost())
        return
      }
      setTarget(null)
    }

    sync()
    const observer = new MutationObserver(sync)
    observer.observe(document.body, { childList: true, subtree: true })
    // belt & braces: a slow retry in case a mutation batch is ever missed
    const retry = window.setInterval(sync, 2000)
    const grace = window.setTimeout(() => {
      fallbackReady = true
      sync()
    }, FALLBACK_GRACE_MS)

    return () => {
      observer.disconnect()
      window.clearInterval(retry)
      window.clearTimeout(grace)
      fallbackHost?.remove()
    }
  }, [slotId, fallback])

  return target
}
