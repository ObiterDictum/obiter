import { z } from 'zod'

export const chronologyEventCategorySchema = z.enum([
  'event',
  'deadline',
  'filing',
  'correspondence',
  'hearing',
])
export type ChronologyEventCategory = z.infer<
  typeof chronologyEventCategorySchema
>

export const chronologyDatePrecisionSchema = z.enum([
  'exact',
  'approximate',
  'month',
  'year',
])
export type ChronologyDatePrecision = z.infer<
  typeof chronologyDatePrecisionSchema
>

export const chronologyOriginSchema = z.enum(['extracted', 'manual'])
export type ChronologyOrigin = z.infer<typeof chronologyOriginSchema>

export const matterChronologyEventSchema = z
  .object({
    id: z.string().min(1),
    matterId: z.string().min(1),
    eventDate: z.string().trim().min(1).max(64),
    datePrecision: chronologyDatePrecisionSchema,
    category: chronologyEventCategorySchema,
    title: z.string().trim().min(1).max(200),
    summary: z.string().max(2000).nullable(),
    uncertain: z.boolean(),
    uncertaintyNote: z.string().max(500).nullable(),
    sourceDocumentId: z.string().min(1).nullable(),
    sourceVersionId: z.string().min(1).nullable(),
    sourceDocumentName: z.string().max(260).nullable(),
    sourceExcerpt: z.string().max(1000).nullable(),
    origin: chronologyOriginSchema,
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict()
export type MatterChronologyEvent = z.infer<typeof matterChronologyEventSchema>

export const matterEntityKindSchema = z.enum(['person', 'organisation'])
export type MatterEntityKind = z.infer<typeof matterEntityKindSchema>

export const matterEntitySchema = z
  .object({
    id: z.string().min(1),
    matterId: z.string().min(1),
    name: z.string().trim().min(1).max(200),
    kind: matterEntityKindSchema,
    role: z.string().trim().min(1).max(160),
    notes: z.string().max(1000).nullable(),
    sourceDocumentId: z.string().min(1).nullable(),
    sourceVersionId: z.string().min(1).nullable(),
    sourceDocumentName: z.string().max(260).nullable(),
    sourceExcerpt: z.string().max(1000).nullable(),
    origin: chronologyOriginSchema,
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict()
export type MatterEntity = z.infer<typeof matterEntitySchema>

export const matterChronologyResponseSchema = z
  .object({
    events: z.array(matterChronologyEventSchema),
    entities: z.array(matterEntitySchema),
  })
  .strict()
export type MatterChronologyResponse = z.infer<
  typeof matterChronologyResponseSchema
>

export const createMatterChronologyEventRequestSchema = z
  .object({
    eventDate: z.string().trim().min(1).max(64),
    datePrecision: chronologyDatePrecisionSchema.default('exact'),
    category: chronologyEventCategorySchema.default('event'),
    title: z.string().trim().min(1).max(200),
    summary: z.string().trim().max(2000).nullable().optional(),
    uncertain: z.boolean().default(false),
    uncertaintyNote: z.string().trim().max(500).nullable().optional(),
    sourceDocumentId: z.string().min(1).nullable().optional(),
    sourceVersionId: z.string().min(1).nullable().optional(),
    sourceExcerpt: z.string().trim().max(1000).nullable().optional(),
  })
  .strict()
export type CreateMatterChronologyEventRequest = z.infer<
  typeof createMatterChronologyEventRequestSchema
>

export const matterChronologyEventResponseSchema = z
  .object({
    event: matterChronologyEventSchema,
  })
  .strict()
export type MatterChronologyEventResponse = z.infer<
  typeof matterChronologyEventResponseSchema
>

export const createMatterEntityRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    kind: matterEntityKindSchema.default('person'),
    role: z.string().trim().min(1).max(160),
    notes: z.string().trim().max(1000).nullable().optional(),
    sourceDocumentId: z.string().min(1).nullable().optional(),
    sourceVersionId: z.string().min(1).nullable().optional(),
    sourceExcerpt: z.string().trim().max(1000).nullable().optional(),
  })
  .strict()
export type CreateMatterEntityRequest = z.infer<
  typeof createMatterEntityRequestSchema
>

export const matterEntityResponseSchema = z
  .object({
    entity: matterEntitySchema,
  })
  .strict()
export type MatterEntityResponse = z.infer<typeof matterEntityResponseSchema>

export const extractMatterChronologyResponseSchema = z
  .object({
    addedEvents: z.number().int().nonnegative(),
    addedEntities: z.number().int().nonnegative(),
    events: z.array(matterChronologyEventSchema),
    entities: z.array(matterEntitySchema),
  })
  .strict()
export type ExtractMatterChronologyResponse = z.infer<
  typeof extractMatterChronologyResponseSchema
>

export * from './integrations-connections'
export * from './matter-tools'
export * from './playbooks'
export * from './tabular-review'
