import { describe, expect, it } from 'bun:test'
import {
  channelIdentityListResponseSchema,
  channelIdentitySchema,
  createChannelIdentityRequestSchema,
  createIntegrationConnectionRequestSchema,
  integrationConnectionListResponseSchema,
  integrationConnectionSchema,
  updateIntegrationPolicyRequestSchema,
} from './integrations-connections'

const SAMPLE_CONNECTION = {
  id: 'conn_01',
  provider: 'microsoft_365',
  scope: 'org',
  status: 'connected',
  displayLabel: 'Microsoft 365 Outlook',
  readOnlyOverride: true,
  toolPolicy: { send_mail: false, read_mail: true },
  hasCredentials: true,
  expiresAt: '2026-12-31T00:00:00.000Z',
  createdAt: '2026-04-01T09:00:00.000Z',
  updatedAt: '2026-04-01T09:00:00.000Z',
}

const SAMPLE_IDENTITY = {
  id: 'cid_01',
  platform: 'slack',
  externalTenantId: 'T04OBITER',
  externalUserId: 'U01KARL99',
  externalHandle: '@karl',
  verifiedAt: '2026-04-01T09:15:00.000Z',
  createdAt: '2026-04-01T09:15:00.000Z',
}

describe('integration connection contracts', () => {
  it('accepts valid integration connections and list responses', () => {
    const parsed = integrationConnectionSchema.parse(SAMPLE_CONNECTION)
    expect(parsed.provider).toBe('microsoft_365')
    expect(parsed.readOnlyOverride).toBe(true)

    const list = integrationConnectionListResponseSchema.parse({
      connections: [SAMPLE_CONNECTION],
    })
    expect(list.connections).toHaveLength(1)
  })

  it('rejects any leaked raw secret or token fields on connection responses', () => {
    const withToken = integrationConnectionSchema.safeParse({
      ...SAMPLE_CONNECTION,
      accessToken: 'secret-token',
    })
    expect(withToken.success).toBe(false)

    const withCredentials = integrationConnectionSchema.safeParse({
      ...SAMPLE_CONNECTION,
      credentials: { token: 'secret-token' },
    })
    expect(withCredentials.success).toBe(false)
  })

  it('validates create connection requests and rejects empty credentials', () => {
    const valid = createIntegrationConnectionRequestSchema.parse({
      provider: 'slack',
      scope: 'personal',
      displayLabel: 'Slack Workspace',
      credentials: { token: 'xoxb-example' },
      readOnlyOverride: true,
    })
    expect(valid.scope).toBe('personal')

    const emptyCreds = createIntegrationConnectionRequestSchema.safeParse({
      provider: 'slack',
      scope: 'personal',
      displayLabel: 'Slack Workspace',
      credentials: {},
    })
    expect(emptyCreds.success).toBe(false)

    const blankValue = createIntegrationConnectionRequestSchema.safeParse({
      provider: 'slack',
      scope: 'personal',
      displayLabel: 'Slack Workspace',
      credentials: { token: '' },
    })
    expect(blankValue.success).toBe(false)
  })

  it('validates policy update requests strictly', () => {
    const valid = updateIntegrationPolicyRequestSchema.parse({
      readOnlyOverride: false,
      toolPolicy: { post_message: true },
    })
    expect(valid.readOnlyOverride).toBe(false)

    const withExtra = updateIntegrationPolicyRequestSchema.safeParse({
      readOnlyOverride: true,
      credentials: { token: 'nope' },
    })
    expect(withExtra.success).toBe(false)
  })
})

describe('channel identity contracts', () => {
  it('accepts valid channel identities and list responses', () => {
    const parsed = channelIdentitySchema.parse(SAMPLE_IDENTITY)
    expect(parsed.platform).toBe('slack')

    const list = channelIdentityListResponseSchema.parse({
      identities: [SAMPLE_IDENTITY],
    })
    expect(list.identities).toHaveLength(1)
  })

  it('validates create channel identity requests and rejects unsupported platforms', () => {
    const valid = createChannelIdentityRequestSchema.parse({
      platform: 'teams',
      externalTenantId: 'tenant-uk-01',
      externalUserId: 'aad-user-42',
      externalHandle: 'karl@firm.co.uk',
    })
    expect(valid.platform).toBe('teams')

    const invalidPlatform = createChannelIdentityRequestSchema.safeParse({
      platform: 'whatsapp',
      externalTenantId: 't1',
      externalUserId: 'u1',
      externalHandle: '@karl',
    })
    expect(invalidPlatform.success).toBe(false)
  })
})
