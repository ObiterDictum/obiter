import { describe, expect, it } from 'bun:test'
import { agentRunSchema } from './agent-run'
import { agentTraceEventSchema } from './agent-trace'

const base = {
  id: 'arun_1',
  organisationId: 'org_1',
  matterId: 'mtr_1',
  createdBy: 'usr_1',
  goal: 'Is a limitation clause in a consumer contract enforceable?',
  context: { documentId: null, versionId: null },
  matterText: { allowed: false, sent: false },
  toolAllowList: ['search_corpus', 'get_paragraph'],
  versions: {
    agent: 'agent-1',
    prompt: 'lookup-prompt-1',
    toolRegistry: 'tools-1',
    trace: 'trace-v1',
    rateCard: 'rates-2026-11',
    model: {
      provider: 'anthropic',
      modelId: 'small-model',
      snapshot: 'small-model-20261001',
    },
  },
  budget: {
    currency: 'USD',
    tokenCap: 60000,
    costCapMicros: 250000,
    tokensReserved: 0,
    tokensUsed: 3120,
    costReservedMicros: 0,
    costUsedMicros: 4100,
  },
  stepCount: 4,
  sourcesRead: 2,
  createdAt: '2026-11-03T10:00:00.000Z',
  startedAt: '2026-11-03T10:00:01.000Z',
  finishedAt: '2026-11-03T10:00:42.000Z',
}

const answer = {
  sentences: [
    {
      text: 'A term excluding liability for negligence causing death is void.',
      evidenceIds: ['uksc-2024-1:judgment_paragraph:14'],
    },
  ],
  evidence: [
    {
      kind: 'corpus_paragraph',
      evidenceId: 'uksc-2024-1:judgment_paragraph:14',
      authorityId: 'uksc-2024-1',
      title: 'A v B',
      neutralCitation: '[2024] UKSC 1',
      paragraphNumber: 14,
    },
  ],
  droppedSentenceCount: 0,
}

describe('agent run status', () => {
  it('a completed run carries an answer whose every sentence has an evidence id', () => {
    const run = agentRunSchema.parse({
      ...base,
      status: 'completed',
      stopReason: 'completed',
      answer,
    })
    expect(run.status).toBe('completed')
    expect(
      agentRunSchema.safeParse({
        ...base,
        status: 'completed',
        stopReason: 'completed',
        answer: {
          ...answer,
          sentences: [{ text: 'Unsupported.', evidenceIds: [] }],
        },
      }).success,
    ).toBe(false)
  })
})

describe('agent trace events', () => {
  it('a trace event cannot carry text fields it does not declare', () => {
    expect(
      agentTraceEventSchema.safeParse({
        seq: 4,
        runId: 'arun_1',
        step: 3,
        at: '2026-11-03T10:00:04.000Z',
        event: 'tool_called',
        tool: 'read_document_version',
        toolVersion: '1',
        argsHash: 'sha256:def',
        status: 'ok',
        errorCode: null,
        evidenceIds: ['doc_1:ver_1:0-120'],
        contentHash: 'sha256:123',
        truncated: false,
        latencyMs: 12,
        output: 'The tenant shall indemnify the landlord.',
      }).success,
    ).toBe(false)
  })
})
