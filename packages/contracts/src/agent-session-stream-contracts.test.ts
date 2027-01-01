import { describe, expect, it } from 'bun:test'
import { agentSessionStreamMessageSchema } from './agent-api'
import { organisationSandboxPolicySchema } from './agent-sandbox'
import {
  agentSessionTraceEventSchema,
  agentTraceEventSchema,
} from './agent-trace'

import { runBase, timestamp } from './agent-session-test-fixtures'

describe('session stream and operational trace separation', () => {
  it('carries private text only in a sequenced session stream delta', () => {
    expect(
      agentSessionStreamMessageSchema.safeParse({
        type: 'text_delta',
        seq: 1,
        runId: 'run_1',
        text: 'Answer fragment.',
      }).success,
    ).toBe(true)
    expect(
      agentSessionStreamMessageSchema.safeParse({
        type: 'text_delta',
        seq: 0,
        runId: 'run_1',
        text: 'Answer fragment.',
      }).success,
    ).toBe(false)
    expect(
      agentSessionStreamMessageSchema.safeParse({
        type: 'text_delta',
        seq: 1,
        runId: 'run_1',
        text: 'private',
        extra: 'reject',
      }).success,
    ).toBe(false)
  })

  it('allows a null matter id on operational run-started traces without exposing text', () => {
    const base = {
      seq: 1,
      runId: 'run_1',
      step: 0,
      at: timestamp,
      event: 'run_started',
      goalHash: 'sha256:goal',
      matterId: null,
      toolAllowList: ['search_law'],
      matterTextAllowed: false,
      versions: runBase.versions,
    }
    expect(agentSessionTraceEventSchema.safeParse(base).success).toBe(true)
    expect(agentTraceEventSchema.safeParse(base).success).toBe(false)
    expect(
      agentSessionTraceEventSchema.safeParse({
        ...base,
        prompt: 'private prompt text',
      }).success,
    ).toBe(false)
  })
})

describe('MCP, memory, and sandbox payloads', () => {
  it('strictly validates sandbox host policy fields', () => {
    expect(
      organisationSandboxPolicySchema.safeParse({
        strictLockdown: true,
        allowedHosts: [
          {
            host: 'tools.example',
            source: 'organisation',
            dataPolicy: 'no_matter_data',
            active: true,
          },
        ],
      }).success,
    ).toBe(true)
    expect(
      organisationSandboxPolicySchema.safeParse({
        strictLockdown: true,
        allowedHosts: [
          {
            host: 'tools.example',
            source: 'organisation',
            dataPolicy: 'no_matter_data',
            active: true,
            secret: true,
          },
        ],
      }).success,
    ).toBe(false)
  })
})
