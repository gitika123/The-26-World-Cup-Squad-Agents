/**
 * Reducer for the committee session. Every SSE event (CONTRACTS.md §5) is
 * dispatched here; the state feeds the squad board, debate feed, verdict
 * sheet and Judges Panel.
 */
import type {
  BriefParams,
  CommitteeEvent,
  ArgumentEvent,
  DissentEvent,
  PickEvent,
  PhaseId,
  Player,
} from '../types'

export type ProposalStatus = 'pending' | 'approved' | 'rejected'

export interface SlotFill {
  player: Player
  auto: boolean
  decisionStatus?: ProposalStatus
  /** filled during a what-if — renders the hot "LATE CALL-UP" tag */
  lateCallUp: boolean
  /** player was ruled out by the injury what-if */
  injured: boolean
  /** swapped in by the Sporting Director — renders "DIRECTOR'S OVERRIDE" */
  override: boolean
  /** monotonically increasing — lets slot components animate only fresh fills */
  fillSeq: number
}

/** One director override, recorded for the minutes (and other agents to read). */
export interface DirectorOverride {
  spot: string
  out: Player
  in: Player
  case: string
}

export interface PickProposal {
  id: string
  spot: string
  playerId: string
  rationale: string
  dissentRecorded: boolean
  status: ProposalStatus
  rejectionReason?: string
  replacementPlayerId?: string
}

export type FeedItem =
  | { kind: 'phase'; key: string; phase: PhaseId; label: string }
  | { kind: 'argument'; key: string; ev: ArgumentEvent; whatif: boolean }
  | { kind: 'dissent'; key: string; ev: DissentEvent }
  | { kind: 'pick'; key: string; ev: PickEvent }

export interface StepEntry {
  id: string
  tool: string
  detail: string
  status: 'running' | 'done'
  result_summary?: string
  raw?: unknown
  seq: number
}

export interface CommitteeState {
  phase: PhaseId | null
  phaseLabel: string
  feed: FeedItem[]
  slots: Record<string, SlotFill>
  /** every full player object seen on the stream, by id — cite tooltips + verification */
  players: Record<string, Player>
  steps: StepEntry[]
  minutes: string
  streaming: boolean
  done: boolean
  error: string | null
  fillSeq: number
  keySeq: number
  /** DIRECTOR state — exposed here so other agents can read it */
  brief: BriefParams | null
  /** opposing nation (from the brief / convening event) — drives the masthead */
  opponent: string | null
  /** every board swap the Sporting Director forced through a challenge */
  overrides: DirectorOverride[]
  /** debated picks remain proposals until the Sporting Director rules */
  proposals: PickProposal[]
}

export const initialCommitteeState: CommitteeState = {
  phase: null,
  phaseLabel: '',
  feed: [],
  slots: {},
  players: {},
  steps: [],
  minutes: '',
  streaming: false,
  done: false,
  error: null,
  fillSeq: 0,
  keySeq: 0,
  brief: null,
  opponent: null,
  overrides: [],
  proposals: [],
}

export type CommitteeAction =
  | { type: 'event'; ev: CommitteeEvent }
  | { type: 'reset' }
  | { type: 'stream_open' }
  | { type: 'rule_out'; slot: string }
  /** merge source rows (pool fetch / bundled pool) WITHOUT overwriting streamed rows —
      lets cite badges verify claims about snubbed players who never fill a slot */
  | { type: 'seed_players'; players: Player[] }
  /** record the Sporting Director's brief (and opponent) for the session */
  | { type: 'set_brief'; brief: BriefParams }
  /** director override after a challenge — swaps the board player on `spot` */
  | { type: 'override'; spot: string; player: Player; caseText: string }
  | { type: 'approve_proposal'; id: string }
  | { type: 'replace_proposal'; id: string; player: Player; reason: string }
  | { type: 'keep_proposal'; id: string; reason: string }

export function committeeReducer(
  state: CommitteeState,
  action: CommitteeAction,
): CommitteeState {
  switch (action.type) {
    case 'reset':
      return { ...initialCommitteeState }

    case 'stream_open':
      return { ...state, streaming: true, done: false, error: null }

    case 'rule_out': {
      const fill = state.slots[action.slot]
      if (!fill) return state
      return {
        ...state,
        slots: {
          ...state.slots,
          [action.slot]: { ...fill, injured: true },
        },
      }
    }

    case 'seed_players': {
      const merged = { ...state.players }
      for (const p of action.players) {
        if (!merged[p.player_id]) merged[p.player_id] = p
      }
      return { ...state, players: merged }
    }

    case 'set_brief':
      return { ...state, brief: action.brief, opponent: action.brief.opponent ?? state.opponent }

    case 'approve_proposal': {
      const proposal = state.proposals.find((p) => p.id === action.id)
      if (!proposal || proposal.status !== 'pending') return state
      const fill = state.slots[proposal.spot]
      return {
        ...state,
        proposals: state.proposals.map((p) =>
          p.id === action.id ? { ...p, status: 'approved' as const } : p,
        ),
        slots: fill?.player.player_id === proposal.playerId
          ? { ...state.slots, [proposal.spot]: { ...fill, decisionStatus: 'approved' } }
          : state.slots,
      }
    }

    case 'keep_proposal': {
      const proposal = state.proposals.find((p) => p.id === action.id)
      if (!proposal || proposal.status !== 'pending') return state
      const fill = state.slots[proposal.spot]
      return {
        ...state,
        proposals: state.proposals.map((p) =>
          p.id === action.id
            ? { ...p, status: 'approved' as const, rejectionReason: action.reason }
            : p,
        ),
        slots: fill?.player.player_id === proposal.playerId
          ? { ...state.slots, [proposal.spot]: { ...fill, decisionStatus: 'approved' } }
          : state.slots,
      }
    }

    case 'replace_proposal': {
      const proposal = state.proposals.find((p) => p.id === action.id)
      const fill = proposal ? state.slots[proposal.spot] : undefined
      if (!proposal || proposal.status !== 'pending' || !fill) return state
      return {
        ...state,
        fillSeq: state.fillSeq + 1,
        players: { ...state.players, [action.player.player_id]: action.player },
        proposals: state.proposals.map((p) =>
          p.id === action.id
            ? {
                ...p,
                status: 'rejected' as const,
                rejectionReason: action.reason,
                replacementPlayerId: action.player.player_id,
              }
            : p,
        ),
        overrides: [
          ...state.overrides,
          { spot: proposal.spot, out: fill.player, in: action.player, case: action.reason },
        ],
        slots: {
          ...state.slots,
          [proposal.spot]: {
            player: action.player,
            auto: false,
            decisionStatus: 'approved',
            lateCallUp: false,
            injured: false,
            override: true,
            fillSeq: state.fillSeq + 1,
          },
        },
      }
    }

    case 'override': {
      const fill = state.slots[action.spot]
      if (!fill) return state
      return {
        ...state,
        fillSeq: state.fillSeq + 1,
        players: { ...state.players, [action.player.player_id]: action.player },
        overrides: [
          ...state.overrides,
          { spot: action.spot, out: fill.player, in: action.player, case: action.caseText },
        ],
        slots: {
          ...state.slots,
          [action.spot]: {
            player: action.player,
            auto: false,
            decisionStatus: 'approved',
            lateCallUp: false,
            injured: false,
            override: true,
            fillSeq: state.fillSeq + 1,
          },
        },
      }
    }

    case 'event':
      return applyEvent(state, action.ev)
  }
}

function applyEvent(state: CommitteeState, ev: CommitteeEvent): CommitteeState {
  const key = () => `f${state.keySeq}`
  switch (ev.type) {
    case 'phase':
      return {
        ...state,
        phase: ev.phase,
        phaseLabel: ev.label,
        // convening events may carry the opposing nation (masthead data)
        opponent: ev.opponent ?? state.opponent,
        keySeq: state.keySeq + 1,
        feed: [...state.feed, { kind: 'phase', key: key(), phase: ev.phase, label: ev.label }],
      }

    case 'step_start':
      return {
        ...state,
        steps: [
          ...state.steps,
          { id: ev.id, tool: ev.tool, detail: ev.detail, status: 'running', seq: state.steps.length },
        ],
      }

    case 'step_done':
      return {
        ...state,
        steps: state.steps.map((s) =>
          s.id === ev.id && s.status === 'running'
            ? { ...s, status: 'done', result_summary: ev.result_summary, raw: ev.raw }
            : s,
        ),
      }

    case 'player': {
      const lateCallUp = state.phase === 'whatif' || (!ev.auto && state.slots[ev.slot]?.injured === true)
      const proposal = [...state.proposals]
        .reverse()
        .find((p) => p.spot === ev.slot && p.playerId === ev.player.player_id)
      return {
        ...state,
        fillSeq: state.fillSeq + 1,
        players: { ...state.players, [ev.player.player_id]: ev.player },
        slots: {
          ...state.slots,
          [ev.slot]: {
            player: ev.player,
            auto: ev.auto,
            decisionStatus: proposal?.status,
            lateCallUp,
            injured: false,
            override: false,
            fillSeq: state.fillSeq + 1,
          },
        },
      }
    }

    case 'argument':
      return {
        ...state,
        keySeq: state.keySeq + 1,
        feed: [
          ...state.feed,
          { kind: 'argument', key: key(), ev, whatif: state.phase === 'whatif' },
        ],
      }

    case 'dissent':
      return {
        ...state,
        keySeq: state.keySeq + 1,
        feed: [...state.feed, { kind: 'dissent', key: key(), ev }],
      }

    case 'pick': {
      const id = `${ev.spot}:${ev.player_id}:${state.keySeq}`
      const fill = state.slots[ev.spot]
      return {
        ...state,
        keySeq: state.keySeq + 1,
        feed: [...state.feed, { kind: 'pick', key: key(), ev }],
        proposals: [
          ...state.proposals,
          {
            id,
            spot: ev.spot,
            playerId: ev.player_id,
            rationale: ev.rationale,
            dissentRecorded: ev.dissent_recorded,
            status: 'pending',
          },
        ],
        slots: fill?.player.player_id === ev.player_id
          ? { ...state.slots, [ev.spot]: { ...fill, decisionStatus: 'pending' } }
          : state.slots,
      }
    }

    case 'text':
      return { ...state, minutes: state.minutes + ev.chunk }

    case 'done':
      return { ...state, done: true, streaming: false }

    case 'error':
      return { ...state, error: ev.message, streaming: false }
  }
}

// ---- selectors ----------------------------------------------------------------

/** Squad board layout — 26 slots grouped per CONTRACTS §3 squad rules. */
export const SQUAD_SHAPE: Array<{ group: 'GK' | 'DEF' | 'MID' | 'FWD'; count: number }> = [
  { group: 'GK', count: 3 },
  { group: 'DEF', count: 9 },
  { group: 'MID', count: 8 },
  { group: 'FWD', count: 6 },
]

export function slotIds(group: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => `${group}-${i + 1}`)
}

export function filledCount(state: CommitteeState): number {
  return Object.values(state.slots).filter((s) => !s.injured).length
}
