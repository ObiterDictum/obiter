import { z } from 'zod'
import { documentNameSchema } from './document-name'

export const outputModeSchema = z.enum(['redacted', 'pseudonymised'])
export type OutputMode = z.infer<typeof outputModeSchema>

const redactedCopySourceSchema = z.object({
  runId: z.string().min(1),
  document: z
    .object({
      matterId: z.string().min(1),
      documentId: z.string().min(1),
    })
    .optional(),
})

export const redactedCopySchema = z.object({
  kind: outputModeSchema,
  readOnly: z.boolean(),
  disclosureSafe: z.boolean(),
  source: redactedCopySourceSchema.optional(),
})
export type RedactedCopy = z.infer<typeof redactedCopySchema>

const listedCopyShape = {
  fileType: z.string().min(1),
  disclosureSafe: z.boolean(),
  createdAt: z.string().datetime({ offset: true }),
}

const listedRunShape = {
  ...listedCopyShape,
  runId: z.string().min(1),
  sourceFilename: z.string().min(1),
}

export const redactedCopyListItemSchema = z.discriminatedUnion('state', [
  z.object({
    ...listedCopyShape,
    state: z.literal('filed'),
    documentId: z.string().min(1),
    matterId: z.string().min(1),
    matterName: z.string().min(1),
    name: z.string().min(1),
    runId: z.string().min(1).optional(),
  }),
  z.object({
    ...listedRunShape,
    state: z.literal('not_filed'),
    matterId: z.string().min(1).nullable(),
    matterName: z.string().min(1).nullable(),
    canSaveToMatter: z.boolean(),
  }),
  z.object({
    ...listedRunShape,
    state: z.literal('returned'),
    documentId: z.string().min(1),
    versionId: z.string().min(1),
    matterId: z.string().min(1),
    matterName: z.string().min(1),
  }),
])
export type RedactedCopyListItem = z.infer<typeof redactedCopyListItemSchema>

export const redactedCopyListResponseSchema = z.object({
  copies: z.array(redactedCopyListItemSchema),
})
export type RedactedCopyListResponse = z.infer<
  typeof redactedCopyListResponseSchema
>

export const redactedCopyAudienceResponseSchema = z.object({
  othersGainAccess: z.boolean(),
  othersLoseAccess: z.boolean(),
})
export type RedactedCopyAudienceResponse = z.infer<
  typeof redactedCopyAudienceResponseSchema
>

export const redactionSaveToMatterRequestSchema = z
  .object({
    matterId: z.string().min(1).max(255).optional(),
    name: documentNameSchema.optional(),
  })
  .strict()
export type RedactionSaveToMatterRequest = z.input<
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

export const editableCopyRequestSchema = z
  .object({ name: documentNameSchema.optional() })
  .strict()
export type EditableCopyRequest = z.input<typeof editableCopyRequestSchema>

export const editableCopyResponseSchema = z.object({
  matterId: z.string().min(1),
  documentId: z.string().min(1),
  versionId: z.string().min(1),
  versionNumber: z.number().int().positive(),
})
export type EditableCopyResponse = z.infer<typeof editableCopyResponseSchema>
