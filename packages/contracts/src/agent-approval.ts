import { z } from 'zod'
import { createMatterChronologyEventRequestSchema } from './matter-chronology'
import { savedMatterSourceCreateRequestSchema } from './saved-sources'

const idSchema = z.string().min(1)
const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/)

export const matterActionMatterSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    clientReference: z.string().trim().max(200),
    description: z.string().trim().max(2000).nullable(),
    primaryJurisdiction: z.string().trim().min(1).max(120),
    legalDomains: z.array(z.string().trim().min(1).max(120)).max(5),
  })
  .strict()
export type MatterActionMatter = z.infer<typeof matterActionMatterSchema>

export const matterActionSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('create_matter'),
      matter: matterActionMatterSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal('add_chronology_events'),
      matterId: idSchema,
      matterName: z.string().min(1),
      events: z.array(createMatterChronologyEventRequestSchema).min(1).max(20),
    })
    .strict(),
  z
    .object({
      kind: z.literal('save_sources'),
      matterId: idSchema,
      matterName: z.string().min(1),
      sources: z.array(savedMatterSourceCreateRequestSchema).min(1).max(20),
    })
    .strict(),
])
export type MatterAction = z.infer<typeof matterActionSchema>

export const matterActionResultSchema = z
  .object({
    matterId: idSchema,
    recordIds: z.array(idSchema),
  })
  .strict()
export type MatterActionResult = z.infer<typeof matterActionResultSchema>

export const agentApprovalStatusSchema = z.enum([
  'pending',
  'approved',
  'rejected',
  'expired',
  'invalidated',
])
export type AgentApprovalStatus = z.infer<typeof agentApprovalStatusSchema>

export const agentApprovalDetailSchema = z
  .object({
    id: idSchema,
    runId: idSchema,
    status: agentApprovalStatusSchema,
    payloadSha256: sha256Schema,
    expiresAt: z.string().datetime({ offset: true }).nullable(),
    action: matterActionSchema.nullable(),
    result: matterActionResultSchema.nullable(),
  })
  .strict()
  .refine(
    (approval) =>
      (approval.status === 'pending') === (approval.action !== null),
    'Only a pending approval carries an action.',
  )
  .refine(
    (approval) => approval.status === 'approved' || approval.result === null,
    'Only an approved proposal carries a result.',
  )
export type AgentApprovalDetail = z.infer<typeof agentApprovalDetailSchema>

export const agentApprovalDetailResponseSchema = z
  .object({ approval: agentApprovalDetailSchema })
  .strict()
export type AgentApprovalDetailResponse = z.infer<
  typeof agentApprovalDetailResponseSchema
>
