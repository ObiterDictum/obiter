import { queryOptions } from '@tanstack/react-query'
import {
  isAgentRunLive,
  type AgentSessionDetailResponse,
} from '@obiter/contracts'
import { sessionKeys } from '../agent-sessions'
import type { PersonalStore } from './store'

const DEVICE_TURNS = 'device-turns'

export function deviceSessionQueryOptions(
  store: PersonalStore | null,
  sessionId: string,
) {
  return queryOptions({
    queryKey: [...sessionKeys.detail(sessionId), DEVICE_TURNS],
    queryFn: async () => (store ? store.readSession(sessionId) : null),
    enabled: store !== null && sessionId.length > 0,
  })
}

export async function recordSessionTurns(
  store: PersonalStore,
  detail: AgentSessionDetailResponse,
) {
  let wrote = false
  for (const [index, run] of detail.runs.entries()) {
    if (isAgentRunLive(run)) continue
    if (await store.recordTurn({ session: detail.session, run, index }))
      wrote = true
  }
  return wrote
}
