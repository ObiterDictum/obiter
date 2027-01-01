import { describe, expect, it } from 'bun:test'
import { agentModelChoiceSchema } from './agent-settings'

describe('ollama local provider contracts', () => {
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
})
