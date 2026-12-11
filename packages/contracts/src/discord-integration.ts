import { z } from 'zod'
import { secureHttpsUrlSchema } from './agent-secure-url'

const timestamp = z.string().datetime({ offset: true })

export const discordSnowflakeSchema = z.string().regex(/^\d{17,20}$/u, {
  message: 'Must be a 17 to 20 digit Discord ID.',
})

export const discordCommandNameSchema = z
  .string()
  .regex(/^[a-z0-9_-]{1,32}$/u, {
    message: 'Use 1 to 32 lowercase letters, numbers, hyphens, or underscores.',
  })

const botToken = z
  .string()
  .min(1)
  .max(512)
  .regex(
    /^[\x21-\x7e](?:[\x20-\x7e]*[\x21-\x7e])?$/u,
    'Bot token contains invalid characters.',
  )

const guildIdList = z
  .array(discordSnowflakeSchema)
  .max(50)
  .refine(
    (ids) => new Set(ids).size === ids.length,
    'Duplicate Discord server IDs are not allowed.',
  )

export const discordIntegrationSchema = z
  .object({
    enabled: z.boolean(),
    botName: z.string().trim().min(1).max(32),
    primaryCommand: discordCommandNameSchema,
    applicationId: discordSnowflakeSchema.nullable(),
    hasBotToken: z.boolean(),
    teamGuildIds: guildIdList,
    studentGuildIds: guildIdList,
    allowDirectMessages: z.boolean(),
    autoCreateThread: z.boolean(),
    activityEnabled: z.boolean(),
    activityFallbackUrl: secureHttpsUrlSchema.nullable(),
    botUsername: z.string().min(1).max(100).nullable(),
    updatedAt: timestamp.nullable(),
  })
  .strict()
export type DiscordIntegration = z.infer<typeof discordIntegrationSchema>

export const discordIntegrationUpdateRequestSchema = z
  .object({
    enabled: z.boolean(),
    botName: z.string().trim().min(1).max(32),
    primaryCommand: discordCommandNameSchema,
    applicationId: discordSnowflakeSchema.nullable(),
    botToken: botToken.nullable().optional(),
    teamGuildIds: guildIdList,
    studentGuildIds: guildIdList,
    allowDirectMessages: z.boolean(),
    autoCreateThread: z.boolean(),
    activityEnabled: z.boolean(),
    activityFallbackUrl: secureHttpsUrlSchema.nullable(),
  })
  .strict()
  .refine(
    (value) => !value.enabled || value.applicationId !== null,
    'An Application ID is required when Discord is enabled.',
  )
export type DiscordIntegrationUpdateRequest = z.infer<
  typeof discordIntegrationUpdateRequestSchema
>

export const discordIntegrationResponseSchema = z
  .object({ integration: discordIntegrationSchema })
  .strict()
export type DiscordIntegrationResponse = z.infer<
  typeof discordIntegrationResponseSchema
>

export const discordIntegrationCheckResponseSchema = z
  .object({
    ok: z.boolean(),
    message: z.string().min(1),
    botUsername: z.string().min(1).max(100).nullable(),
  })
  .strict()
export type DiscordIntegrationCheckResponse = z.infer<
  typeof discordIntegrationCheckResponseSchema
>

export const discordBotPublicStatusSchema = z
  .object({
    available: z.boolean(),
    botName: z.string().trim().min(1).max(32),
    primaryCommand: discordCommandNameSchema,
    inviteUrl: secureHttpsUrlSchema.nullable(),
    activityEnabled: z.boolean(),
    enrolledServerCount: z.number().int().nonnegative(),
  })
  .strict()
export type DiscordBotPublicStatus = z.infer<
  typeof discordBotPublicStatusSchema
>

export const discordBotPublicStatusResponseSchema = z
  .object({ discord: discordBotPublicStatusSchema })
  .strict()
export type DiscordBotPublicStatusResponse = z.infer<
  typeof discordBotPublicStatusResponseSchema
>

const DISCORD_BOT_PERMISSIONS = '326417591296'

export function buildDiscordInviteUrl(applicationId: string): string {
  const params = new URLSearchParams({
    client_id: applicationId,
    permissions: DISCORD_BOT_PERMISSIONS,
    scope: 'bot applications.commands',
  })
  return `https://discord.com/oauth2/authorize?${params.toString()}`
}
