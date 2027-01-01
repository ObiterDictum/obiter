import { expect, test } from 'bun:test'
import { agentConnectionSchema } from './agent-connections'
const input = {
  name: 'Gateway',
  baseUrl: 'https://gateway.example/v1',
  modelIds: [],
  supportsReasoningEffort: true,
  key: 'synthetic-secret-value',
}
test('connection responses reject secrets', () => {
  const response = { ...input, id: crypto.randomUUID(), keyLastFour: 'alue' }
  expect(agentConnectionSchema.safeParse(response).success).toBe(false)
  const { key, ...safe } = response
  expect(key).toBe('synthetic-secret-value')
  expect(agentConnectionSchema.safeParse(safe).success).toBe(true)
})
