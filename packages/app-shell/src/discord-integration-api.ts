import {
  discordIntegrationCheckResponseSchema,
  discordIntegrationResponseSchema,
  type DiscordIntegration,
  type DiscordIntegrationCheckResponse,
  type DiscordIntegrationUpdateRequest,
} from '@obiter/contracts'
import { apiFetch, isApiNotFound } from './api'

export const DISCORD_INTEGRATION_QUERY_KEY = [
  'organisation',
  'integrations',
  'discord',
] as const

const DISCORD_INTEGRATION_PATH = '/api/v1/organisation/integrations/discord'

export async function fetchDiscordIntegration(): Promise<DiscordIntegration | null> {
  try {
    const raw = await apiFetch<unknown>(DISCORD_INTEGRATION_PATH)
    return discordIntegrationResponseSchema.parse(raw).integration
  } catch (error) {
    if (isApiNotFound(error)) return null
    throw error
  }
}

export async function saveDiscordIntegration(
  input: DiscordIntegrationUpdateRequest,
): Promise<DiscordIntegration> {
  const raw = await apiFetch<unknown>(DISCORD_INTEGRATION_PATH, {
    method: 'PUT',
    body: JSON.stringify(input),
  })
  return discordIntegrationResponseSchema.parse(raw).integration
}

export async function disconnectDiscordIntegration(): Promise<void> {
  await apiFetch<void>(DISCORD_INTEGRATION_PATH, { method: 'DELETE' })
}

export async function checkDiscordIntegration(): Promise<DiscordIntegrationCheckResponse> {
  const raw = await apiFetch<unknown>(`${DISCORD_INTEGRATION_PATH}/check`, {
    method: 'POST',
  })
  return discordIntegrationCheckResponseSchema.parse(raw)
}
