import { describe, expect, it } from 'bun:test'
import { agentAvailableModelSchema } from './agent-models'
import {
  OLLAMA_DEFAULT_BASE_URL,
  agentModelChoiceSchema,
  agentSessionSettingsSchema,
  agentSessionSettingsUpdateSchema,
  organisationAgentSettingsSchema,
  organisationAgentSettingsUpdateSchema,
  userAgentModelSettingsSchema,
  userAgentModelSettingsUpdateSchema,
} from './agent-settings'

describe('ollama local provider contracts', () => {
  it('defaults omitted or null baseUrl to http://127.0.0.1:11434', () => {
    const omitted = agentModelChoiceSchema.parse({
      provider: 'ollama',
      modelId: 'llama3.3:70b',
      snapshot: null,
    })
    expect(omitted.baseUrl).toBe(OLLAMA_DEFAULT_BASE_URL)
    const explicitNull = agentModelChoiceSchema.parse({
      provider: 'ollama',
      modelId: 'qwen2.5:32b',
      snapshot: null,
      baseUrl: null,
    })
    expect(explicitNull.baseUrl).toBe(OLLAMA_DEFAULT_BASE_URL)
  })

  it('accepts valid HTTP and HTTPS Ollama endpoints', () => {
    for (const baseUrl of [
      'http://127.0.0.1:11434',
      'http://localhost:11434',
      'https://ollama.internal.firm:11434',
    ]) {
      const parsed = agentModelChoiceSchema.parse({
        provider: 'ollama',
        modelId: 'mistral-nemo',
        snapshot: null,
        baseUrl,
      })
      expect(parsed.baseUrl).toBe(baseUrl)
    }
  })

  it('rejects invalid Ollama base URLs, non-HTTP schemes, credentials and control characters', () => {
    for (const baseUrl of [
      'not-a-url',
      'ftp://127.0.0.1:11434',
      'http://user:pass@127.0.0.1:11434',
      'https://user@ollama.internal',
      'http://127.0.0.1:11434/\npath',
    ]) {
      expect(
        agentModelChoiceSchema.safeParse({
          provider: 'ollama',
          modelId: 'llama3.3:70b',
          snapshot: null,
          baseUrl,
        }).success,
      ).toBe(false)
    }
  })

  it('allows organisation settings and updates for Ollama without an API key', () => {
    const update = organisationAgentSettingsUpdateSchema.parse({
      thinking: 'off',
      model: {
        provider: 'ollama',
        modelId: 'llama3.3:70b',
        snapshot: null,
        baseUrl: 'http://127.0.0.1:11434',
      },
    })
    expect(update.key).toBeUndefined()
    expect(update.model?.provider).toBe('ollama')

    const settings = organisationAgentSettingsSchema.parse({
      matterTextToModel: true,
      model: {
        provider: 'ollama',
        modelId: 'gemma3:27b',
        snapshot: null,
      },
      keyLastFour: null,
      keySetAt: null,
    })
    expect(settings.model?.baseUrl).toBe(OLLAMA_DEFAULT_BASE_URL)
    expect(settings.keyLastFour).toBeNull()
  })

  it('supports Ollama in user routes, session settings and available model catalogues', () => {
    const userRoute = userAgentModelSettingsSchema.parse({
      provider: 'ollama',
      model: 'qwen2.5:32b',
      baseUrl: 'http://127.0.0.1:11434',
      keyConfigured: false,
    })
    expect(userRoute.provider).toBe('ollama')

    const userUpdate = userAgentModelSettingsUpdateSchema.parse({
      provider: 'ollama',
      model: 'llama3.3:70b',
      baseUrl: 'http://localhost:11434',
    })
    expect(userUpdate.baseUrl).toBe('http://localhost:11434')

    const sessionSettings = agentSessionSettingsSchema.parse({
      accessMode: 'byok',
      matterTextToModel: true,
      model: {
        provider: 'ollama',
        modelId: 'llama3.3:70b',
        snapshot: null,
      },
      baseUrl: 'http://127.0.0.1:11434',
      keyLastFour: null,
      keySetAt: null,
    })
    expect(sessionSettings.baseUrl).toBe('http://127.0.0.1:11434')

    const sessionUpdate = agentSessionSettingsUpdateSchema.parse({
      accessMode: 'byok',
      model: {
        provider: 'ollama',
        modelId: 'llama3.3:70b',
        snapshot: null,
      },
      baseUrl: 'http://127.0.0.1:11434',
    })
    expect(sessionUpdate.baseUrl).toBe('http://127.0.0.1:11434')

    const available = agentAvailableModelSchema.parse({
      id: 'ollama:llama3.3:70b',
      provider: 'ollama',
      group: 'Local Ollama',
      label: 'Llama 3.3 70B',
      description: 'Zero-egress local model',
      thinkingLevels: ['off'],
      defaultThinking: 'off',
    })
    expect(available.provider).toBe('ollama')
  })
})
