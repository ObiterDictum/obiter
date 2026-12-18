import { prefetchPlaybooksData } from '@obiter/app-shell'
import { PlaybooksRouteView } from '@obiter/app-shell/views/playbooks'
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/playbooks')({
  codeSplitGroupings: [['loader'], ['component']],
  loader: async ({ context, location }) => {
    await prefetchPlaybooksData(context.queryClient, location)
  },
  component: PlaybooksRouteComponent,
})

function PlaybooksRouteComponent() {
  return <PlaybooksRouteView />
}
