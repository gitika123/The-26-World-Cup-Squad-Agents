/**
 * Formation engine for the final-roster finale.
 *
 * Derives a STARTING XI + bench-of-15 from the sealed 26-slot squad:
 *   - headline form score = mean of a player's three best percentiles
 *     (same metric the squad board shows, so the XI never contradicts it)
 *   - 4-3-3 vs 4-4-2 heuristic: if the third-best forward is roughly as
 *     strong as the fourth-best midfielder, the committee plays a front
 *     three; otherwise the extra body goes into midfield.
 *   - pitch coordinates are percentages on a VERTICAL pitch, attacking up.
 */
import type { SlotFill } from '../../state/committeeReducer'
import type { Player } from '../../types'

export type Formation = '4-3-3' | '4-4-2'
export type Group = 'GK' | 'DEF' | 'MID' | 'FWD'

export interface Starter {
  player: Player
  /** spot was won in debate (not an auto-pick) */
  debated: boolean
  group: Group
  /** percentage coordinates on a vertical pitch (0-100, attack = up) */
  x: number
  y: number
}

export interface BenchEntry {
  player: Player
  debated: boolean
  group: Group
}

export interface Lineup {
  formation: Formation
  starters: Starter[]
  bench: BenchEntry[]
}

/** Headline form score — mean of the player's three best percentiles. */
export function formScore(p: Player): number {
  const vals = Object.values(p.percentiles ?? {}).sort((a, b) => b - a).slice(0, 3)
  if (vals.length === 0) return 0
  return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)
}

/** "Christian Pulisic" → "Pulisic"; single names pass through. */
export function surname(name: string): string {
  const parts = name.trim().split(/\s+/)
  return parts.length > 1 ? parts.slice(1).join(' ') : name
}

/** Vertical-pitch coordinates per formation (percent of pitch box). */
const COORDS: Record<Formation, Record<Group, Array<[number, number]>>> = {
  '4-3-3': {
    GK: [[50, 91]],
    DEF: [[15, 72], [38, 77], [62, 77], [85, 72]],
    MID: [[28, 53], [50, 60], [72, 53]],
    FWD: [[20, 30], [50, 23], [80, 30]],
  },
  '4-4-2': {
    GK: [[50, 91]],
    DEF: [[15, 72], [38, 77], [62, 77], [85, 72]],
    MID: [[14, 49], [38, 56], [62, 56], [86, 49]],
    FWD: [[37, 28], [63, 28]],
  },
}

const GROUP_ORDER: Group[] = ['GK', 'DEF', 'MID', 'FWD']

/**
 * Derive the starting XI + bench from the sealed slots.
 * Tolerates partial squads (renders whatever exists) — never throws.
 */
export function deriveLineup(slots: Record<string, SlotFill>): Lineup {
  const groups: Record<Group, Array<{ player: Player; debated: boolean }>> = {
    GK: [], DEF: [], MID: [], FWD: [],
  }
  for (const [slotId, fill] of Object.entries(slots)) {
    if (!fill || fill.injured) continue
    const g = slotId.split('-')[0] as Group
    if (groups[g]) groups[g].push({ player: fill.player, debated: !fill.auto })
  }
  for (const g of GROUP_ORDER) {
    groups[g].sort((a, b) => formScore(b.player) - formScore(a.player))
  }

  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
  const fwdStrength = mean(groups.FWD.slice(0, 3).map((e) => formScore(e.player)))
  const midStrength = mean(groups.MID.slice(0, 4).map((e) => formScore(e.player)))
  // small bias toward the front three — a marquee 4-3-3 unless midfield clearly deeper
  const formation: Formation = fwdStrength + 2 >= midStrength ? '4-3-3' : '4-4-2'

  const take: Record<Group, number> =
    formation === '4-3-3'
      ? { GK: 1, DEF: 4, MID: 3, FWD: 3 }
      : { GK: 1, DEF: 4, MID: 4, FWD: 2 }

  const starters: Starter[] = []
  const bench: BenchEntry[] = []
  for (const g of GROUP_ORDER) {
    const coords = COORDS[formation][g]
    groups[g].forEach((entry, i) => {
      if (i < take[g] && coords[i]) {
        const [x, y] = coords[i]
        starters.push({ ...entry, group: g, x, y })
      } else {
        bench.push({ ...entry, group: g })
      }
    })
  }
  return { formation, starters, bench }
}

// ---- director overrides (parallel-agent state, consumed defensively) ---------

export interface DirectorOverride {
  spot: string
  out: string
  in: string
  case?: string
}

/**
 * Defensively read `{brief, opponent, overrides}` that a parallel agent may be
 * adding to the committee state. Any shape mismatch → empty defaults.
 */
export function readDirectorExtras(source: unknown): {
  opponent: string | null
  brief: string | null
  overrides: DirectorOverride[]
} {
  const s = source as { opponent?: unknown; brief?: unknown; overrides?: unknown } | null | undefined
  const opponent = typeof s?.opponent === 'string' && s.opponent.trim() ? s.opponent.trim() : null
  const brief = typeof s?.brief === 'string' && s.brief.trim() ? s.brief.trim() : null
  const overrides: DirectorOverride[] = []
  if (Array.isArray(s?.overrides)) {
    for (const o of s!.overrides as Array<Record<string, unknown>>) {
      if (o && typeof o.spot === 'string' && typeof o.out === 'string' && typeof o.in === 'string') {
        overrides.push({
          spot: o.spot,
          out: o.out,
          in: o.in,
          case: typeof o.case === 'string' ? o.case : undefined,
        })
      }
    }
  }
  return { opponent, brief, overrides }
}
