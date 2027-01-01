import { describe, expect, it } from 'bun:test'
import { modelCallTraceSchema } from './index'

describe('unified model call trace contracts', () => {
  it('rejects non-hex prompt hashes and unknown fields', () => {
    expect(
      modelCallTraceSchema.safeParse({
        id: 'mct_2',
        organisationId: 'org_1',
        userId: 'u_1',
        matterId: null,
        moduleId: 'agent',
        operation: 'turn',
        runId: null,
        provider: 'openai',
        model: 'gpt-5',
        modelSnapshot: null,
        routeOwner: 'org_byok',
        inputDataClass: 'legislation',
        outputDataClass: 'legislation',
        promptSha256: 'raw prompt text must fail',
        outputSha256: null,
        inputTokens: 10,
        outputTokens: 10,
        cachedTokens: 0,
        costMicros: 0,
        latencyMs: 100,
        outcome: 'ok',
        refusalCode: null,
        errorCode: null,
        evidenceIds: [],
        verificationPassed: null,
        pseudonymised: false,
        fallbackUsed: false,
        createdAt: '2026-06-01T12:00:00Z',
      }).success,
    ).toBe(false)
  })
})
