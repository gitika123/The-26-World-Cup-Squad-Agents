/**
 * Explorer API client — World Cup pool browsing endpoints (built in parallel
 * by the BACKEND agent; response shapes tolerated defensively so the UI shows
 * styled empty states instead of crashing on 404s or shape drift).
 *
 *   GET /api/explorer/facets                    → nations with pool counts
 *   GET /api/explorer/pool?nation=&pos_group=&sort=&limit=&offset=
 *   GET /api/explorer/player/{id}               → full player (incl. history)
 *   GET /api/explorer/similar/{id}?limit=8      → style-similar players
 */
import type { Player, PosGroup } from '../types'
import { fmtDec, fmtInt } from './format'

export interface FacetNation {
  nation: string
  count: number
}

export interface SortOption {
  id: string
  label: string
  /** short label for the hero stat on pool cards */
  stat: string
  get: (p: Player) => number
  fmt: (n: number) => string
  /** true → smallest first (age) */
  asc?: boolean
}

// Sort ids sent as ?sort= — sensible slugs; we ALSO re-sort client-side so the
// grid is correct even if the backend ignores or renames the param.
export const SORT_OPTIONS: SortOption[] = [
  { id: 'xg90', label: 'xG /90', stat: 'xG /90', get: (p) => p.per90.xg ?? 0, fmt: (n) => fmtDec(n, 2) },
  { id: 'goals90', label: 'Goals /90', stat: 'G /90', get: (p) => p.per90.goals ?? 0, fmt: (n) => fmtDec(n, 2) },
  { id: 'key_passes90', label: 'Key passes /90', stat: 'KP /90', get: (p) => p.per90.key_passes ?? 0, fmt: (n) => fmtDec(n, 2) },
  { id: 'tackles90', label: 'Tackles /90', stat: 'TKL /90', get: (p) => p.per90.tackles ?? 0, fmt: (n) => fmtDec(n, 2) },
  { id: 'minutes', label: 'Minutes', stat: 'MINS', get: (p) => p.minutes, fmt: fmtInt },
  { id: 'age', label: 'Age', stat: 'AGE', get: (p) => p.age, fmt: fmtInt, asc: true },
]

const TIMEOUT_MS = 6000

async function getJSON(url: string): Promise<unknown> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

function isPlayer(x: unknown): x is Player {
  return !!x && typeof x === 'object' && 'player_id' in x && 'name' in x
}

/** Pull a player array out of `[...]` / `{players|items|results: [...]}`. */
function playerList(data: unknown): Player[] {
  if (Array.isArray(data)) return data.filter(isPlayer)
  if (data && typeof data === 'object') {
    const o = data as Record<string, unknown>
    for (const key of ['players', 'items', 'results', 'pool']) {
      if (Array.isArray(o[key])) return (o[key] as unknown[]).filter(isPlayer)
    }
  }
  return []
}

export async function fetchFacets(): Promise<FacetNation[]> {
  const data = await getJSON('/api/explorer/facets')
  const rows: unknown = Array.isArray(data)
    ? data
    : data && typeof data === 'object'
      ? ((data as Record<string, unknown>).nations ?? (data as Record<string, unknown>).facets)
      : null
  if (Array.isArray(rows)) {
    return rows
      .map((r): FacetNation | null => {
        if (typeof r === 'string') return { nation: r, count: 0 }
        if (r && typeof r === 'object') {
          const o = r as Record<string, unknown>
          const nation = (o.nation ?? o.code ?? o.name) as string | undefined
          const count = Number(o.count ?? o.players ?? o.pool_size ?? 0)
          if (nation) return { nation, count: Number.isFinite(count) ? count : 0 }
        }
        return null
      })
      .filter((r): r is FacetNation => r !== null)
  }
  // `{ "USA": 70, "England": 70 }` map shape
  if (rows && typeof rows === 'object') {
    return Object.entries(rows as Record<string, unknown>).map(([nation, count]) => ({
      nation,
      count: Number(count) || 0,
    }))
  }
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const entries = Object.entries(data as Record<string, unknown>).filter(
      ([, v]) => typeof v === 'number',
    )
    if (entries.length) return entries.map(([nation, count]) => ({ nation, count: Number(count) }))
  }
  return []
}

export interface PoolPage {
  players: Player[]
  total: number | null
}

export async function fetchPool(params: {
  nation: string
  posGroup: PosGroup | 'ALL'
  sort: string
  limit: number
  offset: number
}): Promise<PoolPage> {
  const q = new URLSearchParams({
    nation: params.nation,
    sort: params.sort,
    limit: String(params.limit),
    offset: String(params.offset),
  })
  if (params.posGroup !== 'ALL') q.set('pos_group', params.posGroup)
  const data = await getJSON(`/api/explorer/pool?${q.toString()}`)
  const players = playerList(data)
  let total: number | null = null
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const t = (data as Record<string, unknown>).total
    if (typeof t === 'number') total = t
  }
  return { players, total }
}

export async function fetchPlayer(id: string): Promise<Player> {
  const data = await getJSON(`/api/explorer/player/${encodeURIComponent(id)}`)
  if (isPlayer(data)) return data
  if (data && typeof data === 'object') {
    const p = (data as Record<string, unknown>).player
    if (isPlayer(p)) return p
  }
  throw new Error('malformed player payload')
}

export async function fetchSimilar(id: string, limit = 8): Promise<Player[]> {
  const data = await getJSON(`/api/explorer/similar/${encodeURIComponent(id)}?limit=${limit}`)
  return playerList(data)
}
