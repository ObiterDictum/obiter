import { z } from 'zod'
import { moduleIdSchema } from './entitlements'

const sha256HexSchema = z.string().regex(/^[0-9a-f]{64}$/u)
const countSchema = z.number().int().nonnegative()

export const modelTraceRouteOwnerSchema = z.enum([
  'managed_eu',
  'org_byok',
  'user_byok',
  'local_ollama',
])
export type ModelTraceRouteOwner = z.infer<typeof modelTraceRouteOwnerSchema>

export const modelTraceDataClassSchema = z.enum([
  'legislation',
  'licensed_case_law',
  'matter_private',
  'external_untrusted',
])
export type ModelTraceDataClass = z.infer<typeof modelTraceDataClassSchema>

export const modelTraceOutcomeSchema = z.enum([
  'ok',
  'refused',
  'error',
  'timeout',
  'cancelled',
])
export type ModelTraceOutcome = z.infer<typeof modelTraceOutcomeSchema>

export const modelCallTraceSchema = z
  .object({
    id: z.string().min(1),
    organisationId: z.string().min(1),
    userId: z.string().min(1),
    matterId: z.string().min(1).nullable(),
    moduleId: moduleIdSchema,
    operation: z.string().min(1).max(64),
    runId: z.string().min(1).nullable(),
    provider: z.string().min(1).max(64),
    model: z.string().min(1).max(128),
    modelSnapshot: z.string().min(1).max(128).nullable(),
    routeOwner: modelTraceRouteOwnerSchema,
    inputDataClass: modelTraceDataClassSchema,
    outputDataClass: modelTraceDataClassSchema,
    promptSha256: sha256HexSchema,
    outputSha256: sha256HexSchema.nullable(),
    inputTokens: countSchema,
    outputTokens: countSchema,
    cachedTokens: countSchema,
    costMicros: countSchema,
    latencyMs: countSchema,
    outcome: modelTraceOutcomeSchema,
    refusalCode: z.string().min(1).max(64).nullable(),
    errorCode: z.string().min(1).max(64).nullable(),
    evidenceIds: z.array(z.string().min(1)),
    verificationPassed: z.boolean().nullable(),
    pseudonymised: z.boolean(),
    pseudonymMapId: z.string().min(1).max(128).nullable().optional(),
    fallbackUsed: z.boolean(),
    createdAt: z.string().datetime({ offset: true }),
  })
  .strict()
export type ModelCallTrace = z.infer<typeof modelCallTraceSchema>

export const modelCallTraceListResponseSchema = z
  .object({
    traces: z.array(modelCallTraceSchema),
    nextCursor: z.string().min(1).nullable(),
  })
  .strict()
export type ModelCallTraceListResponse = z.infer<
  typeof modelCallTraceListResponseSchema
>
