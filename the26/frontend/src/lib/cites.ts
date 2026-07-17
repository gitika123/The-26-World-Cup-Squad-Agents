/**
 * Citation marker helpers.
 * Argument text carries inline markers: [[cite:usa-0001.per90.goals=0.41]]
 * (CONTRACTS.md §3). The frontend renders each as a badge chip and
 * cross-checks the claimed value against the streamed player rows.
 */
import type { Claim, Player } from '../types'

export interface CiteInfo {
  raw: string // "usa-0001.per90.goals=0.41"
  playerId: string // "usa-0001"
  path: string // "per90.goals"
  value: string // "0.41"
}

export type TextSegment =
  | { kind: 'text'; text: string }
  | { kind: 'cite'; cite: CiteInfo }

const CITE_RE = /\[\[cite:([^\]=]+)=([^\]]+)\]\]/g

/** Split argument text into plain-text and cite-badge segments. */
export function segmentText(text: string): TextSegment[] {
  const segments: TextSegment[] = []
  let last = 0
  for (const m of text.matchAll(CITE_RE)) {
    if (m.index! > last) segments.push({ kind: 'text', text: text.slice(last, m.index) })
    const keyPath = m[1] // usa-0001.per90.goals
    const value = m[2]
    const [playerId, ...rest] = keyPath.split('.')
    segments.push({
      kind: 'cite',
      cite: { raw: `${keyPath}=${value}`, playerId, path: rest.join('.'), value },
    })
    last = m.index! + m[0].length
  }
  if (last < text.length) segments.push({ kind: 'text', text: text.slice(last) })
  return segments
}

/** Resolve a dotted path off a player object. */
export function resolveStat(player: Player | undefined, path: string): unknown {
  if (!player) return undefined
  return path
    .split('.')
    .reduce<unknown>((o, k) => (o != null && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), player)
}

/**
 * Verdict for one cite: server claims win if present; otherwise cross-check the
 * marker value against the streamed source row (mock-guardrails behaviour, §4).
 */
export function verifyCite(
  cite: CiteInfo,
  claims: Claim[] | undefined,
  players: Record<string, Player>,
): boolean {
  const fromServer = claims?.find((c) => c.cite === cite.raw)
  if (fromServer) return fromServer.verified
  const actual = resolveStat(players[cite.playerId], cite.path)
  if (actual === undefined) return false
  return String(actual) === cite.value
}

/** Human label for a cite path: "per90.goals" → "goals /90". */
export function citeLabel(cite: CiteInfo): string {
  const parts = cite.path.split('.')
  const stat = parts[parts.length - 1].replace(/_/g, ' ')
  if (parts[0] === 'per90') return `${stat} /90`
  if (parts[0] === 'percentiles') return `${stat} pct`
  return stat
}

/** Strip cite markers entirely (for plain-text contexts like print). */
export function stripCites(text: string): string {
  return text.replace(CITE_RE, '').replace(/\s{2,}/g, ' ')
}
