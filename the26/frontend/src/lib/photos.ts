/**
 * Player photo lookup — three tiers, never a broken image:
 *   1. bundled /public/players/{player_id}.jpg (prefetched by
 *      scripts/fetch_assets.mjs, listed in /players/manifest.json)
 *   2. live Wikipedia pageimages thumbnail (client-side, CORS via origin=*,
 *      redirects followed, disambiguation pages rejected), cached in
 *      localStorage as name → url | 'none'
 *   3. null → <PlayerPhoto> renders a themed initials avatar.
 */
import { useEffect, useState } from 'react'

export type PhotoStatus = 'loading' | 'ready' | 'none'

export interface PlayerPhoto {
  /** Image URL (local bundle or Wikipedia thumb), or null when unavailable. */
  url: string | null
  status: PhotoStatus
}

const CACHE_PREFIX = 'the26:photo:'
const NONE = 'none'
const THUMB_SIZE = 256

// ---- bundled manifest (/players/manifest.json) --------------------------------

let manifestPromise: Promise<Set<string>> | null = null

/** ids with a bundled /players/{id}.jpg — empty set when manifest missing. */
function loadManifest(): Promise<Set<string>> {
  if (!manifestPromise) {
    manifestPromise = fetch('/players/manifest.json')
      .then((r) => (r.ok ? r.json() : []))
      .then((ids: unknown) => new Set(Array.isArray(ids) ? (ids as string[]) : []))
      .catch(() => new Set<string>())
  }
  return manifestPromise
}

// ---- localStorage cache -------------------------------------------------------

function cacheGet(name: string): string | null {
  try {
    return localStorage.getItem(CACHE_PREFIX + name)
  } catch {
    return null
  }
}

function cacheSet(name: string, value: string): void {
  try {
    localStorage.setItem(CACHE_PREFIX + name, value)
  } catch {
    /* storage full / private mode — silently skip */
  }
}

// ---- Wikipedia pageimages -----------------------------------------------------

interface WikiPage {
  missing?: boolean
  pageprops?: { disambiguation?: string }
  thumbnail?: { source?: string }
}

async function queryWikiThumb(title: string): Promise<string | null> {
  const url =
    'https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2' +
    '&redirects=1&prop=pageimages%7Cpageprops&piprop=thumbnail' +
    `&pithumbsize=${THUMB_SIZE}&origin=*&titles=${encodeURIComponent(title)}`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`wiki HTTP ${res.status}`) // 429 etc — not definitive
  const data: unknown = await res.json()
  const pages =
    (data as { query?: { pages?: WikiPage[] } })?.query?.pages ?? []
  const page = pages[0]
  if (!page || page.missing) return null
  // reject disambiguation pages — their thumb is never the player
  if (page.pageprops && 'disambiguation' in page.pageprops) return null
  return page.thumbnail?.source ?? null
}

/**
 * Try the plain name, then the "(footballer)" disambiguated title.
 * `definitive: false` on network errors / rate limits so a transient failure
 * is never cached as a permanent 'none'.
 */
async function findWikiPhoto(
  name: string,
): Promise<{ url: string | null; definitive: boolean }> {
  try {
    const url =
      (await queryWikiThumb(name)) ??
      (await queryWikiThumb(`${name} (footballer)`))
    return { url, definitive: true }
  } catch {
    return { url: null, definitive: false } // offline / 429 — initials avatar
  }
}

// ---- public hook ---------------------------------------------------------------

/**
 * `usePlayerPhoto('Christian Pulisic', 'usa-0042')` → `{ url, status }`.
 * Resolution order: bundled jpg → cached lookup → live Wikipedia → none.
 */
export function usePlayerPhoto(name: string, playerId: string): PlayerPhoto {
  const [photo, setPhoto] = useState<PlayerPhoto>({ url: null, status: 'loading' })

  useEffect(() => {
    let alive = true
    setPhoto({ url: null, status: 'loading' })

    async function resolve(): Promise<void> {
      // 1. bundled asset
      const bundled = await loadManifest()
      if (!alive) return
      if (playerId && bundled.has(playerId)) {
        setPhoto({ url: `/players/${playerId}.jpg`, status: 'ready' })
        return
      }

      // 2. cached result
      const cached = cacheGet(name)
      if (cached) {
        setPhoto(
          cached === NONE
            ? { url: null, status: 'none' }
            : { url: cached, status: 'ready' },
        )
        return
      }

      // 3. live Wikipedia lookup
      const { url, definitive } = await findWikiPhoto(name)
      if (!alive) return
      if (definitive) cacheSet(name, url ?? NONE)
      setPhoto(url ? { url, status: 'ready' } : { url: null, status: 'none' })
    }

    void resolve()
    return () => {
      alive = false
    }
  }, [name, playerId])

  return photo
}

// ---- initials-avatar helpers (used by <PlayerPhoto>) ---------------------------

/** "Christian Pulisic" → "CP"; single names → first two letters. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

/** Agent-palette ring colors — deterministic per player name. */
const RING_COLORS = ['#C9A227', '#4C9F70', '#58A6FF', '#D2A8FF', '#E4572E']

export function ringColor(name: string): string {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  return RING_COLORS[h % RING_COLORS.length]
}
