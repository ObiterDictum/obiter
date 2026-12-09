import { z } from 'zod'
import { agentDiagramBlockSchema } from './agent-diagram'
import { agentSessionEvidenceSchema } from './agent-session-run'

export const authorityMapCatalogKindSchema = z.enum([
  'concept',
  'test',
  'authority',
])
export type AuthorityMapCatalogKind = z.infer<
  typeof authorityMapCatalogKindSchema
>

export const authorityMapCatalogItemSchema = z
  .object({
    id: z.string().min(1),
    kind: authorityMapCatalogKindSchema,
    label: z.string().min(1),
    subtitle: z.string().nullable().optional(),
    edgeCount: z.number().int().nonnegative(),
  })
  .strict()
export type AuthorityMapCatalogItem = z.infer<
  typeof authorityMapCatalogItemSchema
>

export const authorityMapExploreStatsSchema = z
  .object({
    authorities: z.number().int().nonnegative(),
    concepts: z.number().int().nonnegative(),
    tests: z.number().int().nonnegative(),
    edges: z.number().int().nonnegative(),
  })
  .strict()
export type AuthorityMapExploreStats = z.infer<
  typeof authorityMapExploreStatsSchema
>

export const authorityMapExploreResponseSchema = z
  .object({
    available: z.boolean(),
    stats: authorityMapExploreStatsSchema,
    catalog: z.array(authorityMapCatalogItemSchema),
    focusedId: z.string().nullable(),
    diagram: agentDiagramBlockSchema.nullable(),
    evidence: z.array(agentSessionEvidenceSchema),
  })
  .strict()
export type AuthorityMapExploreResponse = z.infer<
  typeof authorityMapExploreResponseSchema
>
