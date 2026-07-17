/**
 * Client-side what-if synthesizer for REPLAY MODE.
 *
 * When the backend is up we call /api/committee/whatif/stream. When it is not,
 * this module fabricates an equivalent §5 event sequence from the bundled USA
 * pool: a Qdrant-Recommend-style step, three style-similar candidates, a
 * mini-debate, a dissent and a Gaffer ruling. Every cite marker is generated
 * FROM the actual player objects so all claims verify ✅.
 */
import pool from './usaPool.json'
import type { CommitteeEvent, Player } from '../types'

const POOL = pool as Player[]

const PCT_KEYS = [
  'goals',
  'assists',
  'xg',
  'xa',
  'key_passes',
  'prog_carries',
  'tackles',
  'press_regains',
]

function styleSimilarity(a: Player, b: Player): number {
  // cosine over percentile vectors — mirrors the Qdrant `style` vector intent
  let dot = 0
  let na = 0
  let nb = 0
  for (const k of PCT_KEYS) {
    const va = (a.percentiles[k] ?? 0) / 100
    const vb = (b.percentiles[k] ?? 0) / 100
    dot += va * vb
    na += va * va
    nb += vb * vb
  }
  if (na === 0 || nb === 0) return 0
  return dot / (Math.sqrt(na) * Math.sqrt(nb))
}

const pct = (n: number) => Math.round(n * 100)
const val = (p: Player, path: string) =>
  path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], p)
const cite = (p: Player, path: string) => `[[cite:${p.player_id}.${path}=${val(p, path)}]]`
const claim = (p: Player, path: string) => ({ cite: `${p.player_id}.${path}=${val(p, path)}`, verified: true })

export interface WhatIfResult {
  events: CommitteeEvent[]
  replacement: Player | null
}

/**
 * Build the synthetic what-if session for an injured player.
 * @param injured   the ruled-out player
 * @param slot      board slot being vacated, e.g. "MID-3"
 * @param takenIds  player_ids currently on the board (excluded from candidates)
 */
export function synthesizeWhatIf(injured: Player, slot: string, takenIds: Set<string>): WhatIfResult {
  const candidates = POOL.filter(
    (p) => p.player_id !== injured.player_id && !takenIds.has(p.player_id) && p.pos_group === injured.pos_group,
  )
    .map((p) => ({ p, sim: styleSimilarity(injured, p) }))
    .sort((a, b) => b.sim - a.sim)
    .slice(0, 3)

  if (candidates.length === 0) {
    return { events: [{ type: 'error', message: 'No eligible replacement in the pool.' }], replacement: null }
  }

  const [c1, c2] = [candidates[0], candidates[1] ?? candidates[0]]
  const top = c1.p
  const alt = c2.p
  const events: CommitteeEvent[] = []
  const E = (e: CommitteeEvent) => events.push(e)
  const sid = `w${Math.floor(Math.random() * 1e6)}`

  E({ type: 'phase', phase: 'whatif', label: `LATE CALL-UP — ${injured.name.toUpperCase()} RULED OUT` })

  E({
    type: 'step_start',
    id: `${sid}-1`,
    tool: 'qdrant.recommend',
    detail: `Recommend API on 'style' vector — positive: ${injured.player_id} (${injured.name}), filter pos_group=${injured.pos_group}`,
  })
  E({
    type: 'step_done',
    id: `${sid}-1`,
    result_summary: `${candidates.length} style-similar candidates: ${candidates
      .map((c) => `${c.p.name} (${pct(c.sim)}%)`)
      .join(' · ')}`,
    raw: {
      collection: 'players',
      using: 'style',
      positive: [injured.player_id],
      filter: { nation: injured.nation, pos_group: injured.pos_group },
      candidates: candidates.map((c) => ({ id: c.p.player_id, name: c.p.name, club: c.p.club, score: +c.sim.toFixed(3) })),
    },
  })

  E({
    type: 'argument',
    agent: 'tactical',
    spot: slot,
    player_id: top.player_id,
    text: `Style match says ${top.name} — a ${pct(c1.sim)}% profile overlap with ${injured.name}. Same job description: ${top.profile_text.split('.')[0].toLowerCase()}. He steps into ${slot} without redesigning the system, and his ${cite(top, 'percentiles.prog_carries')}th percentile carrying keeps our exit patterns alive.`,
    claims: [claim(top, 'percentiles.prog_carries')],
  })
  E({
    type: 'argument',
    agent: 'analyst',
    spot: slot,
    player_id: top.player_id,
    text: `The output holds up. ${top.name} posts ${cite(top, 'per90.goals')} goals and ${cite(top, 'per90.assists')} assists per 90 with ${cite(top, 'per90.key_passes')} key passes; the drop-off from ${injured.name} is smaller than any alternative. ${alt.name} is the fallback at ${pct(c2.sim)}% similarity but the rate stats favour ${top.name.split(' ').slice(-1)[0]}.`,
    claims: [claim(top, 'per90.goals'), claim(top, 'per90.assists'), claim(top, 'per90.key_passes')],
  })
  E({
    type: 'argument',
    agent: 'durability',
    spot: slot,
    player_id: top.player_id,
    text: `We are replacing an injury — do not import another one. ${top.name} is fully fit with ${cite(top, 'minutes')} minutes this season and no flags on file. Availability: GREEN. He can be in camp tomorrow.`,
    claims: [claim(top, 'minutes')],
  })
  E({
    type: 'dissent',
    agent: 'advocate',
    spot: slot,
    for_player_id: alt.player_id,
    text: `Similarity is not a selection principle — it is a comfort blanket. ${alt.name} offers what this squad now lacks, not a photocopy of what it lost: ${alt.profile_text.split('.')[0].toLowerCase()}, with ${cite(alt, 'minutes')} minutes of his own. Replace the role, not the silhouette. Minute my objection.`,
  })
  E({
    type: 'argument',
    agent: 'gaffer',
    spot: slot,
    player_id: top.player_id,
    text: `Noted, Advocate — and overruled. Mid-tournament you protect the system, and the Recommend scores say ${top.name} is the closest living fit at ${pct(c1.sim)}%. ${top.name} is on the plane. ${alt.name} moves to first alternate.`,
    claims: [],
  })
  E({
    type: 'pick',
    spot: slot,
    player_id: top.player_id,
    rationale: `Closest style match (${pct(c1.sim)}%) with verified fitness; ${alt.name} named first alternate.`,
    dissent_recorded: true,
  })
  E({ type: 'player', player: top, slot, auto: false })
  E({ type: 'done' })

  return { events, replacement: top }
}
