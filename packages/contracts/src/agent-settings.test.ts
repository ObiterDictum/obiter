import { describe, expect, it } from 'bun:test'
import { organisationMcpServerCreateRequestSchema } from './agent-mcp'
import {
  agentSessionModelChoiceSchema,
  agentSessionSettingsSchema,
  agentSessionSettingsUpdateSchema,
  organisationAgentSettingsSchema,
  organisationAgentSettingsUpdateSchema,
  userAgentModelSettingsSchema,
} from './agent-settings'

const choice = (provider: string, modelId: string) => ({
  provider,
  modelId,
  snapshot: `${modelId}-snapshot`,
})

const stored = {
  matterTextToModel: false,
  model: {
    provider: 'anthropic',
    modelId: 'claude-sonnet-4-5',
    snapshot: 'claude-sonnet-4-5-20250929',
  },
  keyLastFour: 'x9Qa',
  keySetAt: '2026-11-04T09:30:00.000Z',
}

describe('organisation agent settings response', () => {
  it('carries the last four characters of a stored key, never the key', () => {
    expect(organisationAgentSettingsSchema.parse(stored).keyLastFour).toBe(
      'x9Qa',
    )
    expect(
      organisationAgentSettingsSchema.safeParse({
        ...stored,
        key: 'sk-ant-secret',
      }).success,
    ).toBe(false)
  })

  it('defaults user-route policy off for existing stored settings', () => {
    const settings = organisationAgentSettingsSchema.parse(stored)
    expect(settings.allowUserRoutes).toBe(false)
    expect(settings.userRoutesMatterText).toBe(false)
  })

  it('allows user-route matter text only when user routes are allowed', () => {
    expect(
      organisationAgentSettingsSchema.safeParse({
        ...stored,
        allowUserRoutes: false,
        userRoutesMatterText: true,
      }).success,
    ).toBe(false)
    expect(
      organisationAgentSettingsSchema.safeParse({
        ...stored,
        allowUserRoutes: true,
        userRoutesMatterText: true,
      }).success,
    ).toBe(true)
  })
})

describe('organisation agent settings update', () => {
  it('rejects an update that disables user routes while allowing their matter text', () => {
    expect(
      organisationAgentSettingsUpdateSchema.safeParse({
        allowUserRoutes: false,
        userRoutesMatterText: true,
      }).success,
    ).toBe(false)
    expect(
      organisationAgentSettingsUpdateSchema.safeParse({
        allowUserRoutes: true,
        userRoutesMatterText: true,
      }).success,
    ).toBe(true)
    expect(
      organisationAgentSettingsUpdateSchema.safeParse({
        userRoutesMatterText: true,
      }).success,
    ).toBe(true)
  })
})

describe('user agent model settings', () => {
  const route = {
    provider: 'openai_compatible',
    model: 'model-v1',
    baseUrl: 'https://models.example/v1',
    keyConfigured: true,
  } as const

  it('reads the route without ever carrying its key', () => {
    expect(userAgentModelSettingsSchema.parse(route)).toEqual(route)
    expect(
      userAgentModelSettingsSchema.safeParse({
        ...route,
        key: 'sk-user-abcdefghijklmnop',
      }).success,
    ).toBe(false)
  })
})

describe('agent session settings URLs', () => {
  it('rejects credentials and raw control characters in model endpoints', () => {
    for (const baseUrl of [
      'https://user:pass@models.example/v1',
      'https://models.example/v1\rpath',
      'https://models.example/v1\npath',
      'https://models.example/v1\tpath',
      'https://models.example/v1\u0085path',
    ]) {
      expect(
        agentSessionSettingsUpdateSchema.safeParse({ baseUrl }).success,
      ).toBe(false)
      expect(
        agentSessionSettingsSchema.safeParse({
          matterTextToModel: false,
          model: null,
          keyLastFour: null,
          keySetAt: null,
          baseUrl,
        }).success,
      ).toBe(false)
    }
    expect(
      agentSessionSettingsUpdateSchema.safeParse({
        baseUrl: 'https://models.example/v1',
      }).success,
    ).toBe(true)
  })
})

describe('agent session settings partial update invariants', () => {
  it('rejects model providers that contradict access mode and accepts omitted mode', () => {
    const managedModel = {
      provider: 'obiter_eu',
      modelId: 'managed-small',
      snapshot: null,
    }
    const externalModel = {
      provider: 'anthropic',
      modelId: 'claude-sonnet-4-5',
      snapshot: null,
    }
    expect(
      agentSessionSettingsUpdateSchema.safeParse({
        accessMode: 'managed_eu',
        model: externalModel,
      }).success,
    ).toBe(false)
    expect(
      agentSessionSettingsUpdateSchema.safeParse({
        accessMode: 'byok',
        model: managedModel,
      }).success,
    ).toBe(false)
    expect(
      agentSessionSettingsUpdateSchema.safeParse({
        model: externalModel,
      }).success,
    ).toBe(true)
  })
})

describe('legacy agent session settings normalization', () => {
  it('normalizes legacy managed settings and derives consent without a model', () => {
    const settings = agentSessionSettingsSchema.parse({
      matterTextToModel: true,
      model: null,
      keyLastFour: null,
      keySetAt: null,
    })
    expect(settings.accessMode).toBe('managed_eu')
    expect(settings.managedMatterOptOut).toBe(false)
    expect(settings.effectiveMatterTextAllowed).toBe(true)
    expect(settings.baseUrl).toBeNull()
    expect(settings.fastModel).toBeNull()
    expect(settings.monthlyUsage).toBeNull()
  })

  it('normalizes legacy BYOK settings and derives consent with a model', () => {
    const settings = agentSessionSettingsSchema.parse({
      matterTextToModel: false,
      model: {
        provider: 'anthropic',
        modelId: 'claude-sonnet-4-5',
        snapshot: null,
      },
      keyLastFour: 'x9Qa',
      keySetAt: '2026-11-04T09:30:00.000Z',
    })
    expect(settings.accessMode).toBe('byok')
    expect(settings.managedMatterOptOut).toBe(false)
    expect(settings.effectiveMatterTextAllowed).toBe(false)
  })
})

describe('additive session access settings', () => {
  it('rejects a non-HTTPS model endpoint and a non-HTTPS MCP endpoint', () => {
    expect(
      agentSessionSettingsUpdateSchema.safeParse({
        baseUrl: 'http://model.example',
      }).success,
    ).toBe(false)
    expect(
      organisationMcpServerCreateRequestSchema.safeParse({
        slug: 'research',
        transport: 'http',
        endpointUrl: 'http://tool.example',
        authKind: 'none',
        authHeaderName: null,
        allowMatterData: false,
        writePolicy: 'supervised',
        enabled: true,
      }).success,
    ).toBe(false)
  })

  it('allows fast models on another provider while enforcing access mode', () => {
    const base = {
      accessMode: 'byok',
      matterTextToModel: false,
      model: choice('anthropic', 'claude-sonnet-4-5'),
      keyLastFour: null,
      keySetAt: null,
      baseUrl: null,
      monthlyUsage: null,
      managedMatterOptOut: false,
      effectiveMatterTextAllowed: false,
    }
    expect(
      agentSessionSettingsSchema.safeParse({
        ...base,
        fastModel: choice('openai', 'gpt-fast'),
      }).success,
    ).toBe(true)
    expect(
      agentSessionSettingsSchema.safeParse({
        ...base,
        fastModel: choice('anthropic', 'claude-haiku-4-5'),
      }).success,
    ).toBe(true)
    expect(
      agentSessionSettingsSchema.safeParse({
        ...base,
        model: choice('obiter_eu', 'managed-small'),
      }).success,
    ).toBe(false)
    expect(
      agentSessionSettingsSchema.safeParse({
        ...base,
        accessMode: 'managed_eu',
      }).success,
    ).toBe(false)
    expect(
      agentSessionModelChoiceSchema.safeParse(
        choice('openai_compatible', 'model-v1'),
      ).success,
    ).toBe(true)
  })
})
