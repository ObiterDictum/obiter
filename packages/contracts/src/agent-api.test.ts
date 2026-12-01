import { describe, expect, it } from 'bun:test'
import {
  agentSessionAnswerActionRequestSchema,
  agentSessionAnswerActionSchema,
} from './agent-api'

const at = '2026-11-04T09:30:00.000Z'
const idempotencyKey = '7c8d4c55-0a7e-4b8e-9d1f-1e0f3f9f2a11'

describe('agent session answer actions', () => {
  it('parses each answer action and its request', () => {
    for (const action of ['accepted', 'edited', 'rejected'] as const) {
      expect(
        agentSessionAnswerActionSchema.safeParse({
          runId: 'run_1',
          action,
          at,
        }).success,
      ).toBe(true)
      expect(
        agentSessionAnswerActionRequestSchema.safeParse({
          action,
          at,
          idempotencyKey,
        }).success,
      ).toBe(true)
    }
  })

  it('rejects an unknown answer action', () => {
    expect(
      agentSessionAnswerActionSchema.safeParse({
        runId: 'run_1',
        action: 'ignored',
        at,
      }).success,
    ).toBe(false)
    expect(
      agentSessionAnswerActionRequestSchema.safeParse({
        action: 'ignored',
        at,
        idempotencyKey,
      }).success,
    ).toBe(false)
  })

  it('rejects unknown fields and invalid timestamps', () => {
    expect(
      agentSessionAnswerActionSchema.safeParse({
        runId: 'run_1',
        action: 'accepted',
        at,
        internal: true,
      }).success,
    ).toBe(false)
    expect(
      agentSessionAnswerActionSchema.safeParse({
        runId: 'run_1',
        action: 'accepted',
        at: 'yesterday',
      }).success,
    ).toBe(false)
    expect(
      agentSessionAnswerActionRequestSchema.safeParse({
        action: 'accepted',
        at: 'yesterday',
        idempotencyKey,
      }).success,
    ).toBe(false)
  })
})
