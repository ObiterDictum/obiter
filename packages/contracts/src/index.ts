import { z } from 'zod'
import { personAttributionSchema } from './person'

export * from './access-request'
export * from './account'
export * from './agent-api'
export * from './agent-diagram'
export * from './agent-mcp'
export * from './agent-memory'
export * from './agent-presence'
export * from './agent-sandbox'
export * from './agent-run'
export * from './agent-settings'
export * from './agent-models'
export * from './agent-trace'
export * from './api-error'
export * from './authority-map'
export * from './defined-terms'
export * from './document-collaboration'
export * from './document-comments'
export * from './document-compare'
export * from './document-edit'
export * from './document-edit-request'
export * from './document-edit-shared'
export * from './document-edit-structural'
export * from './document-lineage'
export * from './document-markings'
export * from './document-model'
export * from './redaction-word-layout'
export * from './document-name'
export * from './document-tracked-changes'
export * from './legal-search'
export * from './legislation-paths'
export * from './legislation-reader'
export * from './legislation-act-text-query'
export * from './legislation-search-hit'
export * from './neutral-citation'
export * from './organisation'
export * from './matter'
export * from './person'
export * from './saved-sources'
export * from './two-factor'
export * from './xml-text'
export * from './verification'

export type AppPlatform = 'web' | 'desktop'

export const dataRegionSchema = z.enum(['eu'])
export type DataRegion = z.infer<typeof dataRegionSchema>

export const matterAccessLevelSchema = z.enum(['view', 'edit'])
export type MatterAccessLevel = z.infer<typeof matterAccessLevelSchema>

export const matterAccessDecisionSchema = z.enum(['view', 'edit', 'denied'])
export type MatterAccessDecision = z.infer<typeof matterAccessDecisionSchema>

export const matterShareGrantSchema = z.object({
  id: z.string().min(1),
  matterId: z.string().min(1),
  granteeUserId: z.string().min(1),
  accessLevel: matterAccessLevelSchema,
  createdBy: z.string().min(1),
  createdAt: z.string().datetime({ offset: true }),
})
export type MatterShareGrant = z.infer<typeof matterShareGrantSchema>

export const matterShareCreateRequestSchema = z.object({
  granteeUserId: z.string().min(1),
  accessLevel: matterAccessLevelSchema,
})
export type MatterShareCreateRequest = z.infer<
  typeof matterShareCreateRequestSchema
>

export const matterShareListResponseSchema = z.object({
  ownerUserId: z.string().min(1),
  owner: personAttributionSchema.optional(),
  shares: z.array(matterShareGrantSchema),
})
export type MatterShareListResponse = z.infer<
  typeof matterShareListResponseSchema
>

export const matterShareCreateResponseSchema = z.object({
  share: matterShareGrantSchema,
})
export type MatterShareCreateResponse = z.infer<
  typeof matterShareCreateResponseSchema
>

export const matterShareUpdateRequestSchema = z.object({
  accessLevel: matterAccessLevelSchema,
})
export type MatterShareUpdateRequest = z.infer<
  typeof matterShareUpdateRequestSchema
>

export const matterShareUpdateResponseSchema = z.object({
  share: matterShareGrantSchema,
})
export type MatterShareUpdateResponse = z.infer<
  typeof matterShareUpdateResponseSchema
>

export const matterShareRevokeRequestSchema = z.object({
  shareId: z.string().min(1),
})
export type MatterShareRevokeRequest = z.infer<
  typeof matterShareRevokeRequestSchema
>

export const matterShareRevokeResponseSchema = z.object({
  revoked: z.literal(true),
  shareId: z.string().min(1),
})
export type MatterShareRevokeResponse = z.infer<
  typeof matterShareRevokeResponseSchema
>

export const documentStatusSchema = z.enum([
  'queued',
  'processing',
  'ready',
  'failed',
  'needs_review',
])
export type DocumentStatus = z.infer<typeof documentStatusSchema>

export const syncStateSchema = z.enum([
  'local_only',
  'queued',
  'syncing',
  'synced',
  'conflict',
  'failed',
])
export type SyncState = z.infer<typeof syncStateSchema>

export const outputStatusSchema = z.enum([
  'queued',
  'generating',
  'ready',
  'failed',
])
export type OutputStatus = z.infer<typeof outputStatusSchema>

export const outputTypeSchema = z.enum([
  'document_text',
  'upload_receipt',
  'processing_log',
  'redaction_report',
  'redaction_output',
  'verification_report',
  'research_memo',
])
export type OutputType = z.infer<typeof outputTypeSchema>

export const spanCategorySchema = z.enum([
  'person_name',
  'email',
  'phone',
  'address',
  'date',
  'government_id',
  'account_number',
  'passport',
  'drivers_license',
  'url',
  'ip_address',
  'national_insurance',
  'case_reference',
  'organisation_name',
  'secret',
])
export type SpanCategory = z.infer<typeof spanCategorySchema>

export const spanSourceSchema = z.enum([
  'rampart_model',
  'rampart_deterministic',
  'uk_supplement',
])
export type SpanSource = z.infer<typeof spanSourceSchema>

export const redactionDetectionProgressSchema = z
  .object({
    completed: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
  })
  .refine(
    (progress) => progress.completed <= progress.total,
    'Completed sections cannot exceed the total.',
  )
export type RedactionDetectionProgress = z.infer<
  typeof redactionDetectionProgressSchema
>

export const redactionRunStatusSchema = z.enum([
  'pending',
  'detecting',
  'ready_for_review',
  'reviewing',
  'finalized',
  'failed',
])
export type RedactionRunStatus = z.infer<typeof redactionRunStatusSchema>

export const detectionModeSchema = z.enum([
  'model+supplement',
  'heuristics+supplement',
  'unknown',
])
export type DetectionMode = z.infer<typeof detectionModeSchema>

export const redactionPolicyModeSchema = z.enum([
  'internal_ai_minimisation',
  'external_sharing',
])
export type RedactionPolicyMode = z.infer<typeof redactionPolicyModeSchema>

export const spanConfidenceSchema = z.enum(['high', 'medium', 'low'])
export type SpanConfidence = z.infer<typeof spanConfidenceSchema>

export const spanSuggestionSchema = z.enum(['redact', 'keep'])
export type SpanSuggestion = z.infer<typeof spanSuggestionSchema>

export const spanDecisionSchema = z.enum([
  'accept',
  'reject',
  'override_redact',
  'override_keep',
  'pseudonymise',
])
export type SpanDecision = z.infer<typeof spanDecisionSchema>

export const outputModeSchema = z.enum(['redacted', 'pseudonymised'])
export type OutputMode = z.infer<typeof outputModeSchema>

const finiteNumberSchema = z.number().finite()
const nonNegativeFiniteNumberSchema = finiteNumberSchema.nonnegative()
const positiveFiniteNumberSchema = finiteNumberSchema.positive()

export const documentTextLayoutSegmentSchema = z
  .object({
    start: z.number().int().nonnegative(),
    end: z.number().int().positive(),
    pageIndex: z.number().int().nonnegative(),
    x: finiteNumberSchema,
    y: finiteNumberSchema,
    width: nonNegativeFiniteNumberSchema,
    height: positiveFiniteNumberSchema,
    ascent: nonNegativeFiniteNumberSchema.optional(),
    descent: nonNegativeFiniteNumberSchema.optional(),
    advances: z.array(nonNegativeFiniteNumberSchema).optional(),
    glyphWidthOverrides: z
      .record(
        z.string().regex(/^(?:0|[1-9]\d*)$/u),
        nonNegativeFiniteNumberSchema,
      )
      .optional(),
    baselineX: finiteNumberSchema.optional(),
    baselineY: finiteNumberSchema.optional(),
  })
  .superRefine((segment, context) => {
    const length = segment.end - segment.start
    if (length <= 0) {
      context.addIssue({
        code: 'custom',
        path: ['end'],
        message: 'Layout segment end must be greater than start.',
      })
    }
    if (segment.advances && segment.advances.length !== length) {
      context.addIssue({
        code: 'custom',
        path: ['advances'],
        message: 'advances must contain one entry per layout character.',
      })
    }
    for (const index of Object.keys(segment.glyphWidthOverrides ?? {})) {
      if (Number(index) >= length) {
        context.addIssue({
          code: 'custom',
          path: ['glyphWidthOverrides', index],
          message: 'Glyph width override index is out of range.',
        })
      }
    }
    if (
      (segment.baselineX === undefined) !==
      (segment.baselineY === undefined)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['baselineX'],
        message: 'Layout baseline direction must include both components.',
      })
    }
    if (
      segment.baselineX !== undefined &&
      segment.baselineY !== undefined &&
      Math.abs(Math.hypot(segment.baselineX, segment.baselineY) - 1) > 0.01
    ) {
      context.addIssue({
        code: 'custom',
        path: ['baselineX'],
        message: 'Layout baseline direction must be a unit vector.',
      })
    }
  })

export type DocumentTextLayoutSegment = z.infer<
  typeof documentTextLayoutSegmentSchema
>

const documentTextLayoutPageSchema = z.object({
  width: positiveFiniteNumberSchema,
  height: positiveFiniteNumberSchema,
})

export const documentTextLayoutSchema = z
  .object({
    version: z.union([z.literal(1), z.literal(2)]),
    pages: z.array(documentTextLayoutPageSchema).min(1),
    segments: z.array(documentTextLayoutSegmentSchema),
  })
  .superRefine((layout, context) => {
    layout.segments.forEach((segment, index) => {
      if (segment.pageIndex >= layout.pages.length) {
        context.addIssue({
          code: 'custom',
          path: ['segments', index, 'pageIndex'],
          message: 'Layout segment page index is out of range.',
        })
      }
      if (
        layout.version === 2 &&
        (segment.advances === undefined ||
          segment.glyphWidthOverrides === undefined)
      ) {
        context.addIssue({
          code: 'custom',
          path: ['segments', index, 'glyphWidthOverrides'],
          message:
            'Version 2 geometry requires placement advances and glyph width overrides.',
        })
      }
      if (
        layout.version === 1 &&
        (segment.glyphWidthOverrides !== undefined ||
          segment.baselineX !== undefined ||
          segment.baselineY !== undefined)
      ) {
        context.addIssue({
          code: 'custom',
          path: ['segments', index],
          message: 'Version 1 segments cannot contain version 2 geometry.',
        })
      }
    })
  })

export type DocumentTextLayout = z.infer<typeof documentTextLayoutSchema>

export const documentPdfViewResponseSchema = z.object({
  documentId: z.string().min(1),
  versionId: z.string().min(1),
  versionNumber: z.number().int().positive(),
  text: z.string(),
  layout: documentTextLayoutSchema,
})
export type DocumentPdfViewResponse = z.infer<
  typeof documentPdfViewResponseSchema
>

export const documentTextResponseSchema = z.object({
  documentId: z.string().min(1),
  versionId: z.string().min(1),
  versionNumber: z.number().int().positive(),
  text: z.string(),
})
export type DocumentTextResponse = z.infer<typeof documentTextResponseSchema>

export const recentlyOpenedDocumentSchema = z.object({
  documentId: z.string().min(1),
  matterId: z.string().min(1),
  matterName: z.string().min(1),
  filename: z.string().min(1),
  openedAt: z.string().datetime({ offset: true }),
})
export type RecentlyOpenedDocument = z.infer<
  typeof recentlyOpenedDocumentSchema
>

export const recentlyOpenedDocumentResponseSchema = z.object({
  document: recentlyOpenedDocumentSchema.nullable(),
})
export type RecentlyOpenedDocumentResponse = z.infer<
  typeof recentlyOpenedDocumentResponseSchema
>

export const documentOpenResponseSchema = z.object({
  documentId: z.string().min(1),
  openedAt: z.string().datetime({ offset: true }),
})
export type DocumentOpenResponse = z.infer<typeof documentOpenResponseSchema>

export const citationTargetSchema = z.object({
  documentId: z.string().min(1),
  matterId: z.string().min(1),
  matterName: z.string().min(1),
  filename: z.string().min(1),
  fileType: z.string().min(1),
  openedAt: z.string().datetime({ offset: true }),
  canEdit: z.boolean(),
})
export type CitationTarget = z.infer<typeof citationTargetSchema>

export const citationTargetsResponseSchema = z.object({
  documents: z.array(citationTargetSchema),
})
export type CitationTargetsResponse = z.infer<
  typeof citationTargetsResponseSchema
>

export const redactionFinalizeInputSchema = z.object({
  outputMode: outputModeSchema,
  degradedDetectionAcknowledged: z.boolean().optional(),
  unknownDetectionAcknowledged: z.boolean().optional(),
})
export type RedactionFinalizeInput = z.infer<
  typeof redactionFinalizeInputSchema
>

export const redactionOutputResponseSchema = z.object({
  mimeType: z.string().min(1),
  filename: z.string().min(1),
  text: z.string().nullable(),
  outputId: z.string().min(1).nullable(),
  sha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/u)
    .nullable(),
  securePdf: z.boolean(),
})
export type RedactionOutputResponse = z.infer<
  typeof redactionOutputResponseSchema
>

export const redactionReturnRequestSchema = z
  .object({
    baseVersionId: z.string().min(1).max(255),
  })
  .strict()
export type RedactionReturnRequest = z.infer<
  typeof redactionReturnRequestSchema
>

export const redactionReturnResponseSchema = z
  .object({
    status: z.enum(['returned', 'already_returned']),
    documentId: z.string().min(1),
    versionId: z.string().min(1),
    versionNumber: z.number().int().positive(),
  })
  .strict()
export type RedactionReturnResponse = z.infer<
  typeof redactionReturnResponseSchema
>

export const redactionSaveToMatterRequestSchema = z
  .object({ matterId: z.string().min(1).max(255) })
  .strict()
export type RedactionSaveToMatterRequest = z.infer<
  typeof redactionSaveToMatterRequestSchema
>

export const redactionSaveToMatterResponseSchema = z
  .object({
    status: z.enum(['saved', 'already_saved']),
    matterId: z.string().min(1),
    documentId: z.string().min(1),
    versionId: z.string().min(1),
    versionNumber: z.number().int().positive(),
  })
  .strict()
export type RedactionSaveToMatterResponse = z.infer<
  typeof redactionSaveToMatterResponseSchema
>

export type Tone = 'ink' | 'sage' | 'amber' | 'rust'

export {
  createCanonicalCasePath,
  resolveCaseDocumentIdFromSlug,
} from './case-paths'
export { planTextRevision } from './text-revision-plan'
export * from './organisation-update-policy'

export * from './feedback'
export * from './welcome-guide'

export const documentVersionRestoreRequestSchema = z.object({
  expectedCurrentVersionId: z.string().min(1).max(255),
})
export type DocumentVersionRestoreRequest = z.infer<
  typeof documentVersionRestoreRequestSchema
>
export const documentVersionRestoreResponseSchema = z.object({
  documentId: z.string().min(1),
  versionId: z.string().min(1),
  versionNumber: z.number().int().positive(),
})
export type DocumentVersionRestoreResponse = z.infer<
  typeof documentVersionRestoreResponseSchema
>

export {
  judgmentPageSchema,
  judgmentPaginationSchema,
  type JudgmentPage,
} from './legal-search'
export * from './error-reports'
export * from './agent-connections'
export * from './audit'
export * from './discord-integration'
export * from './entitlements'
export * from './ethical-walls'
export * from './matter-chronology'
export * from './traces'
