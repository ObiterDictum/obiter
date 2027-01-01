import { afterEach, describe, expect, it } from 'bun:test'
import { readNodeEnv } from './index'

describe('readNodeEnv', () => {
  const originalEnv = { ...process.env }

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  it('refuses an unknown mode', () => {
    process.env.NODE_ENV = 'staging'

    expect(readNodeEnv).toThrow(
      'NODE_ENV must be production, test, or development; got "staging".',
    )
  })

  it('refuses an unset mode without the local development opt-in', () => {
    delete process.env.NODE_ENV
    delete process.env.OBITER_LOCAL_DEVELOPMENT

    expect(readNodeEnv).toThrow(
      'NODE_ENV must be production, test, or development.',
    )
  })
})
