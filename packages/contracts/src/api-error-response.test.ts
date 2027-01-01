import { describe, expect, it } from 'bun:test'
import { parseApiErrorResponse } from './api-error-response'

describe('parseApiErrorResponse — the light parser matches the zod contract', () => {
  it('does not expose malformed or unrelated uncovered-matter data', () => {
    for (const uncoveredMatters of [
      [],
      null,
      [{ matterId: 'm1' }],
      [{ matterId: '', title: 'Matter' }],
      [{ matterId: 'm1', title: 42 }],
    ]) {
      expect(
        parseApiErrorResponse({
          error: {
            code: 'conflict_detected',
            message: 'Conflict.',
            requestId: 'req_1',
            uncoveredMatters,
          },
        })?.error.uncoveredMatters,
      ).toBeUndefined()
    }
    expect(
      parseApiErrorResponse({
        error: {
          code: 'forbidden',
          message: 'Forbidden.',
          requestId: 'req_1',
          uncoveredMatters: [{ matterId: 'm1', title: 'Matter' }],
        },
      })?.error.uncoveredMatters,
    ).toBeUndefined()
  })
})
