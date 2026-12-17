import { useQuery } from '@tanstack/react-query'
import {
  auditEventListResponseSchema,
  type MeResponse,
} from '@obiter/contracts'
import { EmptyState, Skeleton } from '@obiter/ui'
import { ApiError, apiFetchValidated, isApiNotFound } from '../api'
import { AuditTimeline } from './audit-timeline'
import { ErrorNotice, SectionHeading } from './settings-fields'

export function MyActivitySection({
  me,
  active,
}: {
  me: MeResponse
  active: boolean
}) {
  const activityQuery = useQuery({
    queryKey: ['my-activity', me.user.id],
    queryFn: () =>
      apiFetchValidated('/api/me/activity', auditEventListResponseSchema),
    enabled: active,
    retry: (count, error) => !isApiNotFound(error) && count < 1,
  })

  return (
    <section
      hidden={!active}
      aria-label="My activity"
      className="flex flex-col gap-6"
    >
      <SectionHeading
        id="settings-my-activity-heading"
        level="h3"
        title="My activity"
        description="Your recent auditable actions across web, desktop, Word add-in, and agent surfaces. Titles of private items you no longer have access to are redacted."
      />

      {activityQuery.isPending ? (
        <Skeleton className="h-40" />
      ) : activityQuery.isError && isApiNotFound(activityQuery.error) ? (
        <EmptyState
          title="Activity history is not available yet"
          body="Personal activity history is not enabled on this server yet. Your actions will appear here once the update is deployed."
        />
      ) : activityQuery.isError ? (
        <ErrorNotice
          message={
            activityQuery.error instanceof ApiError
              ? activityQuery.error.message
              : 'Could not load your activity history.'
          }
        />
      ) : (
        <AuditTimeline
          events={activityQuery.data.events}
          showActor={false}
          emptyTitle="No recent activity"
          emptyBody="Your auditable actions will appear here as you work."
        />
      )}
    </section>
  )
}
