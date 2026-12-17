import { useQuery } from '@tanstack/react-query'
import { auditEventListResponseSchema } from '@obiter/contracts'
import { EmptyState, Skeleton } from '@obiter/ui'
import { ApiError, apiFetchValidated, isApiNotFound } from '../api'
import { AuditTimeline } from './audit-timeline'
import { ErrorNotice } from './settings-fields'

export function MatterProvenanceSection({ matterId }: { matterId: string }) {
  const provenanceQuery = useQuery({
    queryKey: ['matter-audit-events', matterId],
    queryFn: () =>
      apiFetchValidated(
        `/api/matters/${matterId}/audit-events`,
        auditEventListResponseSchema,
      ),
    retry: (count, error) => !isApiNotFound(error) && count < 1,
  })

  return (
    <section aria-labelledby="matter-provenance" className="min-w-0">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-4">
        <h2 id="matter-provenance" className="text-section text-ink">
          Provenance
        </h2>
        {provenanceQuery.data ? (
          <span className="text-meta text-subtle">
            {provenanceQuery.data.events.length}{' '}
            {provenanceQuery.data.events.length === 1 ? 'event' : 'events'}
          </span>
        ) : null}
      </div>

      {provenanceQuery.isPending ? (
        <Skeleton className="h-32" />
      ) : provenanceQuery.isError && isApiNotFound(provenanceQuery.error) ? (
        <EmptyState
          title="Provenance timeline is not available yet"
          body="Matter provenance history is not enabled on this server yet."
        />
      ) : provenanceQuery.isError ? (
        <ErrorNotice
          message={
            provenanceQuery.error instanceof ApiError
              ? provenanceQuery.error.message
              : 'The provenance timeline could not be loaded.'
          }
        />
      ) : (
        <AuditTimeline
          events={provenanceQuery.data.events}
          matterId={matterId}
          compact
          emptyTitle="No provenance events recorded yet"
          emptyBody="Document edits, version saves, redactions and verification runs on this matter will appear here."
        />
      )}
    </section>
  )
}
