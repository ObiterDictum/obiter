import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Badge, Button, EmptyState, Skeleton } from '@obiter/ui'
import { z } from 'zod'
import { ApiError, apiFetch, apiFetchValidated, isApiNotFound } from '../api'
import { formatDateTime } from '../format'
import { ErrorNotice, SavedNotice, SectionHeading } from './settings-fields'

const archivedItemSchema = z.object({
  id: z.string().min(1),
  departureId: z.string().min(1),
  entityType: z.string().min(1),
  entityId: z.string().min(1),
  itemLabel: z.string().min(1),
  archivedAt: z.string().datetime({ offset: true }),
  expiresAt: z.string().datetime({ offset: true }),
  restoredAt: z.string().datetime({ offset: true }).nullable(),
  restoredToUserId: z.string().min(1).nullable(),
  status: z.enum(['archived', 'restored', 'expired']).optional(),
})

const departedMemberSchema = z.object({
  id: z.string().min(1),
  departedUserId: z.string().min(1),
  emailSnapshot: z.string().min(1),
  nameSnapshot: z.string().min(1),
  successorUserId: z.string().min(1).nullable(),
  departedAt: z.string().datetime({ offset: true }),
  archiveExpiresAt: z.string().datetime({ offset: true }),
  transferredSharedCount: z.number().int().nonnegative(),
  archivedPrivateCount: z.number().int().nonnegative(),
  archivedItems: z.array(archivedItemSchema),
})

export const departedMembersResponseSchema = z.object({
  departedMembers: z.array(departedMemberSchema),
})

export function DepartedMembersSection({
  organisationId,
  active,
}: {
  organisationId: string
  active: boolean
}) {
  const queryClient = useQueryClient()
  const [restoringId, setRestoringId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [restoredMessage, setRestoredMessage] = useState<string | null>(null)

  const departuresQuery = useQuery({
    queryKey: ['organisation-departed-members', organisationId],
    queryFn: () =>
      apiFetchValidated(
        '/api/organisations/departed-members',
        departedMembersResponseSchema,
      ),
    enabled: active,
    retry: (count, error) => !isApiNotFound(error) && count < 1,
  })

  const restoreMutation = useMutation({
    mutationFn: async (archiveId: string) => {
      await apiFetch(
        `/api/organisations/departed-members/archives/${archiveId}/restore`,
        { method: 'POST', body: JSON.stringify({}) },
      )
    },
    onMutate: (archiveId) => {
      setRestoringId(archiveId)
      setActionError(null)
      setRestoredMessage(null)
    },
    onSuccess: async () => {
      setRestoredMessage('Archived item restored to your account.')
      await queryClient.invalidateQueries({
        queryKey: ['organisation-departed-members', organisationId],
      })
    },
    onError: (cause) => {
      setActionError(
        cause instanceof ApiError
          ? cause.message
          : 'Could not restore archived item.',
      )
    },
    onSettled: () => {
      setRestoringId(null)
    },
  })

  return (
    <div className="flex flex-col gap-6 border-t border-line pt-8">
      <SectionHeading
        id="settings-departed-members-heading"
        level="h3"
        title="Departed members & 30-day archive"
        description="Private unshared work from departed members is retained for 30 days for owner-only recovery before permanent purge."
      />

      {actionError ? <ErrorNotice message={actionError} /> : null}
      <SavedNotice
        message={restoredMessage ?? ''}
        show={restoredMessage !== null}
      />

      {departuresQuery.isPending ? (
        <Skeleton className="h-28" />
      ) : departuresQuery.isError && isApiNotFound(departuresQuery.error) ? (
        <EmptyState
          title="Departed member archive is not available yet"
          body="30-day private archive recovery is not enabled on this server yet."
        />
      ) : departuresQuery.isError ? (
        <p className="text-meta text-danger">
          {departuresQuery.error instanceof ApiError
            ? departuresQuery.error.message
            : 'Could not load departed member archives.'}
        </p>
      ) : departuresQuery.data.departedMembers.length === 0 ? (
        <EmptyState
          title="No departed members"
          body="When a member departs your organisation, their shared work transfers to a successor and private unshared items appear here for 30 days."
        />
      ) : (
        <ul className="flex flex-col gap-4">
          {departuresQuery.data.departedMembers.map((departure) => (
            <li
              key={departure.id}
              className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-body font-medium text-ink">
                    {departure.nameSnapshot}
                  </span>
                  <span className="text-caption text-muted">
                    {departure.emailSnapshot}
                  </span>
                </div>
                <span className="text-caption text-subtle">
                  Departed {formatDateTime(departure.departedAt)} · Archive
                  expires {formatDateTime(departure.archiveExpiresAt)}
                </span>
              </div>

              <p className="text-caption text-muted">
                {departure.transferredSharedCount} shared{' '}
                {departure.transferredSharedCount === 1 ? 'item' : 'items'}{' '}
                transferred · {departure.archivedPrivateCount} private{' '}
                {departure.archivedPrivateCount === 1 ? 'item' : 'items'}{' '}
                archived
              </p>

              {departure.archivedItems.length > 0 ? (
                <ul className="divide-y divide-hairline rounded-lg border border-line bg-raised">
                  {departure.archivedItems.map((archive) => {
                    const isRestored =
                      archive.status === 'restored' ||
                      archive.restoredAt !== null
                    const isExpired =
                      archive.status === 'expired' ||
                      (!isRestored &&
                        new Date(archive.expiresAt).getTime() <= Date.now())
                    return (
                      <li
                        key={archive.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
                      >
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <Badge tone="neutral">{archive.entityType}</Badge>
                          <span className="truncate text-meta font-medium text-ink">
                            {archive.itemLabel}
                          </span>
                          {isRestored ? (
                            <Badge tone="success">Restored</Badge>
                          ) : isExpired ? (
                            <Badge tone="warning">Expired</Badge>
                          ) : (
                            <Badge tone="info">Recoverable</Badge>
                          )}
                        </div>
                        {!isRestored && !isExpired ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            loading={restoringId === archive.id}
                            onClick={() => restoreMutation.mutate(archive.id)}
                          >
                            Restore
                          </Button>
                        ) : null}
                      </li>
                    )
                  })}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
