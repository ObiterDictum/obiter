import { describe, expect, it } from 'bun:test'
import { verificationRunSchema } from './verification'

describe('verification contracts', () => {
  it('marks a run stale only through the dedicated flag, not by retargeting', () => {
    const run = verificationRunSchema.parse({
      id: 'vrun_1',
      organisationId: 'org_1',
      matterId: 'mtr_1',
      documentId: 'doc_1',
      documentVersionId: 'ver_1',
      status: 'completed',
      failureCode: null,
      createdBy: 'usr_1',
      createdAt: '2026-09-14T00:00:00.000Z',
      startedAt: '2026-09-14T00:00:01.000Z',
      completedAt: '2026-09-14T00:00:02.000Z',
      summary: {
        findingCount: 0,
        flaggedCount: 0,
        reviewRequiredCount: 0,
        notCheckedCount: 0,
        dismissedCount: 0,
      },
      documentCurrentVersionId: 'ver_2',
      stale: true,
    })
    expect(run.documentVersionId).toBe('ver_1')
    expect(run.stale).toBe(true)
  })
})
