import { z } from 'zod'
import { matterStatusSchema } from './matter'

export const ethicalWallEntrySchema = z
  .object({
    id: z.string().min(1),
    organisationId: z.string().min(1),
    matterId: z.string().min(1),
    blockedUserId: z.string().min(1),
    blockedUserName: z.string().nullable(),
    blockedUserEmail: z.string().nullable(),
    reason: z.string().min(1).max(500),
    createdBy: z.string().min(1),
    createdAt: z.string().datetime({ offset: true }),
    liftedAt: z.string().datetime({ offset: true }).nullable(),
    liftedBy: z.string().min(1).nullable(),
    liftReason: z.string().min(1).max(500).nullable(),
  })
  .strict()
export type EthicalWallEntry = z.infer<typeof ethicalWallEntrySchema>

export const ethicalWallListResponseSchema = z
  .object({
    walls: z.array(ethicalWallEntrySchema),
  })
  .strict()
export type EthicalWallListResponse = z.infer<
  typeof ethicalWallListResponseSchema
>

export const createEthicalWallRequestSchema = z
  .object({
    blockedUserId: z.string().min(1),
    reason: z.string().trim().min(1).max(500),
  })
  .strict()
export type CreateEthicalWallRequest = z.infer<
  typeof createEthicalWallRequestSchema
>

export const createEthicalWallResponseSchema = z
  .object({
    wall: ethicalWallEntrySchema,
  })
  .strict()
export type CreateEthicalWallResponse = z.infer<
  typeof createEthicalWallResponseSchema
>

export const liftEthicalWallRequestSchema = z
  .object({
    reason: z.string().trim().min(1).max(500),
  })
  .strict()
export type LiftEthicalWallRequest = z.infer<
  typeof liftEthicalWallRequestSchema
>

export const liftEthicalWallResponseSchema = z
  .object({
    wall: ethicalWallEntrySchema,
  })
  .strict()
export type LiftEthicalWallResponse = z.infer<
  typeof liftEthicalWallResponseSchema
>

export const conflictCheckRequestSchema = z
  .object({
    query: z.string().trim().min(2).max(200),
    includeArchived: z.boolean().optional(),
  })
  .strict()
export type ConflictCheckRequest = z.infer<typeof conflictCheckRequestSchema>

export const conflictCheckMatchFieldSchema = z.enum([
  'matter_name',
  'client_reference',
  'description',
  'known_party',
])
export type ConflictCheckMatchField = z.infer<
  typeof conflictCheckMatchFieldSchema
>

export const conflictCheckMatchSchema = z
  .object({
    matterId: z.string().nullable().optional(),
    matterName: z.string().min(1),
    clientReference: z.string(),
    status: matterStatusSchema,
    matchedFields: z.array(conflictCheckMatchFieldSchema).min(1),
    matchedSnippet: z.string().max(240).nullable(),
    walledOff: z.boolean().optional().default(false),
    createdAt: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .strict()
export type ConflictCheckMatch = z.infer<typeof conflictCheckMatchSchema>

export const conflictCheckResponseSchema = z
  .object({
    query: z.string().min(2),
    checkedAt: z.string().datetime({ offset: true }),
    totalMatches: z.number().int().nonnegative(),
    matches: z.array(conflictCheckMatchSchema),
  })
  .strict()
export type ConflictCheckResponse = z.infer<typeof conflictCheckResponseSchema>
