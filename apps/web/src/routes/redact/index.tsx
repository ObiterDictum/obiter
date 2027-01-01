import { RedactionRunsView } from '@obiter/redact-ui'
import {
  redactedCopiesQueryOptions,
  redactionRunsQueryOptions,
} from '@obiter/redact-ui/hooks'
import { currentUserQueryOptions, guardAuth } from '@obiter/app-shell'
import { createFileRoute, useNavigate } from '@tanstack/react-router'

export const Route = createFileRoute('/redact/')({
  codeSplitGroupings: [['loader'], ['component']],
  loader: async ({ context, location }) => {
    await guardAuth(location, () =>
      context.queryClient.ensureQueryData(currentUserQueryOptions()),
    )
    await context.queryClient.prefetchQuery(redactionRunsQueryOptions())
    await context.queryClient.prefetchQuery(redactedCopiesQueryOptions())
  },
  component: RedactionRunsRoute,
})

function RedactionRunsRoute() {
  const navigate = useNavigate()
  return (
    <RedactionRunsView
      onOpenRun={(runId) =>
        navigate({ to: '/redact/$runId', params: { runId } })
      }
      onOpenDocument={({ matterId, documentId }) => {
        void navigate({
          to: '/matters/$matterId/documents/$documentId',
          params: { matterId, documentId },
        })
      }}
    />
  )
}
