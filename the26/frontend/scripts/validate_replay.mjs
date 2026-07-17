/** Validates src/assets/replay_usa.jsonl against CONTRACTS.md §5 + squad rules. */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const file = join(root, 'src', 'assets', 'replay_usa.jsonl')
const poolFile = join(root, 'src', 'replay', 'usaPool.json')
const pool = Object.fromEntries(JSON.parse(readFileSync(poolFile, 'utf8')).map((p) => [p.player_id, p]))
const lines = readFileSync(file, 'utf8').split('\n').filter(Boolean)
const events = lines.map((l, i) => {
  try {
    return JSON.parse(l)
  } catch (e) {
    throw new Error(`line ${i + 1} not JSON: ${e.message}`)
  }
})

const errors = []
const players = {}
const slots = {}
const TYPES = new Set(['phase', 'step_start', 'step_done', 'player', 'argument', 'dissent', 'pick', 'text', 'done', 'error'])
const PHASES = new Set(['convening', 'autopicks', 'debate', 'verdict', 'whatif'])
const AGENTS = new Set(['tactical', 'analyst', 'durability', 'advocate', 'gaffer'])
const TOOLS = new Set(['qdrant.search', 'qdrant.recommend', 'guardrails.verify', 'lyzr.run'])
const openSteps = new Set()

events.forEach((e, i) => {
  const n = i + 1
  if (!TYPES.has(e.type)) errors.push(`L${n}: bad type ${e.type}`)
  if (e.type === 'phase' && (!PHASES.has(e.phase) || !e.label)) errors.push(`L${n}: bad phase`)
  if (e.type === 'step_start') {
    if (!TOOLS.has(e.tool)) errors.push(`L${n}: bad tool ${e.tool}`)
    if (!e.id || !e.detail) errors.push(`L${n}: step_start missing id/detail`)
    openSteps.add(e.id)
  }
  if (e.type === 'step_done') {
    if (!openSteps.has(e.id)) errors.push(`L${n}: step_done for unknown ${e.id}`)
    if (typeof e.result_summary !== 'string' || !('raw' in e)) errors.push(`L${n}: step_done shape`)
    openSteps.delete(e.id)
  }
  if (e.type === 'player') {
    const p = e.player
    if (!p || typeof e.auto !== 'boolean' || !/^(GK|DEF|MID|FWD)-\d+$/.test(e.slot)) errors.push(`L${n}: player shape`)
    for (const k of ['player_id', 'name', 'nation', 'club', 'league', 'position', 'pos_group', 'age', 'minutes', 'stats', 'per90', 'percentiles', 'history', 'availability', 'profile_text'])
      if (!(k in p)) errors.push(`L${n}: player missing ${k}`)
    if (!/^usa-\d{4}$/.test(p.player_id)) errors.push(`L${n}: bad id ${p.player_id}`)
    players[p.player_id] = p
    slots[e.slot] = p.player_id
  }
  if (e.type === 'argument') {
    if (!AGENTS.has(e.agent) || !e.spot || !e.player_id || !e.text || !Array.isArray(e.claims)) errors.push(`L${n}: argument shape`)
  }
  if (e.type === 'dissent' && (e.agent !== 'advocate' || !e.spot || !e.for_player_id || !e.text)) errors.push(`L${n}: dissent shape`)
  if (e.type === 'pick' && (!e.spot || !e.player_id || !e.rationale || typeof e.dissent_recorded !== 'boolean')) errors.push(`L${n}: pick shape`)
  if (e.type === 'text' && typeof e.chunk !== 'string') errors.push(`L${n}: text shape`)
})

// squad rules: exactly 26 — GK 3, DEF 9, MID 8, FWD 6
const counts = { GK: 0, DEF: 0, MID: 0, FWD: 0 }
Object.keys(slots).forEach((s) => counts[s.split('-')[0]]++)
const want = { GK: 3, DEF: 9, MID: 8, FWD: 6 }
for (const g of Object.keys(want)) if (counts[g] !== want[g]) errors.push(`squad: ${g}=${counts[g]} want ${want[g]}`)
if (openSteps.size) errors.push(`unclosed steps: ${[...openSteps].join(',')}`)
if (events[events.length - 1].type !== 'done') errors.push('last event must be done')

// cite markers must resolve; flag value mismatches (one intentional: usa-0007 0.52)
const CITE = /\[\[cite:([^\]=]+)=([^\]]+)\]\]/g
let cites = 0
const mismatches = []
for (const e of events) {
  const text = e.type === 'argument' || e.type === 'dissent' ? e.text : e.type === 'text' ? e.chunk : ''
  for (const m of (text || '').matchAll(CITE)) {
    cites++
    const [id, ...path] = m[1].split('.')
    const p = players[id] ?? pool[id] // pool rows are seeded client-side in replay mode
    if (!p) {
      mismatches.push(`cite for unknown player ${id}`)
      continue
    }
    const actual = path.reduce((o, k) => o?.[k], p)
    if (String(actual) !== m[2]) mismatches.push(`${m[1]}: cited ${m[2]} actual ${actual}`)
  }
}

console.log(`${events.length} events, ${Object.keys(players).length} players streamed, ${cites} cite markers`)
console.log('slot counts:', counts)
console.log('value mismatches (1 intentional advocate exaggeration expected):', mismatches)
if (errors.length) {
  console.error('ERRORS:')
  errors.forEach((e) => console.error(' -', e))
  process.exit(1)
}
console.log('§5 schema: OK')
