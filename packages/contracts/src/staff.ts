import { z } from 'zod'

const releaseCommitSchema = z.string().regex(/^[0-9a-f]{40}$/)

export const staffPromotionSchema = z.object({
  id: z.string(),
  commit: releaseCommitSchema,
  requestedBy: z.string(),
  state: z.enum(['releasing', 'deploying', 'done', 'failed']),
  startedAt: z.string(),
  finishedAt: z.string().optional(),
  from: releaseCommitSchema.nullable().optional(),
  error: z.string().optional(),
  log: z.string().optional(),
})
export type StaffPromotion = z.infer<typeof staffPromotionSchema>

export const staffReleaseResponseSchema = z.object({
  staging: z.object({
    commit: releaseCommitSchema.nullable(),
    healthy: z.boolean(),
  }),
  production: z.object({ commit: releaseCommitSchema.nullable() }),
  main: releaseCommitSchema.nullable(),
  dev: releaseCommitSchema.nullable(),
  changes: z.array(z.object({ commit: z.string(), subject: z.string() })),
  ready: z.boolean(),
  reasons: z.array(z.string()),
  promotions: z.array(staffPromotionSchema),
})
export type StaffReleaseResponse = z.infer<typeof staffReleaseResponseSchema>
