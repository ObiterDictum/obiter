import { describe, expect, it } from 'bun:test'
import {
  matterExportPackResponseSchema,
  matterTimeTrailResponseSchema,
} from './matter-tools'

describe('matter-tools contracts', () => {
  it('validates a passive time trail response', () => {
    const parsed = matterTimeTrailResponseSchema.parse({
      matterId: 'mat_1',
      matterName: 'Acme v Beta',
      days: [
        {
          date: '2026-06-18',
          eventCount: 5,
          firstActivityAt: '2026-06-18T09:15:00Z',
          lastActivityAt: '2026-06-18T16:40:00Z',
          draftNarrative:
            'Reviewed and edited matter documents (3 updates); updated chronology (2 entries).',
          activities: [
            {
              action: 'document.version_saved',
              label: 'Document updates',
              count: 3,
            },
            {
              action: 'chronology.event_created',
              label: 'Chronology updates',
              count: 2,
            },
          ],
        },
      ],
    })
    expect(parsed.days).toHaveLength(1)
    expect(parsed.days[0]?.eventCount).toBe(5)
  })

  it('validates a signed client/court export pack response', () => {
    const hash = 'a'.repeat(64)
    const parsed = matterExportPackResponseSchema.parse({
      version: 'matter-export-pack-v1',
      organisationId: 'org_1',
      matterId: 'mat_1',
      matterName: 'Acme v Beta',
      generatedByUserId: 'usr_1',
      generatedAt: '2026-06-18T17:00:00Z',
      internalMetadataStripped: true,
      documents: [
        {
          documentId: 'doc_1',
          versionId: 'ver_1',
          filename: 'Particulars of Claim.docx',
          fileType: 'docx',
          versionNumber: 2,
          contentSha256: hash,
          updatedAt: '2026-06-18T10:00:00Z',
        },
      ],
      redactionSchedule: [
        {
          runId: 'red_1',
          sourceFilename: 'Witness Statement.pdf',
          status: 'completed',
          appliedCount: 12,
          completedAt: '2026-06-18T11:30:00Z',
        },
      ],
      verificationReport: [
        {
          runId: 'ver_run_1',
          status: 'completed',
          totalCitations: 6,
          verifiedCount: 5,
          flaggedCount: 1,
          createdAt: '2026-06-18T12:00:00Z',
        },
      ],
      aiProvenanceSummary: {
        totalModelCalls: 4,
        pseudonymisedCalls: 4,
      },
      manifestSha256: hash,
      signatureAlgorithm: 'ed25519',
      signatureBase64: 'c2lnbmF0dXJl',
      keyId: 'ed25519_abc123',
    })
    expect(parsed.documents).toHaveLength(1)
    expect(parsed.signatureAlgorithm).toBe('ed25519')
  })
})
