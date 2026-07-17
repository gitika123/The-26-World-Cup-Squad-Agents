/** Committee personas — identity chips, colors per CONTRACTS.md §8 tokens. */
import type { AgentId } from '../types'

export interface AgentMeta {
  id: AgentId
  name: string
  role: string
  initials: string
  color: string // hex from theme tokens
}

export const AGENTS: Record<AgentId, AgentMeta> = {
  gaffer: { id: 'gaffer', name: 'The Gaffer', role: 'chair', initials: 'TG', color: '#C9A227' },
  tactical: { id: 'tactical', name: 'Tactical Scout', role: 'system fit', initials: 'TS', color: '#4C9F70' },
  analyst: { id: 'analyst', name: 'Data Analyst', role: 'form & output', initials: 'DA', color: '#58A6FF' },
  durability: { id: 'durability', name: 'Durability Scout', role: 'availability risk', initials: 'DS', color: '#D2A8FF' },
  advocate: { id: 'advocate', name: "Devil's Advocate", role: 'dissent', initials: 'DA', color: '#E4572E' },
}

export function agentMeta(id: string): AgentMeta {
  return AGENTS[id as AgentId] ?? AGENTS.gaffer
}
