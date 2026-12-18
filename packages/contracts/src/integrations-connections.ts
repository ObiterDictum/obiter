import { z } from 'zod'

export const integrationConnectionScopeSchema = z.enum(['org', 'personal'])
export type IntegrationConnectionScope = z.infer<
  typeof integrationConnectionScopeSchema
>

export const integrationConnectionStatusSchema = z.enum([
  'connected',
  'revoked',
  'error',
])
export type IntegrationConnectionStatus = z.infer<
  typeof integrationConnectionStatusSchema
>

export const integrationConnectionSchema = z
  .object({
    id: z.string().min(1),
    provider: z.string().trim().min(1).max(120),
    scope: integrationConnectionScopeSchema,
    status: integrationConnectionStatusSchema,
    displayLabel: z.string().trim().min(1).max(200),
    readOnlyOverride: z.boolean(),
    toolPolicy: z.record(z.string(), z.boolean()),
    hasCredentials: z.boolean(),
    expiresAt: z.string().datetime({ offset: true }).nullable(),
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict()
export type IntegrationConnection = z.infer<typeof integrationConnectionSchema>

export const integrationConnectionListResponseSchema = z
  .object({
    connections: z.array(integrationConnectionSchema),
  })
  .strict()
export type IntegrationConnectionListResponse = z.infer<
  typeof integrationConnectionListResponseSchema
>

export const integrationConnectionResponseSchema = z
  .object({
    connection: integrationConnectionSchema,
  })
  .strict()
export type IntegrationConnectionResponse = z.infer<
  typeof integrationConnectionResponseSchema
>

export const createIntegrationConnectionRequestSchema = z
  .object({
    provider: z.string().trim().min(1).max(120),
    scope: integrationConnectionScopeSchema,
    displayLabel: z.string().trim().min(1).max(200),
    credentials: z
      .record(z.string().trim().min(1), z.string().min(1))
      .refine((value) => Object.keys(value).length > 0, {
        message: 'At least one credential entry is required',
      }),
    readOnlyOverride: z.boolean().optional(),
  })
  .strict()
export type CreateIntegrationConnectionRequest = z.infer<
  typeof createIntegrationConnectionRequestSchema
>

export const updateIntegrationPolicyRequestSchema = z
  .object({
    readOnlyOverride: z.boolean(),
    toolPolicy: z.record(z.string(), z.boolean()).optional(),
  })
  .strict()
export type UpdateIntegrationPolicyRequest = z.infer<
  typeof updateIntegrationPolicyRequestSchema
>

export const channelPlatformSchema = z.enum(['slack', 'teams', 'discord'])
export type ChannelPlatform = z.infer<typeof channelPlatformSchema>

export const channelIdentitySchema = z
  .object({
    id: z.string().min(1),
    platform: channelPlatformSchema,
    externalTenantId: z.string().trim().min(1).max(200),
    externalUserId: z.string().trim().min(1).max(200),
    externalHandle: z.string().trim().min(1).max(200),
    verifiedAt: z.string().datetime({ offset: true }),
    createdAt: z.string().datetime({ offset: true }),
  })
  .strict()
export type ChannelIdentity = z.infer<typeof channelIdentitySchema>

export const channelIdentityListResponseSchema = z
  .object({
    identities: z.array(channelIdentitySchema),
  })
  .strict()
export type ChannelIdentityListResponse = z.infer<
  typeof channelIdentityListResponseSchema
>

export const channelIdentityResponseSchema = z
  .object({
    identity: channelIdentitySchema,
  })
  .strict()
export type ChannelIdentityResponse = z.infer<
  typeof channelIdentityResponseSchema
>

export const createChannelIdentityRequestSchema = z
  .object({
    platform: channelPlatformSchema,
    externalTenantId: z.string().trim().min(1).max(200),
    externalUserId: z.string().trim().min(1).max(200),
    externalHandle: z.string().trim().min(1).max(200),
  })
  .strict()
export type CreateChannelIdentityRequest = z.infer<
  typeof createChannelIdentityRequestSchema
>
