import { describe, expect, it } from 'bun:test'
import {
  agentDeliverableBlockSchema,
  agentSessionRunSchema,
  agentSessionToolIdSchema,
  pendingApprovalSummarySchema,
} from './agent-run'
import {
  caseLawEvidence,
  completedRun,
  timestamp,
} from './agent-session-test-fixtures'

describe('agent diagram and staged document creation contracts', () => {
  it('accepts a diagram block when every node target and edge cites supplied evidence', () => {
    const parsed = agentSessionRunSchema.safeParse(
      completedRun({
        evidence: [caseLawEvidence],
        deliverables: [
          {
            kind: 'diagram',
            title: 'Proportionality framework',
            layout: 'hierarchy',
            nodes: [
              {
                id: 'n1',
                label: 'Leading authority',
                group: 'Authority',
                status: 'active',
                target: {
                  evidenceId: caseLawEvidence.evidenceId,
                  citation: '[2025] EWCA Civ 10',
                  pinpoint: 'para 14',
                },
              },
              {
                id: 'n2',
                label: 'Four-stage test',
                group: 'Test',
                details: [
                  {
                    badge: '01',
                    label: 'Legitimate aim',
                    description: 'Objective is sufficiently important.',
                  },
                ],
              },
            ],
            edges: [
              {
                id: 'e1',
                from: 'n1',
                to: 'n2',
                label: 'establishes',
                relation: 'primary',
                evidenceIds: [caseLawEvidence.evidenceId],
              },
            ],
          },
        ],
      }),
    )
    expect(parsed.success).toBe(true)
  })

  it('rejects a diagram block referencing unsupplied evidence', () => {
    const parsed = agentSessionRunSchema.safeParse(
      completedRun({
        evidence: [caseLawEvidence],
        deliverables: [
          {
            kind: 'diagram',
            title: 'Broken diagram',
            layout: 'graph',
            nodes: [
              {
                id: 'n1',
                label: 'Authority',
                target: { evidenceId: 'ev_missing' },
              },
            ],
            edges: [
              {
                id: 'e1',
                from: 'n1',
                to: 'n1',
                label: 'applies',
                evidenceIds: ['ev_missing'],
              },
            ],
          },
        ],
      }),
    )
    expect(parsed.success).toBe(false)
  })

  it('allows stage_matter_document tool id and document_creation approval preview without a base version', () => {
    expect(
      agentSessionToolIdSchema.safeParse('stage_matter_document').success,
    ).toBe(true)
    const approval = pendingApprovalSummarySchema.safeParse({
      id: 'approval_doc_1',
      kind: 'document_creation',
      payloadSha256: 'a'.repeat(64),
      baseVersionId: null,
      documentPreview: {
        title: 'Advice note',
        filename: 'advice-note.docx',
        sectionCount: 3,
        wordCount: 420,
      },
      expiresAt: timestamp,
    })
    expect(approval.success).toBe(true)
    expect(
      agentDeliverableBlockSchema.safeParse({
        kind: 'diagram',
        title: 'Minimal',
        layout: 'timeline',
        nodes: [{ id: 'n1', label: 'Node' }],
        edges: [],
      }).success,
    ).toBe(true)
    expect(
      agentDeliverableBlockSchema.safeParse({
        kind: 'diagram',
        title: 'Dangling edge',
        layout: 'graph',
        nodes: [{ id: 'n1', label: 'Node' }],
        edges: [
          {
            id: 'e1',
            from: 'n1',
            to: 'n_missing',
            label: 'applies',
            evidenceIds: ['ev1'],
          },
        ],
      }).success,
    ).toBe(false)
  })
})
