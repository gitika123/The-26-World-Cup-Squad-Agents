/**
 * Shared types for "The 26" frontend.
 * Player schema per CONTRACTS.md §1, SSE events per §5, API per §6.
 */

export type PosGroup = 'GK' | 'DEF' | 'MID' | 'FWD'

export interface PlayerSeason {
  minutes: number
  goals: number
  assists: number
  xg: number
  xa: number
}

export interface Player {
  player_id: string
  name: string
  nation: string
  club: string
  league: string
  position: string
  pos_group: PosGroup
  age: number
  minutes: number
  stats: Record<string, number>
  per90: Record<string, number>
  percentiles: Record<string, number>
  history: Record<string, PlayerSeason>
  availability: { status: 'fit' | 'doubt' | 'out'; note: string }
  profile_text: string
}

export type AgentId = 'gaffer' | 'tactical' | 'analyst' | 'durability' | 'advocate'

export interface Claim {
  cite: string
  verified: boolean
}

// ---- SSE events (§5) --------------------------------------------------------

export type PhaseId = 'convening' | 'autopicks' | 'debate' | 'verdict' | 'whatif'

export interface PhaseEvent {
  type: 'phase'
  phase: PhaseId
  label: string
  /** convening events carry the opposing nation when the director set one */
  opponent?: string
  /** events from the director's challenge stream are tagged "challenge" */
  context?: string
}
export interface StepStartEvent {
  type: 'step_start'
  id: string
  tool: string
  detail: string
}
export interface StepDoneEvent {
  type: 'step_done'
  id: string
  result_summary: string
  raw: unknown
}
export interface PlayerEvent {
  type: 'player'
  player: Player
  slot: string
  auto: boolean
}
export interface ArgumentEvent {
  type: 'argument'
  agent: AgentId
  /** null during the convening small talk (live backend behaviour) */
  spot: string | null
  player_id: string | null
  text: string
  claims: Claim[]
  context?: string
}
export interface DissentEvent {
  type: 'dissent'
  agent: 'advocate'
  spot: string
  for_player_id: string
  text: string
  claims?: Claim[]
  context?: string
}

// ---- Director brief (human-in-the-loop) --------------------------------------

/** Sporting Director's selection brief — every axis 0..1, 0.5 = neutral. */
export interface BriefParams {
  press: number
  youth: number
  flair: number
  durability: number
  opponent: string | null
}

export const DEFAULT_BRIEF: BriefParams = {
  press: 0.5,
  youth: 0.5,
  flair: 0.5,
  durability: 0.5,
  opponent: null,
}

/** Query-string fragment for the brief (only non-default axes are sent). */
export function briefQuery(brief: BriefParams | null): string {
  if (!brief) return ''
  const parts: string[] = []
  if (brief.press !== 0.5) parts.push(`press=${brief.press}`)
  if (brief.youth !== 0.5) parts.push(`youth=${brief.youth}`)
  if (brief.flair !== 0.5) parts.push(`flair=${brief.flair}`)
  if (brief.durability !== 0.5) parts.push(`durability=${brief.durability}`)
  if (brief.opponent) parts.push(`opponent=${encodeURIComponent(brief.opponent)}`)
  return parts.length ? `&${parts.join('&')}` : ''
}
export interface PickEvent {
  type: 'pick'
  spot: string
  player_id: string
  rationale: string
  dissent_recorded: boolean
}
export interface TextEvent {
  type: 'text'
  chunk: string
}
export interface DoneEvent {
  type: 'done'
}
export interface ErrorEvent {
  type: 'error'
  message: string
}

export type CommitteeEvent =
  | PhaseEvent
  | StepStartEvent
  | StepDoneEvent
  | PlayerEvent
  | ArgumentEvent
  | DissentEvent
  | PickEvent
  | TextEvent
  | DoneEvent
  | ErrorEvent

// ---- API (§6) ---------------------------------------------------------------

export interface Nation {
  code: string
  name: string
  flag: string
  curated: boolean
}
