import type { AgentPresence as AgentPresenceState } from '@obiter/contracts'
import { cn } from './lib/cn'

const stateWords = {
  idle: 'idle',
  thinking: 'thinking',
  working: 'working',
  needs_approval: 'needs approval',
  done: 'done',
  stuck: 'stuck',
} satisfies Record<AgentPresenceState, string>

export interface AgentPresenceProps {
  state: AgentPresenceState
  size?: number
  label?: string
  live?: boolean
}

export function AgentPresence({
  state,
  size = 10,
  label = `Heilbron, ${stateWords[state]}`,
  live = true,
}: AgentPresenceProps) {
  return (
    <span
      role="img"
      aria-label={label}
      style={{ width: size, height: size }}
      data-state={state}
      className={cn(
        'agent-presence',
        `agent-presence--${state}`,
        live ? 'agent-presence--live' : 'agent-presence--still',
      )}
    />
  )
}
