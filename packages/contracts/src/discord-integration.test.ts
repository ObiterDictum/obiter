import { describe, expect, it } from 'bun:test'
import {
  buildDiscordInviteUrl,
  discordIntegrationCheckResponseSchema,
  discordIntegrationSchema,
  discordIntegrationUpdateRequestSchema,
} from './discord-integration'

describe('discord integration contracts', () => {
  it('validates a configured Discord bot integration and builds an OAuth2 invite URL', () => {
    const parsed = discordIntegrationSchema.parse({
      enabled: true,
      botName: 'Goff',
      primaryCommand: 'goff',
      applicationId: '123456789012345678',
      hasBotToken: true,
      teamGuildIds: ['987654321098765432'],
      studentGuildIds: [],
      allowDirectMessages: false,
      autoCreateThread: true,
      activityEnabled: true,
      activityFallbackUrl: 'https://app.useobiter.com/maps',
      botUsername: 'Goff#0001',
      updatedAt: '2026-12-11T00:00:00.000Z',
    })
    expect(parsed.botName).toBe('Goff')

    const invite = buildDiscordInviteUrl(parsed.applicationId!)
    expect(invite).toContain('client_id=123456789012345678')
    expect(invite).toContain('scope=bot+applications.commands')
  })

  it('rejects enabling Discord without an Application ID or with duplicate server IDs', () => {
    expect(
      discordIntegrationUpdateRequestSchema.safeParse({
        enabled: true,
        botName: 'Heilbron',
        primaryCommand: 'ask',
        applicationId: null,
        teamGuildIds: [],
        studentGuildIds: [],
        allowDirectMessages: false,
        autoCreateThread: false,
        activityEnabled: false,
        activityFallbackUrl: null,
      }).success,
    ).toBe(false)

    expect(
      discordIntegrationUpdateRequestSchema.safeParse({
        enabled: false,
        botName: 'Heilbron',
        primaryCommand: 'ask',
        applicationId: '123456789012345678',
        teamGuildIds: ['987654321098765432', '987654321098765432'],
        studentGuildIds: [],
        allowDirectMessages: false,
        autoCreateThread: false,
        activityEnabled: false,
        activityFallbackUrl: null,
      }).success,
    ).toBe(false)

    expect(
      discordIntegrationCheckResponseSchema.parse({
        ok: true,
        message: 'Connected as Goff',
        botUsername: 'Goff',
      }).ok,
    ).toBe(true)
  })
})
