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
    <details className="group min-w-0 rounded-lg border border-line/70 bg-surface-subtle/50 px-4 py-2.5">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-meta text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
        <span className="inline-flex items-center gap-2">
          <span
            aria-hidden
            className="text-caption transition-transform group-open:rotate-90"
          >
            ▸
          </span>
          <span id="matter-model-traces" className="font-medium">
            AI model traces
          </span>
        </span>
        {tracesQuery.data ? (
          <span className="text-caption text-subtle">
            {tracesQuery.data.traces.length}{' '}
            {tracesQuery.data.traces.length === 1 ? 'call' : 'calls'}
          </span>
        ) : null}
      </summary>

      <div className="mt-4">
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
      </div>
    </details>
  )
}
