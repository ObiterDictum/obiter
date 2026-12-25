import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Badge, Button, EmptyState, Skeleton } from '@obiter/ui'
import {
  departedMembersResponseSchema,
  type ArchivedPrivateItem,
} from '@obiter/contracts'
import { ApiError, apiFetchValidated, isApiNotFound } from '../api'
import { formatDateTime } from '../format'
import { RestoreArchivedItemDialog } from './restore-archived-item-dialog'
import { SavedNotice, SectionHeading } from './settings-fields'

export { departedMembersResponseSchema }

export function DepartedMembersSection({
  organisationId,
  selfId,
  active,
}: {
  organisationId: string
  selfId: string
  active: boolean
}) {
  const [restoreRequest, setRestoreRequest] = useState<{
    archive: ArchivedPrivateItem
    departedUserId: string
  } | null>(null)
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

  return (
    <div className="flex flex-col gap-6 border-t border-line pt-8">
      <SectionHeading
        id="settings-departed-members-heading"
        level="h3"
        title="Departed members & 30-day archive"
        description="Private unshared work from departed members is retained for 30 days for owner-only recovery before permanent purge."
      />

      {restoreRequest ? (
        <RestoreArchivedItemDialog
          organisationId={organisationId}
          selfId={selfId}
          archive={restoreRequest.archive}
          departedUserId={restoreRequest.departedUserId}
          onClose={() => setRestoreRequest(null)}
          onRestored={(message) => {
            setRestoreRequest(null)
            setRestoredMessage(message)
          }}
        />
      ) : null}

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
                            onClick={() => {
                              setRestoredMessage(null)
                              setRestoreRequest({
                                archive,
                                departedUserId: departure.departedUserId,
                              })
                            }}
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
