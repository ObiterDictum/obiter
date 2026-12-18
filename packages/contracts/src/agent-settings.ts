import { z } from 'zod'
import { agentProviderSchema, agentThinkingLevelSchema } from './agent-models'
import { httpOrHttpsUrlSchema, secureHttpsUrlSchema } from './agent-secure-url'

export { agentProviderSchema } from './agent-models'
export type AgentProvider = z.infer<typeof agentProviderSchema>

export const OLLAMA_DEFAULT_BASE_URL = 'http://127.0.0.1:11434'

export const OLLAMA_PRESET_MODELS = [
  'llama3.3:70b',
  'qwen2.5:32b',
  'gemma3:27b',
  'mistral-nemo',
] as const

export const AGENT_PROVIDERS = {
  anthropic: {
    label: 'Anthropic',
    modelIdPattern: /^claude-[a-z0-9]+(?:[.-][a-z0-9]+)*$/,
    modelIdExample: 'claude-sonnet-4-5',
  },
  openai: {
    label: 'OpenAI',
    modelIdPattern: /^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/,
    modelIdExample: 'gpt-model',
  },
  gemini: {
    label: 'Gemini',
    modelIdPattern: /^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/,
    modelIdExample: 'gemini-model',
  },
  openai_compatible: {
    label: 'OpenAI compatible',
    modelIdPattern: /^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/,
    modelIdExample: 'model-name',
  },
  ollama: {
    label: 'Ollama',
    modelIdPattern: /^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/,
    modelIdExample: 'llama3.3:70b',
  },
} as const satisfies Record<
  AgentProvider,
  { label: string; modelIdPattern: RegExp; modelIdExample: string }
>

function requireHttpsUrl(
  baseUrl: string | null | undefined,
  context: z.RefinementCtx,
) {
  if (!baseUrl) return
  const check = secureHttpsUrlSchema.safeParse(baseUrl)
  if (!check.success) {
    for (const issue of check.error.issues) {
      context.addIssue({
        code: 'custom',
        path: ['baseUrl'],
        message: issue.message,
      })
    }
  }
}

const modelIdSchema = z.string().trim().min(1).max(128)

export const agentModelChoiceSchema = z
  .object({
    provider: agentProviderSchema,
    modelId: modelIdSchema,
    snapshot: modelIdSchema.nullable(),
    baseUrl: httpOrHttpsUrlSchema.nullable().default(null),
  })
  .strict()
  .superRefine((choice, context) => {
    const { modelIdPattern, modelIdExample, label } =
      AGENT_PROVIDERS[choice.provider]
    for (const field of ['modelId', 'snapshot'] as const) {
      const value = choice[field]
      if (value !== null && !modelIdPattern.test(value))
        context.addIssue({
          code: 'custom',
          path: [field],
          message: `${label} model ids look like ${modelIdExample}.`,
        })
    }
    if (choice.provider === 'openai_compatible') {
      if (choice.baseUrl === null)
        context.addIssue({
          code: 'custom',
          path: ['baseUrl'],
          message: 'OpenAI compatible models need a base URL.',
        })
      else requireHttpsUrl(choice.baseUrl, context)
    } else if (choice.provider !== 'ollama' && choice.baseUrl !== null) {
      context.addIssue({
        code: 'custom',
        path: ['baseUrl'],
        message: 'Only OpenAI compatible and Ollama models use a base URL.',
      })
    }
  })
  .transform((choice) =>
    choice.provider === 'ollama' && choice.baseUrl === null
      ? { ...choice, baseUrl: OLLAMA_DEFAULT_BASE_URL }
      : choice,
  )
export type AgentModelChoice = z.infer<typeof agentModelChoiceSchema>

export const agentApiKeySchema = z
  .string()
  .min(16)
  .max(512)
  .regex(/^\S+$/, 'A key has no spaces.')

export const agentAccessModeSchema = z.enum(['managed_eu', 'byok', 'disabled'])
export type AgentAccessMode = z.infer<typeof agentAccessModeSchema>

export const agentMonthlyUsageSchema = z
  .object({
    periodYm: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    reservedMicros: z.number().int().nonnegative(),
    usedMicros: z.number().int().nonnegative(),
    capMicros: z.number().int().nonnegative(),
  })
  .strict()
export type AgentMonthlyUsage = z.infer<typeof agentMonthlyUsageSchema>

export const organisationAgentSettingsSchema = z
  .object({
    thinking: agentThinkingLevelSchema.optional(),
    accessMode: agentAccessModeSchema.optional(),
    strictLockdown: z.boolean().optional(),
    managedMatterOptOut: z.boolean().optional(),
    monthlyUsage: agentMonthlyUsageSchema.nullable().optional(),
    matterTextToModel: z.boolean(),
    model: agentModelChoiceSchema.nullable(),
    keyLastFour: z.string().length(4).nullable(),
    keySetAt: z.string().datetime({ offset: true }).nullable(),
    allowUserRoutes: z.boolean().default(false),
    userRoutesMatterText: z.boolean().default(false),
  })
  .strict()
  .refine(
    (settings) =>
      (settings.keyLastFour === null) === (settings.keySetAt === null),
    { message: 'A stored key has a set date.', path: ['keySetAt'] },
  )
  .refine(
    (settings) => !settings.userRoutesMatterText || settings.allowUserRoutes,
    {
      message: 'User-route matter text requires user routes.',
      path: ['userRoutesMatterText'],
    },
  )
  .superRefine((settings, context) => {
    if (
      settings.model &&
      settings.model.provider !== 'anthropic' &&
      settings.thinking !== undefined &&
      settings.thinking !== 'off'
    )
      context.addIssue({
        code: 'custom',
        path: ['thinking'],
        message: 'Thinking levels apply only to Anthropic models.',
      })
  })
export type OrganisationAgentSettings = z.infer<
  typeof organisationAgentSettingsSchema
>

export const agentKeyChangeSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('replace'), value: agentApiKeySchema }).strict(),
  z.object({ action: z.literal('remove') }).strict(),
])
export type AgentKeyChange = z.infer<typeof agentKeyChangeSchema>

export const organisationAgentSettingsUpdateSchema = z
  .object({
    thinking: agentThinkingLevelSchema.optional(),
    accessMode: agentAccessModeSchema.optional(),
    strictLockdown: z.boolean().optional(),
    managedMatterOptOut: z.boolean().optional(),
    matterTextToModel: z.boolean().optional(),
    model: agentModelChoiceSchema.optional(),
    key: agentKeyChangeSchema.optional(),
    allowUserRoutes: z.boolean().optional(),
    userRoutesMatterText: z.boolean().optional(),
  })
  .strict()
  .refine((update) => Object.keys(update).length > 0, {
    message: 'Nothing to change.',
  })
  .refine(
    (update) =>
      update.strictLockdown !== true ||
      update.accessMode === undefined ||
      update.accessMode === 'managed_eu',
    {
      message: 'Strict lockdown requires managed access.',
      path: ['accessMode'],
    },
  )
  .refine(
    (update) =>
      update.allowUserRoutes !== false || update.userRoutesMatterText !== true,
    {
      message: 'User-route matter text requires user routes.',
      path: ['userRoutesMatterText'],
    },
  )
  .superRefine((update, context) => {
    if (
      update.model &&
      update.model.provider !== 'anthropic' &&
      update.thinking !== undefined &&
      update.thinking !== 'off'
    )
      context.addIssue({
        code: 'custom',
        path: ['thinking'],
        message: 'Thinking levels apply only to Anthropic models.',
      })
  })
export type OrganisationAgentSettingsUpdate = z.infer<
  typeof organisationAgentSettingsUpdateSchema
>

export const agentSessionProviderSchema = z.enum([
  'obiter_eu',
  'anthropic',
  'openai',
  'gemini',
  'openai_compatible',
  'ollama',
])
export type AgentSessionProvider = z.infer<typeof agentSessionProviderSchema>
export const AGENT_SESSION_PROVIDERS = {
  anthropic: AGENT_PROVIDERS.anthropic,
  obiter_eu: {
    label: 'Managed EU',
    modelIdPattern: /^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/,
    modelIdExample: 'managed-model',
  },
  openai: AGENT_PROVIDERS.openai,
  gemini: AGENT_PROVIDERS.gemini,
  openai_compatible: AGENT_PROVIDERS.openai_compatible,
  ollama: AGENT_PROVIDERS.ollama,
} as const satisfies Record<
  AgentSessionProvider,
  { label: string; modelIdPattern: RegExp; modelIdExample: string }
>

export const userAgentModelSettingsSchema = z
  .object({
    provider: agentSessionProviderSchema,
    model: modelIdSchema,
    baseUrl: httpOrHttpsUrlSchema.nullable(),
    keyConfigured: z.boolean(),
  })
  .strict()
  .superRefine((settings, context) => {
    if (settings.provider !== 'ollama')
      requireHttpsUrl(settings.baseUrl, context)
  })
export type UserAgentModelSettings = z.infer<
  typeof userAgentModelSettingsSchema
>

export const userAgentModelSettingsUpdateSchema = z
  .object({
    provider: agentSessionProviderSchema.optional(),
    model: modelIdSchema.optional(),
    baseUrl: httpOrHttpsUrlSchema.nullable().optional(),
    key: agentKeyChangeSchema.optional(),
  })
  .strict()
  .refine((update) => Object.keys(update).length > 0, {
    message: 'Nothing to change.',
  })
  .superRefine((update, context) => {
    if (update.provider !== 'ollama') requireHttpsUrl(update.baseUrl, context)
  })
export type UserAgentModelSettingsUpdate = z.infer<
  typeof userAgentModelSettingsUpdateSchema
>

export const agentSessionModelChoiceSchema = z
  .object({
    provider: agentSessionProviderSchema,
    modelId: modelIdSchema,
    snapshot: modelIdSchema.nullable(),
  })
  .strict()
  .superRefine((choice, context) => {
    const { modelIdPattern, modelIdExample, label } =
      AGENT_SESSION_PROVIDERS[choice.provider]
    for (const field of ['modelId', 'snapshot'] as const) {
      const value = choice[field]
      if (value !== null && !modelIdPattern.test(value))
        context.addIssue({
          code: 'custom',
          path: [field],
          message: `${label} model ids look like ${modelIdExample}.`,
        })
    }
  })
export type AgentSessionModelChoice = z.infer<
  typeof agentSessionModelChoiceSchema
>
const sessionSettingsFields = {
  accessMode: agentAccessModeSchema.optional(),
  matterTextToModel: z.boolean(),
  model: agentSessionModelChoiceSchema.nullable(),
  keyLastFour: z.string().length(4).nullable(),
  keySetAt: z.string().datetime({ offset: true }).nullable(),
  baseUrl: httpOrHttpsUrlSchema.nullable().optional(),
  fastModel: agentSessionModelChoiceSchema.nullable().optional(),
  monthlyUsage: agentMonthlyUsageSchema.nullable().optional(),
  managedMatterOptOut: z.boolean().optional(),
  effectiveMatterTextAllowed: z.boolean().optional(),
}
export const agentSessionSettingsSchema = z
  .object(sessionSettingsFields)
  .strict()
  .transform((settings) => {
    const accessMode =
      settings.accessMode ?? (settings.model === null ? 'managed_eu' : 'byok')
    const managedMatterOptOut = settings.managedMatterOptOut ?? false
    return {
      ...settings,
      accessMode,
      baseUrl: settings.baseUrl ?? null,
      fastModel: settings.fastModel ?? null,
      monthlyUsage: settings.monthlyUsage ?? null,
      managedMatterOptOut,
      effectiveMatterTextAllowed:
        settings.effectiveMatterTextAllowed ??
        (accessMode === 'managed_eu'
          ? !managedMatterOptOut
          : accessMode === 'byok' && settings.matterTextToModel),
    }
  })
  .superRefine((settings, context) => {
    if (settings.model?.provider !== 'ollama')
      requireHttpsUrl(settings.baseUrl, context)
    if ((settings.keyLastFour === null) !== (settings.keySetAt === null))
      context.addIssue({
        code: 'custom',
        path: ['keySetAt'],
        message: 'A stored key has a set date.',
      })
    if (
      settings.accessMode === 'managed_eu' &&
      settings.model &&
      settings.model.provider !== 'obiter_eu'
    )
      context.addIssue({
        code: 'custom',
        path: ['model'],
        message: 'Managed access requires a managed model.',
      })
    if (
      settings.accessMode === 'byok' &&
      settings.model?.provider === 'obiter_eu'
    )
      context.addIssue({
        code: 'custom',
        path: ['model'],
        message: 'BYOK requires an external provider.',
      })
  })
export type AgentSessionSettings = z.infer<typeof agentSessionSettingsSchema>
export const agentSessionSettingsUpdateSchema = z
  .object({
    thinking: agentThinkingLevelSchema.optional(),
    matterTextToModel: z.boolean().optional(),
    model: agentSessionModelChoiceSchema.optional(),
    key: agentKeyChangeSchema.optional(),
    accessMode: agentAccessModeSchema.optional(),
    baseUrl: httpOrHttpsUrlSchema.nullable().optional(),
    fastModel: agentSessionModelChoiceSchema.nullable().optional(),
    managedMatterOptOut: z.boolean().optional(),
    strictLockdown: z.boolean().optional(),
  })
  .strict()
  .refine((update) => Object.keys(update).length > 0, 'Nothing to change.')
  .refine(
    (update) =>
      update.strictLockdown !== true ||
      update.accessMode === undefined ||
      update.accessMode === 'managed_eu',
    'Strict lockdown requires managed access.',
  )
  .refine(
    (update) =>
      [update.model, update.fastModel].every(
        (model) =>
          !model ||
          ((update.strictLockdown !== true || model.provider === 'obiter_eu') &&
            (update.accessMode === undefined ||
              update.accessMode === 'disabled' ||
              (update.accessMode === 'managed_eu'
                ? model.provider === 'obiter_eu'
                : model.provider !== 'obiter_eu'))),
      ),
    'Model providers must match the access mode and lockdown.',
  )
  .superRefine((update, context) => {
    if (update.model?.provider !== 'ollama')
      requireHttpsUrl(update.baseUrl, context)
  })
export type AgentSessionSettingsUpdate = z.infer<
  typeof agentSessionSettingsUpdateSchema
>
