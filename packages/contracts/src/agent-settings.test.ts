import { describe, expect, it } from 'bun:test'
import { organisationMcpServerCreateRequestSchema } from './agent-mcp'
import {
  AGENT_PROVIDERS,
  agentModelChoiceSchema,
  agentSessionModelChoiceSchema,
  agentSessionSettingsSchema,
  agentSessionSettingsUpdateSchema,
  organisationAgentSettingsSchema,
  organisationAgentSettingsUpdateSchema,
  userAgentModelSettingsSchema,
  userAgentModelSettingsUpdateSchema,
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

describe('agent model choice', () => {
  it('accepts only a provider on the list', () => {
    expect(
      agentModelChoiceSchema.safeParse({ ...stored.model, provider: 'acme' })
        .success,
    ).toBe(false)
    expect(Object.keys(AGENT_PROVIDERS)).toEqual([
      'anthropic',
      'openai',
      'gemini',
      'openai_compatible',
      'ollama',
    ])
  })

  it('rejects a model id that does not match the provider format', () => {
    for (const modelId of ['gpt-5', 'Claude Sonnet', 'claude-', '']) {
      expect(
        agentModelChoiceSchema.safeParse({ ...stored.model, modelId }).success,
      ).toBe(false)
    }
  })

  it('checks the snapshot against the same format and allows none', () => {
    expect(
      agentModelChoiceSchema.safeParse({ ...stored.model, snapshot: 'latest' })
        .success,
    ).toBe(false)
    expect(
      agentModelChoiceSchema.parse({ ...stored.model, snapshot: null })
        .snapshot,
    ).toBeNull()
  })

  it('trims surrounding whitespace from a pasted model id', () => {
    expect(
      agentModelChoiceSchema.parse({
        ...stored.model,
        modelId: '  claude-opus-4-1 ',
      }).modelId,
    ).toBe('claude-opus-4-1')
  })

  it('accepts each organisation provider with its model id format', () => {
    for (const [provider, modelId] of [
      ['anthropic', 'claude-sonnet-4-5'],
      ['openai', 'gpt-model'],
      ['gemini', 'gemini-model'],
    ] as const) {
      const parsed = agentModelChoiceSchema.parse({
        provider,
        modelId,
        snapshot: null,
      })
      expect(parsed.baseUrl).toBeNull()
    }
  })

  it('requires a secure base URL only for OpenAI compatible models', () => {
    const compatible = {
      provider: 'openai_compatible',
      modelId: 'subq-savant-latest',
      snapshot: null,
      baseUrl: 'https://api.subq.ai/v1',
    }
    expect(agentModelChoiceSchema.parse(compatible).baseUrl).toBe(
      'https://api.subq.ai/v1',
    )
    expect(
      agentModelChoiceSchema.safeParse({ ...compatible, baseUrl: null })
        .success,
    ).toBe(false)
    expect(
      agentModelChoiceSchema.safeParse({
        provider: 'openai',
        modelId: 'gpt-model',
        snapshot: null,
        baseUrl: 'https://api.openai.com/v1',
      }).success,
    ).toBe(false)
    expect(
      agentModelChoiceSchema.safeParse({
        ...compatible,
        baseUrl: 'http://api.subq.ai/v1',
      }).success,
    ).toBe(false)
  })
})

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

  it('a key without its set date is rejected', () => {
    expect(
      organisationAgentSettingsSchema.safeParse({ ...stored, keySetAt: null })
        .success,
    ).toBe(false)
  })

  it('an organisation with nothing configured has no model and no key', () => {
    expect(
      organisationAgentSettingsSchema.safeParse({
        matterTextToModel: false,
        model: null,
        keyLastFour: null,
        keySetAt: null,
      }).success,
    ).toBe(true)
  })

  it('defaults user-route policy off for existing stored settings', () => {
    const settings = organisationAgentSettingsSchema.parse(stored)
    expect(settings.allowUserRoutes).toBe(false)
    expect(settings.userRoutesMatterText).toBe(false)
  })

  it('carries requireSafeEgress when set and leaves it missing for older servers', () => {
    expect(
      organisationAgentSettingsSchema.parse(stored).requireSafeEgress,
    ).toBeUndefined()
    expect(
      organisationAgentSettingsSchema.parse({
        ...stored,
        requireSafeEgress: true,
      }).requireSafeEgress,
    ).toBe(true)
    expect(
      organisationAgentSettingsSchema.safeParse({
        ...stored,
        requireSafeEgress: 'yes',
      }).success,
    ).toBe(false)
  })

  it('keeps existing Anthropic settings valid when the model has no base URL', () => {
    const settings = organisationAgentSettingsSchema.parse(stored)
    expect(settings.model?.provider).toBe('anthropic')
    expect(settings.model?.baseUrl).toBeNull()
  })

  it('applies thinking levels only to Anthropic models', () => {
    const openai = {
      provider: 'openai',
      modelId: 'gpt-model',
      snapshot: null,
    }
    expect(
      organisationAgentSettingsSchema.safeParse({
        ...stored,
        model: openai,
        thinking: 'high',
      }).success,
    ).toBe(false)
    expect(
      organisationAgentSettingsSchema.safeParse({
        ...stored,
        model: openai,
        thinking: 'off',
      }).success,
    ).toBe(true)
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
  it('replaces the key with a pasted value', () => {
    const update = organisationAgentSettingsUpdateSchema.parse({
      model: stored.model,
      key: { action: 'replace', value: 'sk-ant-api03-abcdefghijklmnop' },
    })
    expect(update.key).toEqual({
      action: 'replace',
      value: 'sk-ant-api03-abcdefghijklmnop',
    })
  })

  it('removes the key without sending one', () => {
    expect(
      organisationAgentSettingsUpdateSchema.safeParse({
        key: { action: 'remove' },
      }).success,
    ).toBe(true)
  })

  it('rejects a key that is too short or contains whitespace', () => {
    for (const value of ['short', 'sk-ant-api03 abcdefghijklmnop']) {
      expect(
        organisationAgentSettingsUpdateSchema.safeParse({
          key: { action: 'replace', value },
        }).success,
      ).toBe(false)
    }
  })

  it('still accepts the matter documents switch on its own', () => {
    expect(
      organisationAgentSettingsUpdateSchema.safeParse({
        matterTextToModel: true,
      }).success,
    ).toBe(true)
  })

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

  it('rejects thinking with a non-Anthropic model update', () => {
    expect(
      organisationAgentSettingsUpdateSchema.safeParse({
        thinking: 'high',
        model: {
          provider: 'openai',
          modelId: 'gpt-model',
          snapshot: null,
        },
      }).success,
    ).toBe(false)
    expect(
      organisationAgentSettingsUpdateSchema.safeParse({
        thinking: 'off',
        model: {
          provider: 'openai',
          modelId: 'gpt-model',
          snapshot: null,
        },
      }).success,
    ).toBe(true)
  })

  it('an empty update is rejected', () => {
    expect(organisationAgentSettingsUpdateSchema.safeParse({}).success).toBe(
      false,
    )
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

  it('accepts a write-only key replacement and removal in update input', () => {
    expect(
      userAgentModelSettingsUpdateSchema.parse({
        key: { action: 'replace', value: 'sk-user-abcdefghijklmnop' },
      }).key,
    ).toEqual({ action: 'replace', value: 'sk-user-abcdefghijklmnop' })
    expect(
      userAgentModelSettingsUpdateSchema.parse({
        key: { action: 'remove' },
      }).key,
    ).toEqual({ action: 'remove' })
    expect(userAgentModelSettingsUpdateSchema.safeParse({}).success).toBe(false)
  })

  it('validates the user route endpoint as a secure URL', () => {
    expect(
      userAgentModelSettingsSchema.safeParse({
        ...route,
        baseUrl: 'http://models.example/v1',
      }).success,
    ).toBe(false)
    expect(
      userAgentModelSettingsUpdateSchema.safeParse({
        baseUrl: 'https://user:pass@models.example/v1',
      }).success,
    ).toBe(false)
    expect(
      userAgentModelSettingsSchema.parse({ ...route, baseUrl: null }).baseUrl,
    ).toBeNull()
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
  it('accepts primary and fast models on different providers in one patch', () => {
    expect(
      agentSessionSettingsUpdateSchema.safeParse({
        model: {
          provider: 'anthropic',
          modelId: 'claude-sonnet-4-5',
          snapshot: null,
        },
        fastModel: {
          provider: 'openai',
          modelId: 'gpt-fast',
          snapshot: null,
        },
      }).success,
    ).toBe(true)
  })

  it('accepts compatible model patches and valid patches with an omitted side', () => {
    const anthropicModel = {
      provider: 'anthropic',
      modelId: 'claude-sonnet-4-5',
      snapshot: null,
    }
    expect(
      agentSessionSettingsUpdateSchema.safeParse({
        model: anthropicModel,
        fastModel: { ...anthropicModel, modelId: 'claude-haiku-4-5' },
      }).success,
    ).toBe(true)
    expect(
      agentSessionSettingsUpdateSchema.safeParse({ model: anthropicModel })
        .success,
    ).toBe(true)
    expect(
      agentSessionSettingsUpdateSchema.safeParse({
        fastModel: { ...anthropicModel, modelId: 'claude-haiku-4-5' },
      }).success,
    ).toBe(true)
  })

  it('rejects strict lockdown combined with BYOK access', () => {
    expect(
      agentSessionSettingsUpdateSchema.safeParse({
        strictLockdown: true,
        accessMode: 'byok',
      }).success,
    ).toBe(false)
    expect(
      agentSessionSettingsUpdateSchema.safeParse({
        strictLockdown: true,
        accessMode: 'managed_eu',
      }).success,
    ).toBe(true)
    expect(
      agentSessionSettingsUpdateSchema.safeParse({
        strictLockdown: true,
      }).success,
    ).toBe(true)
  })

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
  it('keeps stored legacy settings valid without requiring session fields', () => {
    expect(
      organisationAgentSettingsSchema.parse({
        matterTextToModel: false,
        model: null,
        keyLastFour: null,
        keySetAt: null,
      }).model,
    ).toBeNull()
  })

  it('accepts configured Managed EU and BYOK settings with monthly usage', () => {
    const base = {
      keyLastFour: null,
      keySetAt: null,
      baseUrl: null,
      fastModel: null,
      monthlyUsage: {
        periodYm: '2026-11',
        reservedMicros: 10,
        usedMicros: 20,
        capMicros: 100,
      },
      managedMatterOptOut: false,
      effectiveMatterTextAllowed: true,
    }
    expect(
      agentSessionSettingsSchema.parse({
        ...base,
        accessMode: 'managed_eu',
        matterTextToModel: true,
        model: choice('obiter_eu', 'managed-small'),
      }).accessMode,
    ).toBe('managed_eu')
    expect(
      agentSessionSettingsSchema.parse({
        ...base,
        accessMode: 'byok',
        matterTextToModel: false,
        model: choice('anthropic', 'claude-sonnet-4-5'),
      }).model?.provider,
    ).toBe('anthropic')
  })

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

  it('rejects unknown settings fields and invalid monthly allowance periods', () => {
    const valid = {
      accessMode: 'disabled',
      matterTextToModel: false,
      model: null,
      keyLastFour: null,
      keySetAt: null,
      baseUrl: null,
      fastModel: null,
      monthlyUsage: {
        periodYm: '2026-11',
        reservedMicros: 0,
        usedMicros: 0,
        capMicros: 0,
      },
      managedMatterOptOut: false,
      effectiveMatterTextAllowed: false,
    }
    expect(
      agentSessionSettingsSchema.safeParse({ ...valid, internal: true })
        .success,
    ).toBe(false)
    expect(
      agentSessionSettingsSchema.safeParse({
        ...valid,
        monthlyUsage: { ...valid.monthlyUsage, periodYm: '2026-13' },
      }).success,
    ).toBe(false)
  })
})
