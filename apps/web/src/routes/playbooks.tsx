import { PlaybooksRouteView, prefetchPlaybooksData } from '@obiter/app-shell'
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/playbooks')({
  loader: async ({ context, location }) => {
    await prefetchPlaybooksData(context.queryClient, location)
  },
  component: PlaybooksRouteComponent,
})

function PlaybooksRouteComponent() {
  return <PlaybooksRouteView />
}
