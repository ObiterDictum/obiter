import { describe, expect, it } from 'bun:test'
import {
  agentApprovalDecisionRequestSchema,
  agentApprovalDetailResponseSchema,
  matterActionSchema,
  type AgentApprovalDetailResponse,
} from './index'

const payloadSha256 = 'a'.repeat(64)
const idempotencyKey = '11111111-1111-4111-8111-111111111111'
const expiresAt = '2026-12-25T18:30:00.000Z'

const createMatterApproval: AgentApprovalDetailResponse = {
  approval: {
    id: 'apr_create_1',
    runId: 'run_1',
    status: 'pending',
    payloadSha256,
    expiresAt,
    action: {
      kind: 'create_matter',
      matter: {
        name: 'Synthetic lease dispute',
        clientReference: 'SYN-1',
        description: null,
        primaryJurisdiction: 'England and Wales',
        legalDomains: ['Property'],
      },
    },
    result: null,
  },
}

const chronologyApproval: AgentApprovalDetailResponse = {
  approval: {
    id: 'apr_chronology_1',
    runId: 'run_1',
    status: 'pending',
    payloadSha256,
    expiresAt,
    action: {
      kind: 'add_chronology_events',
      matterId: 'mtr_1',
      matterName: 'Synthetic lease dispute',
      events: [
        {
          eventDate: '2025-03-01',
          datePrecision: 'exact',
          category: 'event',
          title: 'Synthetic letter sent',
          summary: 'Synthetic summary',
          uncertain: false,
          sourceDocumentId: 'doc_1',
          sourceVersionId: 'ver_1',
          sourceExcerpt: 'Synthetic letter, page 1',
        },
        {
          eventDate: '2025-04',
          datePrecision: 'month',
          category: 'hearing',
          title: 'Synthetic hearing',
          uncertain: false,
          sourceDocumentId: null,
          sourceVersionId: null,
        },
      ],
    },
    result: null,
  },
}

const sourcesApproval: AgentApprovalDetailResponse = {
  approval: {
    id: 'apr_sources_1',
    runId: 'run_1',
    status: 'pending',
    payloadSha256,
    expiresAt,
    action: {
      kind: 'save_sources',
      matterId: 'mtr_1',
      matterName: 'Synthetic lease dispute',
      sources: [
        {
          kind: 'judgment',
          sourceId: 'matter-action-held',
          title: 'Synthetic v Example',
          citation: '[2026] UKSC 901',
          sourceUrl: 'https://example.test/judgment',
        },
        {
          kind: 'legislation',
          sourceId: 'ukpga/2087/16/section/4',
          title: 'Synthetic Matters Act 2087',
          citation: 's. 4',
          sourceUrl: 'https://example.test/act',
        },
      ],
    },
    result: null,
  },
}

describe('matter action approval contracts', () => {
  it('parses the three pending matter action payloads returned by the approval endpoint', () => {
    expect(
      agentApprovalDetailResponseSchema.parse(createMatterApproval),
    ).toEqual(createMatterApproval)
    expect(agentApprovalDetailResponseSchema.parse(chronologyApproval)).toEqual(
      chronologyApproval,
    )
    expect(agentApprovalDetailResponseSchema.parse(sourcesApproval)).toEqual(
      sourcesApproval,
    )
  })

  it('rejects a pending approval without an action and settles with a null action', () => {
    expect(
      agentApprovalDetailResponseSchema.safeParse({
        approval: { ...createMatterApproval.approval, action: null },
      }).success,
    ).toBe(false)
    expect(
      agentApprovalDetailResponseSchema.parse({
        approval: {
          ...createMatterApproval.approval,
          status: 'approved',
          action: null,
          expiresAt: null,
          result: { matterId: 'mtr_new', recordIds: ['mtr_new'] },
        },
      }).approval.status,
    ).toBe('approved')
    expect(
      agentApprovalDetailResponseSchema.safeParse({
        approval: {
          ...createMatterApproval.approval,
          status: 'rejected',
          action: null,
          expiresAt: null,
          result: { matterId: 'mtr_new', recordIds: ['mtr_new'] },
        },
      }).success,
    ).toBe(false)
  })

  it('accepts expired and invalidated proposals without actions and rejects malformed hashes', () => {
    for (const status of ['expired', 'invalidated'] as const)
      expect(
        agentApprovalDetailResponseSchema.safeParse({
          approval: {
            ...createMatterApproval.approval,
            status,
            action: null,
            expiresAt: status === 'expired' ? expiresAt : null,
            result: null,
          },
        }).success,
      ).toBe(true)
    expect(
      agentApprovalDetailResponseSchema.safeParse({
        approval: { ...createMatterApproval.approval, payloadSha256: 'short' },
      }).success,
    ).toBe(false)
  })

  it('requires the exact expected hash and an idempotency key for approve and decline decisions', () => {
    for (const decision of ['approve', 'reject'] as const)
      expect(
        agentApprovalDecisionRequestSchema.parse({
          decision,
          idempotencyKey,
          expectedPayloadSha256: payloadSha256,
        }),
      ).toEqual({
        decision,
        idempotencyKey,
        expectedPayloadSha256: payloadSha256,
      })
    expect(
      agentApprovalDecisionRequestSchema.safeParse({
        decision: 'reject',
        idempotencyKey: 'not-a-uuid',
        expectedPayloadSha256: payloadSha256,
      }).success,
    ).toBe(false)
  })

  it('rejects unknown matter action kinds and malformed event payloads', () => {
    const chronologyAction = chronologyApproval.approval.action
    if (!chronologyAction || chronologyAction.kind !== 'add_chronology_events')
      throw new Error('Expected a chronology action fixture.')
    expect(
      matterActionSchema.safeParse({
        kind: 'delete_matter',
        matterId: 'mtr_1',
      }).success,
    ).toBe(false)
    expect(
      matterActionSchema.safeParse({
        ...chronologyAction,
        events: [{ ...chronologyAction.events[0], title: '' }],
      }).success,
    ).toBe(false)
  })
})
