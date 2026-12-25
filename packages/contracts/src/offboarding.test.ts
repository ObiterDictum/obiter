import { describe, expect, it } from 'bun:test'
import {
  departedMembersResponseSchema,
  restoreArchivedPrivateItemRequestSchema,
} from './offboarding'

describe('offboarding archive contracts', () => {
  it('requires a nonempty restore recipient and never accepts extra fields', () => {
    expect(
      restoreArchivedPrivateItemRequestSchema.parse({
        targetUserId: 'usr_successor',
      }),
    ).toEqual({ targetUserId: 'usr_successor' })
    expect(
      restoreArchivedPrivateItemRequestSchema.safeParse({ targetUserId: ' ' })
        .success,
    ).toBe(false)
    expect(
      restoreArchivedPrivateItemRequestSchema.safeParse({
        targetUserId: 'usr_successor',
        extra: true,
      }).success,
    ).toBe(false)
  })

  it('validates departed member archives returned to owners', () => {
    const response = departedMembersResponseSchema.parse({
      departedMembers: [
        {
          id: 'dep_1',
          departedUserId: 'usr_former',
          emailSnapshot: 'former@firm.uk',
          nameSnapshot: 'Jordan Counsel',
          successorUserId: 'usr_owner',
          departedAt: '2026-06-01T10:00:00Z',
          archiveExpiresAt: '2099-07-01T10:00:00Z',
          transferredSharedCount: 1,
          archivedPrivateCount: 1,
          archivedItems: [
            {
              id: 'arc_1',
              departureId: 'dep_1',
              entityType: 'matter',
              entityId: 'mat_private_1',
              itemLabel: 'Synthetic private matter',
              archivedAt: '2026-06-01T10:00:00Z',
              expiresAt: '2099-07-01T10:00:00Z',
              restoredAt: null,
              restoredToUserId: null,
              status: 'archived',
            },
          ],
        },
      ],
    })
    expect(response.departedMembers[0]?.archivedItems[0]?.status).toBe(
      'archived',
    )
  })
})
