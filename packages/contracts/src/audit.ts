import { z } from 'zod'

const sha256HexSchema = z.string().regex(/^[0-9a-f]{64}$/u)

export const auditSurfaceSchema = z.enum([
  'web',
  'desktop',
  'word_addin',
  'agent',
  'inbox',
  'api',
  'staff',
])
export type AuditSurface = z.infer<typeof auditSurfaceSchema>

export const auditEntityTypeSchema = z.enum([
  'organisation',
  'organisation_module',
  'member',
  'invite',
  'matter',
  'document',
  'document_version',
  'comment',
  'redaction_run',
  'verification_run',
  'agent_session',
  'agent_connection',
  'email_message',
  'auth',
  'billing',
])
export type AuditEntityType = z.infer<typeof auditEntityTypeSchema>

export const auditDiffValueSchema = z.union([
  z.string().max(256),
  z.number().finite(),
  z.boolean(),
  z.null(),
])
export type AuditDiffValue = z.infer<typeof auditDiffValueSchema>

export const auditEventSchema = z
  .object({
    id: z.string().min(1),
    organisationId: z.string().min(1),
    actorUserId: z.string().min(1).nullable(),
    actorName: z.string().min(1).max(120).nullable(),
    matterId: z.string().min(1).nullable(),
    entityType: auditEntityTypeSchema,
    entityId: z.string().min(1),
    action: z.string().min(1).max(96),
    surface: auditSurfaceSchema,
    beforeSha256: sha256HexSchema.nullable(),
    afterSha256: sha256HexSchema.nullable(),
    diffSummary: z
      .record(z.string().min(1).max(64), auditDiffValueSchema)
      .optional(),
    requestId: z.string().min(1).nullable(),
    createdAt: z.string().datetime({ offset: true }),
  })
  .strict()
export type AuditEvent = z.infer<typeof auditEventSchema>

export const auditEventListResponseSchema = z
  .object({
    events: z.array(auditEventSchema),
    nextCursor: z.string().min(1).nullable(),
  })
  .strict()
export type AuditEventListResponse = z.infer<
  typeof auditEventListResponseSchema
>

export const auditExportManifestEntrySchema = z
  .object({
    path: z.string().min(1).max(512),
    sha256: sha256HexSchema,
    byteLength: z.number().int().nonnegative(),
    softDeleted: z.boolean(),
  })
  .strict()
export type AuditExportManifestEntry = z.infer<
  typeof auditExportManifestEntrySchema
>

export const auditExportManifestSchema = z
  .object({
    version: z.literal('audit-export-v1'),
    organisationId: z.string().min(1),
    matterId: z.string().min(1).nullable(),
    exportedByUserId: z.string().min(1),
    exportedAt: z.string().datetime({ offset: true }),
    entries: z.array(auditExportManifestEntrySchema),
    signatureAlgorithm: z.literal('ed25519'),
    signatureBase64: z.string().min(1),
    keyId: z.string().min(1),
  })
  .strict()
export type AuditExportManifest = z.infer<typeof auditExportManifestSchema>
