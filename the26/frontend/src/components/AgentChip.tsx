/** Persona avatar chip — initials in a colored ring + name/role in caps. */
import { agentMeta } from '../lib/agents'

export default function AgentChip({
  agent,
  compact = false,
}: {
  agent: string
  compact?: boolean
}) {
  const meta = agentMeta(agent)
  return (
    <div className="flex items-center gap-2.5">
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-heading text-[11px] font-bold"
        style={{
          color: meta.color,
          border: `2px solid ${meta.color}`,
          boxShadow: `0 0 10px ${meta.color}44, inset 0 0 8px ${meta.color}22`,
          background: `${meta.color}14`,
        }}
      >
        {meta.initials}
      </span>
      {!compact && (
        <div className="leading-tight">
          <div
            className="font-heading text-xs font-bold uppercase tracking-widest"
            style={{ color: meta.color }}
          >
            {meta.name}
          </div>
          <div className="kicker text-[9px] text-ink-muted">{meta.role}</div>
        </div>
      )}
    </div>
  )
}
