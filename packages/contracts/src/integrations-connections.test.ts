import { describe, expect, it } from 'bun:test'
import { integrationConnectionSchema } from './integrations-connections'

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

describe('integration connection contracts', () => {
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
})
