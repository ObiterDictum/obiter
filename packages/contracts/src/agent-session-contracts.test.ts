import { describe, expect, it } from 'bun:test'
import {
  agentApprovalDecisionRequestSchema,
  agentSessionAttachMatterRequestSchema,
  agentSessionCreateRequestSchema,
  agentSessionTurnRequestSchema,
} from './agent-api'
import {
  agentDeliverableBlockSchema,
  agentRunBudgetSchema,
  agentSessionClaimSchema,
  agentSessionEvidenceSchema,
  agentSessionRunBudgetSchema,
  agentSessionRunSchema,
  agentSessionSchema,
  agentSessionToolIdSchema,
  pendingApprovalSummarySchema,
} from './agent-run'
import {
  completedRun,
  framingClaim,
  inferenceClaim,
  negativeClaim,
  paraphraseClaim,
  quotedClaim,
  runBase,
  runWithClaims,
  searchEvidence,
  searchRecord,
  timestamp,
} from './agent-session-test-fixtures'
const key = '7c8d4c55-0a7e-4b8e-9d1f-1e0f3f9f2a11'
const approvalHash = 'a'.repeat(64)

const session = {
  id: 'session_1',
  matterId: null,
  title: 'Research question',
  mode: 'supervised',
  taint: 'clean',
  turnCount: 0,
  activeRunId: null,
  createdAt: timestamp,
  updatedAt: timestamp,
}

const without = (value: Readonly<Record<string, unknown>>, field: string) =>
  Object.fromEntries(
    Object.entries(value).filter(([candidate]) => candidate !== field),
  )

describe('session, deliverable, and approval contracts', () => {
  it('accepts a matter-free session only while its taint is clean', () => {
    expect(agentSessionSchema.safeParse(session).success).toBe(true)
    expect(
      agentSessionSchema.safeParse({ ...session, matterId: 'matter_1' })
        .success,
    ).toBe(false)
    expect(
      agentSessionSchema.safeParse({
        ...session,
        matterId: 'matter_1',
        taint: 'matter_tainted',
      }).success,
    ).toBe(true)
  })

  it('keeps continuedFromSharedAnswer optional for older servers', () => {
    expect(
      agentSessionSchema.parse(session).continuedFromSharedAnswer,
    ).toBeUndefined()
    expect(
      agentSessionSchema.parse({
        ...session,
        continuedFromSharedAnswer: true,
      }).continuedFromSharedAnswer,
    ).toBe(true)
    expect(
      agentSessionSchema.safeParse({
        ...session,
        continuedFromSharedAnswer: 'yes',
      }).success,
    ).toBe(false)
  })

  it('keeps new tool identifiers additive to all persisted tool identifiers', () => {
    for (const tool of [
      'search_corpus',
      'get_paragraph',
      'matter_documents',
      'read_document_version',
      'search_law',
      'read_authority',
      'sweep_matter',
      'read_matter_document',
      'map_matter_documents',
      'stage_document_changes',
      'read_tool_result',
      'toolbox',
    ]) {
      expect(agentSessionToolIdSchema.safeParse(tool).success).toBe(true)
    }
    expect(agentSessionToolIdSchema.safeParse('unknown_tool').success).toBe(
      false,
    )
  })

  it('preserves legacy budget omissions and defaults token detail on session runs', () => {
    expect(
      agentRunBudgetSchema.parse(runBase.budget).cachedInputTokens,
    ).toBeUndefined()
    expect(
      agentRunBudgetSchema.parse(runBase.budget).freshInputTokens,
    ).toBeUndefined()
    expect(
      agentRunBudgetSchema.parse(runBase.budget).outputTokens,
    ).toBeUndefined()
    expect(
      agentSessionRunBudgetSchema.parse(runBase.budget).cachedInputTokens,
    ).toBe(0)
    expect(
      agentSessionRunBudgetSchema.parse(runBase.budget).freshInputTokens,
    ).toBe(0)
    expect(agentSessionRunBudgetSchema.parse(runBase.budget).outputTokens).toBe(
      0,
    )
    expect(
      agentSessionRunSchema.parse(completedRun()).budget.outputTokens,
    ).toBe(0)
    expect(
      agentSessionRunSchema.parse(completedRun()).budget.cachedInputTokens,
    ).toBe(0)
    expect(
      agentSessionRunSchema.parse(completedRun()).budget.freshInputTokens,
    ).toBe(0)
    expect(
      agentRunBudgetSchema.safeParse({
        ...runBase.budget,
        cachedInputTokens: -1,
      }).success,
    ).toBe(false)
  })

  it('parses every claim kind and requires its shared fields', () => {
    for (const claim of [
      quotedClaim(),
      paraphraseClaim(),
      inferenceClaim(),
      negativeClaim(),
      framingClaim(),
    ]) {
      expect(agentSessionClaimSchema.safeParse(claim).success).toBe(true)
      for (const field of ['claimId', 'text', 'check'])
        expect(
          agentSessionClaimSchema.safeParse(without(claim, field)).success,
        ).toBe(false)
    }
  })

  it('requires the evidence or dependency field for each grounded claim kind', () => {
    for (const [claim, field] of [
      [quotedClaim(), 'evidenceId'],
      [paraphraseClaim(), 'evidenceIds'],
      [inferenceClaim(), 'restsOn'],
      [negativeClaim(), 'searchIds'],
    ] as const)
      expect(
        agentSessionClaimSchema.safeParse(without(claim, field)).success,
      ).toBe(false)
  })

  it('rejects a quotation whose quote does not occur in its text', () => {
    expect(agentSessionClaimSchema.safeParse(quotedClaim()).success).toBe(true)
    expect(
      agentSessionClaimSchema.safeParse(quotedClaim({ quote: 'missing' }))
        .success,
    ).toBe(false)
  })

  it('defaults claim use to support and accepts reported speech', () => {
    expect(agentSessionClaimSchema.parse(quotedClaim())).toMatchObject({
      use: 'support',
    })
    expect(
      agentSessionClaimSchema.safeParse(quotedClaim({ use: 'reported' }))
        .success,
    ).toBe(true)
    expect(
      agentSessionClaimSchema.safeParse(quotedClaim({ use: 'unknown' }))
        .success,
    ).toBe(false)
  })

  it('accepts search records and removed claims only with at least one entry', () => {
    expect(agentDeliverableBlockSchema.safeParse(searchRecord).success).toBe(
      true,
    )
    expect(
      agentDeliverableBlockSchema.safeParse({
        ...searchRecord,
        searches: [],
      }).success,
    ).toBe(false)
    expect(
      agentDeliverableBlockSchema.safeParse({
        kind: 'removed_claims',
        items: [{ text: 'Removed claim.', reason: 'unsupported' }],
      }).success,
    ).toBe(true)
    expect(
      agentDeliverableBlockSchema.safeParse({
        kind: 'removed_claims',
        items: [],
      }).success,
    ).toBe(false)
  })

  it('accepts case-law paragraph and search evidence with strict fields', () => {
    expect(
      agentSessionEvidenceSchema.safeParse({
        kind: 'case_law_paragraph',
        evidenceId: 'case-1:p:2',
        authorityId: 'case-1',
        title: 'A v B',
        neutralCitation: '[2024] UKSC 1',
        paragraphNumber: 2,
        court: 'UKSC',
        decisionDate: '2024-01-31',
        speaker: 'Lord Example',
        passageType: 'reasoning',
        treatmentStatus: 'no_adverse',
        treatmentNote: null,
      }).success,
    ).toBe(true)
    expect(agentSessionEvidenceSchema.safeParse(searchEvidence).success).toBe(
      true,
    )
    expect(
      agentSessionEvidenceSchema.safeParse({
        ...searchEvidence,
        hitCount: -1,
      }).success,
    ).toBe(false)
  })

  it('rejects duplicate claim ids across all deliverable blocks', () => {
    expect(
      agentSessionRunSchema.safeParse(
        completedRun({
          deliverables: [
            { kind: 'prose', claims: [quotedClaim()] },
            {
              kind: 'table',
              headers: ['Finding'],
              rows: [[quotedClaim()]],
            },
          ],
        }),
      ).success,
    ).toBe(false)
  })

  it('accepts inference chains that reach a supporting quotation', () => {
    expect(
      agentSessionRunSchema.safeParse(
        runWithClaims([
          quotedClaim(),
          inferenceClaim(),
          inferenceClaim({
            claimId: 'inference_2',
            restsOn: ['inference_1'],
          }),
        ]),
      ).success,
    ).toBe(true)
  })

  it('rejects unknown, circular, and ungrounded inference dependencies', () => {
    const cases = [
      [quotedClaim(), inferenceClaim({ restsOn: ['missing', 'claim_1'] })],
      [quotedClaim(), inferenceClaim({ restsOn: ['inference_1', 'claim_1'] })],
      [
        inferenceClaim({ restsOn: ['inference_2'] }),
        inferenceClaim({
          claimId: 'inference_2',
          restsOn: ['inference_1'],
        }),
      ],
      [
        quotedClaim(),
        inferenceClaim({ restsOn: ['inference_2', 'claim_1'] }),
        inferenceClaim({
          claimId: 'inference_2',
          restsOn: ['inference_1'],
        }),
      ],
      [framingClaim(), inferenceClaim({ restsOn: ['framing_1'] })],
    ]
    for (const claims of cases)
      expect(
        agentSessionRunSchema.safeParse(runWithClaims(claims)).success,
      ).toBe(false)
  })

  it('does not treat reported speech as support for an inference', () => {
    expect(
      agentSessionRunSchema.safeParse(
        runWithClaims([quotedClaim({ use: 'reported' }), inferenceClaim()]),
      ).success,
    ).toBe(false)
    expect(
      agentSessionRunSchema.safeParse(
        runWithClaims([
          paraphraseClaim({ use: 'reported' }),
          inferenceClaim({ restsOn: ['claim_2'] }),
        ]),
      ).success,
    ).toBe(false)
    expect(
      agentSessionRunSchema.safeParse(
        runWithClaims([
          quotedClaim({ use: 'reported' }),
          paraphraseClaim(),
          inferenceClaim({ restsOn: ['claim_1', 'claim_2'] }),
        ]),
      ).success,
    ).toBe(true)
  })

  it('requires every claim citation to refer to supplied evidence', () => {
    expect(agentSessionRunSchema.safeParse(completedRun()).success).toBe(true)
    for (const claim of [
      quotedClaim({ evidenceId: 'missing' }),
      paraphraseClaim({ evidenceIds: ['missing'] }),
      negativeClaim({ searchIds: ['missing'] }),
    ])
      expect(
        agentSessionRunSchema.safeParse(runWithClaims([claim])).success,
      ).toBe(false)
    expect(
      agentSessionRunSchema.safeParse(
        runWithClaims([negativeClaim()], { evidence: [searchEvidence] }),
      ).success,
    ).toBe(true)
  })

  it('requires table rows to match the header count', () => {
    expect(
      agentSessionRunSchema.safeParse(
        completedRun({
          deliverables: [
            {
              kind: 'table',
              headers: ['Finding', 'Source'],
              rows: [[quotedClaim()]],
            },
          ],
        }),
      ).success,
    ).toBe(false)
  })

  it('requires a search record when a run completes for insufficient evidence', () => {
    expect(
      agentSessionRunSchema.safeParse(
        completedRun({
          stopReason: 'insufficient_evidence',
          deliverables: [],
          evidence: [],
        }),
      ).success,
    ).toBe(false)
    expect(
      agentSessionRunSchema.safeParse(
        completedRun({
          stopReason: 'insufficient_evidence',
          deliverables: [searchRecord],
          evidence: [searchEvidence],
        }),
      ).success,
    ).toBe(true)
  })

  it('requires every claim on a completed run to carry a finished check', () => {
    expect(
      agentSessionRunSchema.safeParse(
        runWithClaims([quotedClaim({ check: null })]),
      ).success,
    ).toBe(false)
  })

  it('accepts optional model check status values and keeps unknown keys rejected', () => {
    expect(
      agentSessionRunSchema.safeParse(
        runWithClaims([
          quotedClaim({
            check: { deterministic: 'passed', model: null },
          }),
        ]),
      ).success,
    ).toBe(true)
    for (const modelCheckStatus of [
      'unconfirmed',
      'skipped',
      'not_needed',
    ] as const) {
      expect(
        agentSessionRunSchema.safeParse(
          runWithClaims([
            quotedClaim({
              check: {
                deterministic: 'passed',
                model: null,
                modelCheckStatus,
              },
            }),
          ]),
        ).success,
      ).toBe(true)
    }
    expect(
      agentSessionRunSchema.safeParse(
        runWithClaims([
          quotedClaim({
            check: {
              deterministic: 'passed',
              model: null,
              modelCheckStatus: 'unknown',
            },
          }),
        ]),
      ).success,
    ).toBe(false)
    expect(
      agentSessionRunSchema.safeParse(
        runWithClaims([
          quotedClaim({
            check: {
              deterministic: 'passed',
              model: null,
              extra: true,
            },
          }),
        ]),
      ).success,
    ).toBe(false)
  })

  it('accepts the new failure reasons and keeps the legacy reasons', () => {
    for (const stopReason of [
      'weak_evidence',
      'model_unavailable',
      'system_error',
      'limit_exceeded',
      'provider_quota_exhausted',
    ])
      expect(
        agentSessionRunSchema.safeParse({
          ...runBase,
          status: 'failed',
          stopReason,
          message: 'The run failed.',
        }).success,
      ).toBe(true)
  })

  it('accepts declared matter-text redaction without requiring it', () => {
    expect(
      agentSessionRunSchema.safeParse(
        completedRun({ matterTextRedaction: 'pseudonymised' }),
      ).success,
    ).toBe(true)
    expect(
      agentSessionRunSchema.safeParse(
        completedRun({ matterTextRedaction: 'hidden' }),
      ).success,
    ).toBe(false)
  })

  it('accepts structural edit counts while keeping approval payloads bound to a base version', () => {
    expect(
      agentDeliverableBlockSchema.safeParse({
        kind: 'document_change_set',
        documentId: 'doc_1',
        baseVersionId: 'ver_1',
        trackedCount: 2,
        untrackedStructuralCount: 1,
      }).success,
    ).toBe(true)
    expect(
      agentDeliverableBlockSchema.safeParse({
        kind: 'document_change_set',
        documentId: 'doc_1',
        baseVersionId: 'ver_1',
        trackedCount: -1,
        untrackedStructuralCount: 1,
      }).success,
    ).toBe(false)
    expect(
      pendingApprovalSummarySchema.safeParse({
        id: 'approval_1',
        kind: 'document_changes',
        payloadSha256: approvalHash,
        baseVersionId: 'ver_1',
        expiresAt: timestamp,
      }).success,
    ).toBe(true)
    expect(
      pendingApprovalSummarySchema.safeParse({
        id: 'approval_1',
        kind: 'document_changes',
        payloadSha256: approvalHash,
        baseVersionId: null,
        expiresAt: timestamp,
      }).success,
    ).toBe(false)
    expect(
      pendingApprovalSummarySchema.safeParse({
        id: 'approval_1',
        kind: 'mcp_egress',
        payloadSha256: approvalHash,
        baseVersionId: null,
        expiresAt: timestamp,
      }).success,
    ).toBe(true)
  })

  it('requires idempotency and the expected payload digest for session writes', () => {
    expect(
      agentSessionCreateRequestSchema.safeParse({
        matterId: null,
        title: 'New session',
        mode: 'auto_tracked',
        idempotencyKey: key,
      }).success,
    ).toBe(true)
    expect(
      agentSessionCreateRequestSchema.safeParse({
        matterId: null,
        title: 'New session',
        mode: 'auto_tracked',
      }).success,
    ).toBe(false)
    expect(
      agentSessionTurnRequestSchema.safeParse({
        kind: 'steer',
        text: 'Change the approach.',
        idempotencyKey: key,
      }).success,
    ).toBe(true)
    expect(
      agentSessionAttachMatterRequestSchema.safeParse({
        matterId: 'matter_1',
        idempotencyKey: key,
      }).success,
    ).toBe(true)
    expect(
      agentApprovalDecisionRequestSchema.safeParse({
        decision: 'approve',
        idempotencyKey: key,
        expectedPayloadSha256: approvalHash,
      }).success,
    ).toBe(true)
    expect(
      agentApprovalDecisionRequestSchema.safeParse({
        decision: 'approve',
        idempotencyKey: key,
        expectedPayloadSha256: 'not-a-digest',
      }).success,
    ).toBe(false)
  })
})
