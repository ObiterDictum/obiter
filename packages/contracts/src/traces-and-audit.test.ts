import { describe, expect, it } from 'bun:test'
import {
  auditEventListResponseSchema,
  auditEventSchema,
  auditExportManifestSchema,
  modelCallTraceListResponseSchema,
  modelCallTraceSchema,
} from './index'

const HASH_A = 'a'.repeat(64)
const HASH_B = 'b'.repeat(64)

describe('unified model call trace contracts', () => {
  it('validates content-free model call traces across modules', () => {
    const trace = modelCallTraceSchema.parse({
      id: 'mct_1',
      organisationId: 'org_1',
      userId: 'u_1',
      matterId: 'm_1',
      moduleId: 'verify',
      operation: 'verify_citation_check',
      runId: 'vr_1',
      provider: 'anthropic',
      model: 'claude-sonnet-4',
      modelSnapshot: 'claude-sonnet-4-20260101',
      routeOwner: 'managed_eu',
      inputDataClass: 'matter_private',
      outputDataClass: 'matter_private',
      promptSha256: HASH_A,
      outputSha256: HASH_B,
      inputTokens: 1200,
      outputTokens: 340,
      cachedTokens: 400,
      costMicros: 5400,
      latencyMs: 920,
      outcome: 'ok',
      refusalCode: null,
      errorCode: null,
      evidenceIds: ['ev_1', 'ev_2'],
      verificationPassed: true,
      pseudonymised: true,
      pseudonymMapId: 'pmap_m_1_v1',
      fallbackUsed: false,
      createdAt: '2026-06-01T12:00:00Z',
    })
    expect(trace.moduleId).toBe('verify')
    expect(trace.pseudonymMapId).toBe('pmap_m_1_v1')
    expect(
      modelCallTraceListResponseSchema.parse({
        traces: [trace],
        nextCursor: null,
      }).traces,
    ).toHaveLength(1)
  })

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

describe('universal audit and export manifest contracts', () => {
  it('validates edit audit events and tamper-evident export manifests', () => {
    const event = auditEventSchema.parse({
      id: 'aud_1',
      organisationId: 'org_1',
      actorUserId: 'u_1',
      actorName: 'A. Lawyer',
      matterId: 'm_1',
      entityType: 'document_version',
      entityId: 'dv_2',
      action: 'document.version_saved',
      surface: 'word_addin',
      beforeSha256: HASH_A,
      afterSha256: HASH_B,
      diffSummary: {
        paragraphsModified: 3,
        trackedChangesAccepted: 1,
      },
      requestId: 'req_1',
      createdAt: '2026-06-01T12:05:00Z',
    })
    expect(
      auditEventListResponseSchema.parse({
        events: [event],
        nextCursor: 'aud_1',
      }).nextCursor,
    ).toBe('aud_1')

    const manifest = auditExportManifestSchema.parse({
      version: 'audit-export-v1',
      organisationId: 'org_1',
      matterId: 'm_1',
      exportedByUserId: 'u_1',
      exportedAt: '2026-06-01T12:10:00Z',
      entries: [
        {
          path: 'documents/contract-v2.docx',
          sha256: HASH_B,
          byteLength: 48210,
          softDeleted: false,
        },
      ],
      signatureAlgorithm: 'ed25519',
      signatureBase64: 'c2lnbmF0dXJl',
      keyId: 'k_2026_01',
    })
    expect(manifest.entries).toHaveLength(1)
  })
})
