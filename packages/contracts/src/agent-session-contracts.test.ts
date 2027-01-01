import { describe, expect, it } from 'bun:test'
import {
  agentDeliverableBlockSchema,
  agentSessionClaimSchema,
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
  runWithClaims,
  searchEvidence,
  searchRecord,
  timestamp,
} from './agent-session-test-fixtures'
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
})
