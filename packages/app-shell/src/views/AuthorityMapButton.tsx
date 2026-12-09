import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  authorityMapResponseSchema,
  type AuthorityMapResponse,
} from '@obiter/contracts'
import {
  Button,
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Skeleton,
} from '@obiter/ui'
import { apiUrl } from '../lib/api-url'
import { AgentDiagram } from './agent-diagram'

export interface AuthorityMapTarget {
  readonly citation?: string | null
  readonly statute?: string | null
  readonly title: string
}

function authorityMapRequestUrl(target: AuthorityMapTarget): string {
  const params = new URLSearchParams()
  if (target.citation?.trim()) params.set('citation', target.citation.trim())
  if (target.statute?.trim()) params.set('statute', target.statute.trim())
  if (target.title.trim()) params.set('title', target.title.trim())
  return apiUrl(`/api/search/authority-map?${params.toString()}`)
}

async function fetchAuthorityMap(
  target: AuthorityMapTarget,
): Promise<AuthorityMapResponse> {
  const response = await fetch(authorityMapRequestUrl(target), {
    credentials: 'include',
  })
  if (!response.ok) {
    throw new Error('Authority map could not be loaded.')
  }
  return authorityMapResponseSchema.parse(await response.json())
}

export function AuthorityMapButton({
  target,
  appearance = 'button',
}: {
  target: AuthorityMapTarget
  appearance?: 'button' | 'link'
}) {
  const [open, setOpen] = useState(false)
  const queryKey = [
    'authority-map',
    target.citation ?? '',
    target.statute ?? '',
    target.title,
  ] as const
  const query = useQuery({
    queryKey,
    enabled: open,
    staleTime: 60_000,
    queryFn: () => fetchAuthorityMap(target),
  })
  const mapId = `authority-map-${target.citation ?? target.statute ?? target.title}`

  return (
    <>
      {appearance === 'link' ? (
        <button
          type="button"
          className="cursor-pointer text-meta text-ink underline-offset-2 hover:underline"
          onClick={() => setOpen(true)}
        >
          Authority map
        </button>
      ) : (
        <Button
          type="button"
          variant="secondary"
          size="md"
          onClick={() => setOpen(true)}
        >
          Authority map
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="max-h-[88vh] w-[min(960px,calc(100vw-2rem))] max-w-[960px] overflow-y-auto p-6"
          size="lg"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <DialogTitle>Authority map</DialogTitle>
              <DialogDescription className="mb-4">
                {target.citation
                  ? `${target.title} (${target.citation})`
                  : target.title}
              </DialogDescription>
            </div>
            <DialogCloseButton />
          </div>
          {query.isPending ? (
            <div className="flex flex-col gap-3 py-4" aria-busy="true">
              <Skeleton className="h-8 w-64" />
              <Skeleton className="h-72 w-full" />
            </div>
          ) : query.isError ? (
            <div className="flex flex-col items-start gap-3 py-4">
              <p className="text-meta text-muted">
                The authority map could not be loaded right now.
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void query.refetch()}
              >
                Retry
              </Button>
            </div>
          ) : query.data.diagram ? (
            <AgentDiagram
              block={query.data.diagram}
              run={{
                id: mapId,
                matterId: null,
                evidence: query.data.evidence,
              }}
            />
          ) : (
            <p className="py-4 text-meta text-muted">
              No verified authority map is recorded for this source yet.
            </p>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
