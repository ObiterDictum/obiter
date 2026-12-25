import { describe, expect, it } from 'bun:test'
import {
  conflictCheckRequestSchema,
  conflictCheckResponseSchema,
  createEthicalWallRequestSchema,
  ethicalWallListResponseSchema,
  liftEthicalWallRequestSchema,
} from './index'

describe('ethical wall and conflict check contracts', () => {
  it('validates ethical wall creation, listing, and lifting payloads', () => {
    const create = createEthicalWallRequestSchema.parse({
      blockedUserId: 'usr_2',
      reason: 'Previously advised opposing party on related acquisition.',
    })
    expect(create.blockedUserId).toBe('usr_2')

    const lift = liftEthicalWallRequestSchema.parse({
      reason: 'Conflict waived in writing by both clients.',
    })
    expect(lift.reason).toContain('Conflict waived')

    const list = ethicalWallListResponseSchema.parse({
      walls: [
        {
          id: 'ew_1',
          organisationId: 'org_1',
          matterId: 'mat_1',
          blockedUserId: 'usr_2',
          blockedUserName: 'Alex Mercer',
          blockedUserEmail: 'alex@firm.example',
          reason: 'Opposing counsel conflict.',
          createdBy: 'usr_1',
          createdAt: '2026-06-01T10:00:00Z',
          liftedAt: null,
          liftedBy: null,
          liftReason: null,
        },
      ],
    })
    expect(list.walls).toHaveLength(1)
  })

  it('rejects empty ethical wall reasons and short conflict queries', () => {
    expect(
      createEthicalWallRequestSchema.safeParse({
        blockedUserId: 'usr_2',
        reason: '   ',
      }).success,
    ).toBe(false)

    expect(conflictCheckRequestSchema.safeParse({ query: 'a' }).success).toBe(
      false,
    )
  })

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

  it('accepts hidden matches with a restricted sentinel matter id and no usable timestamp', () => {
    const response = conflictCheckResponseSchema.parse({
      query: 'Acme Holdings',
      checkedAt: '2026-06-01T11:00:00Z',
      totalMatches: 1,
      matches: [
        {
          matterId: 'restricted',
          matterName: 'Restricted matter',
          clientReference: '',
          status: 'active',
          matchedFields: ['matter_name'],
          matchedSnippet: null,
          walledOff: false,
          createdAt: null,
        },
      ],
    })
    expect(response.matches[0]?.matterId).toBe('restricted')
    expect(response.matches[0]?.createdAt).toBeNull()
  })
})
