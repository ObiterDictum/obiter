import type { AgentSessionClaim } from './agent-session-run'

export function claimEvidenceReferences(claim: AgentSessionClaim): string[] {
  if (claim.kind === 'quoted') return [claim.evidenceId]
  if (claim.kind === 'paraphrase') return claim.evidenceIds
  if (claim.kind === 'negative') return claim.searchIds
  return []
}

export function inferenceGraphHasCycle(
  claimsById: ReadonlyMap<string, AgentSessionClaim>,
): boolean {
  const state = new Map<string, 'visiting' | 'done'>()
  const starts = [...claimsById.values()]
    .filter((claim) => claim.kind === 'inference')
    .map((claim) => claim.claimId)
  for (const start of starts) {
    if (state.has(start)) continue
    const stack: Array<{ claimId: string; nextIndex: number }> = [
      { claimId: start, nextIndex: 0 },
    ]
    state.set(start, 'visiting')
    while (stack.length > 0) {
      const frame = stack[stack.length - 1]
      if (!frame) break
      const claim = claimsById.get(frame.claimId)
      if (!claim || claim.kind !== 'inference') {
        state.set(frame.claimId, 'done')
        stack.pop()
        continue
      }
      if (frame.nextIndex >= claim.restsOn.length) {
        state.set(frame.claimId, 'done')
        stack.pop()
        continue
      }
      const dependency = claim.restsOn[frame.nextIndex]
      frame.nextIndex += 1
      if (!dependency) continue
      const target = claimsById.get(dependency)
      if (!target || target.kind !== 'inference') continue
      const dependencyState = state.get(dependency)
      if (dependencyState === 'visiting') return true
      if (dependencyState === 'done') continue
      state.set(dependency, 'visiting')
      stack.push({ claimId: dependency, nextIndex: 0 })
    }
  }
  return false
}

export function claimsReachingSupport(
  claimsById: ReadonlyMap<string, AgentSessionClaim>,
): ReadonlySet<string> {
  const dependants = new Map<string, string[]>()
  for (const claim of claimsById.values()) {
    if (claim.kind !== 'inference') continue
    for (const dependency of claim.restsOn)
      dependants.set(dependency, [
        ...(dependants.get(dependency) ?? []),
        claim.claimId,
      ])
  }
  const reached = new Set<string>()
  const queue: string[] = []
  for (const claim of claimsById.values()) {
    if (
      (claim.kind === 'quoted' || claim.kind === 'paraphrase') &&
      claim.use === 'support'
    ) {
      reached.add(claim.claimId)
      queue.push(claim.claimId)
    }
  }
  for (let index = 0; index < queue.length; index += 1) {
    const claimId = queue[index]
    if (!claimId) continue
    for (const dependant of dependants.get(claimId) ?? []) {
      if (reached.has(dependant)) continue
      reached.add(dependant)
      queue.push(dependant)
    }
  }
  return reached
}
