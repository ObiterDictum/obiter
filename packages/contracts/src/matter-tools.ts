import { z } from 'zod'

export const timeTrailActivityBreakdownSchema = z
  .object({
    action: z.string().min(1),
    label: z.string().min(1),
    count: z.number().int().positive(),
  })
  .strict()
export type TimeTrailActivityBreakdown = z.infer<
  typeof timeTrailActivityBreakdownSchema
>

export const passiveTimeTrailDaySchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),
    eventCount: z.number().int().positive(),
    firstActivityAt: z.string().datetime({ offset: true }),
    lastActivityAt: z.string().datetime({ offset: true }),
    draftNarrative: z.string().min(1).max(2000),
    activities: z.array(timeTrailActivityBreakdownSchema),
  })
  .strict()
export type PassiveTimeTrailDay = z.infer<typeof passiveTimeTrailDaySchema>

export const matterTimeTrailResponseSchema = z
  .object({
    matterId: z.string().min(1),
    matterName: z.string().min(1),
    days: z.array(passiveTimeTrailDaySchema),
  })
  .strict()
export type MatterTimeTrailResponse = z.infer<
  typeof matterTimeTrailResponseSchema
>

export const exportPackDocumentEntrySchema = z
  .object({
    documentId: z.string().min(1),
    versionId: z.string().min(1),
    filename: z.string().min(1),
    fileType: z.string().min(1),
    versionNumber: z.number().int().positive(),
    contentSha256: z.string().regex(/^[0-9a-f]{64}$/u),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict()
export type ExportPackDocumentEntry = z.infer<
  typeof exportPackDocumentEntrySchema
>

export const exportPackRedactionEntrySchema = z
  .object({
    runId: z.string().min(1),
    sourceFilename: z.string().min(1),
    status: z.string().min(1),
    appliedCount: z.number().int().nonnegative(),
    completedAt: z.string().datetime({ offset: true }).nullable(),
  })
  .strict()
export type ExportPackRedactionEntry = z.infer<
  typeof exportPackRedactionEntrySchema
>

export const exportPackVerificationEntrySchema = z
  .object({
    runId: z.string().min(1),
    status: z.string().min(1),
    totalCitations: z.number().int().nonnegative(),
    verifiedCount: z.number().int().nonnegative(),
    flaggedCount: z.number().int().nonnegative(),
    createdAt: z.string().datetime({ offset: true }),
  })
  .strict()
export type ExportPackVerificationEntry = z.infer<
  typeof exportPackVerificationEntrySchema
>

export const matterExportPackResponseSchema = z
  .object({
    version: z.literal('matter-export-pack-v1'),
    organisationId: z.string().min(1),
    matterId: z.string().min(1),
    matterName: z.string().min(1),
    generatedByUserId: z.string().min(1),
    generatedAt: z.string().datetime({ offset: true }),
    internalMetadataStripped: z.literal(true),
    documents: z.array(exportPackDocumentEntrySchema),
    redactionSchedule: z.array(exportPackRedactionEntrySchema),
    verificationReport: z.array(exportPackVerificationEntrySchema),
    aiProvenanceSummary: z
      .object({
        totalModelCalls: z.number().int().nonnegative(),
        pseudonymisedCalls: z.number().int().nonnegative(),
      })
      .strict(),
    manifestSha256: z.string().regex(/^[0-9a-f]{64}$/u),
    signatureAlgorithm: z.literal('ed25519').nullable(),
    signatureBase64: z.string().min(1).nullable(),
    keyId: z.string().min(1).nullable(),
  })
  .strict()
export type MatterExportPackResponse = z.infer<
  typeof matterExportPackResponseSchema
>
