import { z } from 'zod'

export const archivedPrivateItemSchema = z.object({
  id: z.string().min(1),
  departureId: z.string().min(1),
  entityType: z.string().min(1),
  entityId: z.string().min(1),
  itemLabel: z.string().min(1),
  archivedAt: z.string().datetime({ offset: true }),
  expiresAt: z.string().datetime({ offset: true }),
  restoredAt: z.string().datetime({ offset: true }).nullable(),
  restoredToUserId: z.string().min(1).nullable(),
  status: z.enum(['archived', 'restored', 'expired']).optional(),
})
export type ArchivedPrivateItem = z.infer<typeof archivedPrivateItemSchema>

export const departedMemberSchema = z.object({
  id: z.string().min(1),
  departedUserId: z.string().min(1),
  emailSnapshot: z.string().min(1),
  nameSnapshot: z.string().min(1),
  successorUserId: z.string().min(1).nullable(),
  departedAt: z.string().datetime({ offset: true }),
  archiveExpiresAt: z.string().datetime({ offset: true }),
  transferredSharedCount: z.number().int().nonnegative(),
  archivedPrivateCount: z.number().int().nonnegative(),
  archivedItems: z.array(archivedPrivateItemSchema),
})
export type DepartedMember = z.infer<typeof departedMemberSchema>

export const departedMembersResponseSchema = z.object({
  departedMembers: z.array(departedMemberSchema),
})
export type DepartedMembersResponse = z.infer<
  typeof departedMembersResponseSchema
>

export const restoreArchivedPrivateItemRequestSchema = z
  .object({
    targetUserId: z.string().trim().min(1).max(128),
  })
  .strict()
export type RestoreArchivedPrivateItemRequest = z.infer<
  typeof restoreArchivedPrivateItemRequestSchema
>
