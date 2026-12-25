import { z } from 'zod'

const id = z.string().min(1)
const timestamp = z.string().datetime({ offset: true })
const content = z.string().trim().min(1)
const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)

const playbookFields = {
  slug,
  title: content,
  triggerDescription: content,
  bodyMarkdown: content,
  enabled: z.boolean(),
}
export const organisationPlaybookCreateRequestSchema = z
  .object(playbookFields)
  .strict()

export const userAgentMemoryProvenanceSchema = z.enum([
  'user_entered',
  'confirmed_suggestion',
  'imported',
])
export const userAgentMemorySchema = z
  .object({
    id,
    organisationId: id,
    userId: id,
    content,
    provenance: userAgentMemoryProvenanceSchema,
    createdAt: timestamp,
  })
  .strict()
export const userAgentMemoryCreateRequestSchema = z
  .object({ content, provenance: userAgentMemoryProvenanceSchema })
  .strict()
export const userAgentMemoryListResponseSchema = z
  .object({
    enabled: z.boolean(),
    items: z.array(userAgentMemorySchema).max(25),
  })
  .strict()

export const matterAgentMemoryCreateRequestSchema = z
  .object({ content })
  .strict()

export const memorySuggestionSchema = z.object({ id, content }).strict()
