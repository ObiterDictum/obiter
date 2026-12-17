import { useQuery } from '@tanstack/react-query'
import { modelCallTraceListResponseSchema } from '@obiter/contracts'
import { EmptyState, Skeleton } from '@obiter/ui'
import { ApiError, apiFetchValidated, isApiNotFound } from '../api'
import { ModelTraceInspector } from './model-trace-inspector'
import { ErrorNotice } from './settings-fields'

export function MatterModelTracesSection({ matterId }: { matterId: string }) {
  const tracesQuery = useQuery({
    queryKey: ['matter-model-traces', matterId],
    queryFn: () =>
      apiFetchValidated(
        `/api/matters/${matterId}/model-traces`,
        modelCallTraceListResponseSchema,
      ),
    retry: (count, error) => !isApiNotFound(error) && count < 1,
  })

  return (
    <section aria-labelledby="matter-model-traces" className="min-w-0">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-4">
        <h2 id="matter-model-traces" className="text-section text-ink">
          AI model traces
        </h2>
        {tracesQuery.data ? (
          <span className="text-meta text-subtle">
            {tracesQuery.data.traces.length}{' '}
            {tracesQuery.data.traces.length === 1 ? 'call' : 'calls'}
          </span>
        ) : null}
      </div>

      {tracesQuery.isPending ? (
        <Skeleton className="h-32" />
      ) : tracesQuery.isError && isApiNotFound(tracesQuery.error) ? (
        <EmptyState
          title="Model trace ledger is not available yet"
          body="AI model trace inspection is not enabled on this server yet."
        />
      ) : tracesQuery.isError ? (
        <ErrorNotice
          message={
            tracesQuery.error instanceof ApiError
              ? tracesQuery.error.message
              : 'Model traces could not be loaded.'
          }
        />
      ) : (
        <ModelTraceInspector
          traces={tracesQuery.data.traces}
          matterId={matterId}
          compact
          emptyTitle="No AI model calls recorded on this matter yet"
          emptyBody="Agent, Redact and Verify model calls touching this matter will appear here with SHA-256 prompt hashes and egress metadata."
        />
      )}
    </section>
  )
}
