import {
  discordBotPublicStatusResponseSchema,
  type DiscordBotPublicStatus,
} from '@obiter/contracts'
import { apiFetch, isApiNotFound } from './api'

export const DISCORD_BOT_STATUS_QUERY_KEY = [
  'integrations',
  'discord',
  'status',
] as const

const DISCORD_BOT_STATUS_PATH = '/api/v1/integrations/discord'

export async function fetchDiscordBotStatus(): Promise<DiscordBotPublicStatus | null> {
  try {
    const raw = await apiFetch<unknown>(DISCORD_BOT_STATUS_PATH)
    return discordBotPublicStatusResponseSchema.parse(raw).discord
  } catch (error) {
    if (isApiNotFound(error)) return null
    throw error
  }
}
