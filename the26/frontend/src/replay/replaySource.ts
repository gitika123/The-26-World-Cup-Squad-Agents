/**
 * Bundled replay session (CONTRACTS.md §8): src/assets/replay_usa.jsonl is a
 * full recorded USA selection, one §5 event per line. Imported with ?raw so it
 * ships inside the JS bundle — the demo can never break, even fully offline.
 */
import replayRaw from '../assets/replay_usa.jsonl?raw'
import type { CommitteeEvent } from '../types'

let cache: CommitteeEvent[] | null = null

export function loadReplayEvents(): CommitteeEvent[] {
  if (cache) return cache
  cache = replayRaw
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => JSON.parse(l) as CommitteeEvent)
  return cache
}
