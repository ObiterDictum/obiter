import { z } from 'zod'

export const playbookRuleSeveritySchema = z.enum([
  'standard',
  'fallback',
  'unacceptable',
  'escalation',
])
export type PlaybookRuleSeverity = z.infer<typeof playbookRuleSeveritySchema>

export const playbookRuleSchema = z
  .object({
    id: z.string().min(1),
    playbookId: z.string().min(1),
    clauseArea: z.string().trim().min(1).max(200),
    position: z.string().trim().min(1).max(300),
    guidance: z.string().trim().min(1).max(4000),
    severity: playbookRuleSeveritySchema,
    sampleClause: z.string().trim().max(4000).nullable(),
    escalationOwner: z.string().trim().max(200).nullable(),
    sourceReference: z.string().trim().min(1).max(300),
  })
  .strict()
export type PlaybookRule = z.infer<typeof playbookRuleSchema>

export const createPlaybookRuleSchema = z
  .object({
    clauseArea: z.string().trim().min(1).max(200),
    position: z.string().trim().min(1).max(300),
    guidance: z.string().trim().min(1).max(4000),
    severity: playbookRuleSeveritySchema,
    sampleClause: z.string().trim().max(4000).nullable().optional(),
    escalationOwner: z.string().trim().max(200).nullable().optional(),
    sourceReference: z.string().trim().min(1).max(300),
  })
  .strict()
export type CreatePlaybookRule = z.infer<typeof createPlaybookRuleSchema>

export const playbookSchema = z
  .object({
    id: z.string().min(1),
    organisationId: z.string().min(1),
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(2000).nullable(),
    jurisdiction: z.string().trim().max(120).nullable(),
    sourceFilename: z.string().trim().max(260).nullable(),
    ruleCount: z.number().int().nonnegative(),
    rules: z.array(playbookRuleSchema).optional(),
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict()
export type Playbook = z.infer<typeof playbookSchema>

export const playbookListResponseSchema = z
  .object({
    playbooks: z.array(playbookSchema),
  })
  .strict()
export type PlaybookListResponse = z.infer<typeof playbookListResponseSchema>

export const playbookDetailResponseSchema = z
  .object({
    playbook: playbookSchema,
    rules: z.array(playbookRuleSchema),
  })
  .strict()
export type PlaybookDetailResponse = z.infer<
  typeof playbookDetailResponseSchema
>

export const createPlaybookRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(2000).nullable().optional(),
    jurisdiction: z.string().trim().max(120).nullable().optional(),
    sourceFilename: z.string().trim().max(260).nullable().optional(),
    rules: z.array(createPlaybookRuleSchema).min(1),
  })
  .strict()
export type CreatePlaybookRequest = z.infer<typeof createPlaybookRequestSchema>

export const compilePlaybookRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    jurisdiction: z.string().trim().max(120).nullable().optional(),
    sourceFilename: z.string().trim().min(1).max(260),
    sourceText: z.string().trim().min(20).max(200000),
  })
  .strict()
export type CompilePlaybookRequest = z.infer<
  typeof compilePlaybookRequestSchema
>

export const compilePlaybookResponseSchema = z
  .object({
    playbook: playbookSchema,
    rules: z.array(playbookRuleSchema),
    rejectedLineCount: z.number().int().nonnegative(),
  })
  .strict()
export type CompilePlaybookResponse = z.infer<
  typeof compilePlaybookResponseSchema
>
