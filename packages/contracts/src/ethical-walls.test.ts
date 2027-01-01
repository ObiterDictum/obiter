import { describe, expect, it } from 'bun:test'
import { conflictCheckResponseSchema } from './index'

describe('ethical wall and conflict check contracts', () => {
  it('validates metadata-only conflict check responses including walled-off matches', () => {
    const response = conflictCheckResponseSchema.parse({
      query: 'Acme Holdings',
      checkedAt: '2026-06-01T11:00:00Z',
      totalMatches: 1,
      matches: [
        {
          matterId: 'mat_9',
          matterName: 'Acme Holdings v Beta Ltd',
          clientReference: 'ACME-2026-01',
          status: 'active',
          matchedFields: ['matter_name', 'known_party'],
          matchedSnippet: 'Acme Holdings Ltd',
          walledOff: true,
          createdAt: '2026-05-01T09:00:00Z',
        },
      ],
    })
    expect(response.matches[0]?.walledOff).toBe(true)
  })
})
