export const timestamp = '2026-11-04T09:30:00.000Z'

export const runBase = {
  id: 'run_1',
  organisationId: 'org_1',
  matterId: null,
  createdBy: 'user_1',
  goal: 'Summarise the relevant rule.',
  context: { documentId: null, versionId: null },
  matterText: { allowed: false, sent: false },
  toolAllowList: ['search_law'],
  versions: {
    agent: 'agent-v2',
    prompt: 'prompt-v2',
    toolRegistry: 'tools-v2',
    trace: 'trace-v2',
    rateCard: 'rates-v2',
    model: {
      provider: 'obiter_eu',
      modelId: 'managed-small',
      snapshot: 'managed-small-1',
    },
  },
  budget: {
    currency: 'USD',
    tokenCap: 10000,
    costCapMicros: 5000,
    tokensReserved: 0,
    tokensUsed: 500,
    costReservedMicros: 0,
    costUsedMicros: 200,
  },
  stepCount: 2,
  sourcesRead: 1,
  createdAt: timestamp,
  startedAt: timestamp,
  finishedAt: timestamp,
  sessionId: 'session_1',
  mode: 'supervised',
}

export const evidence = {
  kind: 'corpus_paragraph',
  evidenceId: 'case-1:p:2',
  authorityId: 'case-1',
  title: 'A v B',
  neutralCitation: '[2024] UKSC 1',
  paragraphNumber: 2,
}
export const searchEvidence = {
  kind: 'search',
  evidenceId: 'search_1',
  query: 'negligence exclusion',
  scope: 'case_law',
  hitCount: 0,
  failed: false,
}
export const checked = { deterministic: 'passed', model: null }
export const quotedClaim = (overrides = {}) => ({
  kind: 'quoted',
  claimId: 'claim_1',
  text: 'A supported finding.',
  check: checked,
  evidenceId: 'case-1:p:2',
  quote: 'supported finding',
  ...overrides,
})
export const paraphraseClaim = (overrides = {}) => ({
  kind: 'paraphrase',
  claimId: 'claim_2',
  text: 'A paraphrased finding.',
  check: checked,
  evidenceIds: ['case-1:p:2'],
  ...overrides,
})
export const inferenceClaim = (overrides = {}) => ({
  kind: 'inference',
  claimId: 'inference_1',
  text: 'The rule applies here.',
  check: checked,
  restsOn: ['claim_1'],
  ...overrides,
})
export const negativeClaim = (overrides = {}) => ({
  kind: 'negative',
  claimId: 'negative_1',
  text: 'No contrary authority was found.',
  check: checked,
  searchIds: ['search_1'],
  ...overrides,
})
export const framingClaim = (overrides = {}) => ({
  kind: 'framing',
  claimId: 'framing_1',
  text: 'The question concerns exclusion clauses.',
  check: checked,
  ...overrides,
})

export const completedRun = (overrides = {}) => ({
  ...runBase,
  status: 'completed',
  stopReason: 'completed',
  deliverables: [{ kind: 'prose', claims: [quotedClaim()] }],
  evidence: [evidence],
  ...overrides,
})
export const runWithClaims = (
  claims: ReadonlyArray<Record<string, unknown>>,
  overrides = {},
) =>
  completedRun({
    deliverables: [{ kind: 'prose', claims }],
    ...overrides,
  })
export const searchRecord = {
  kind: 'search_record',
  corpusScope: 'case_law',
  searches: [
    {
      searchId: 'search_1',
      query: 'negligence exclusion',
      scope: 'case_law',
      hitCount: 0,
      failed: false,
    },
  ],
}
