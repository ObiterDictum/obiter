import { useEffect, useState } from 'react'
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

type LoadState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'loaded'; readonly data: AuthorityMapResponse }
  | { readonly status: 'error' }

function authorityMapRequestUrl(target: AuthorityMapTarget): string {
  const params = new URLSearchParams()
  if (target.citation?.trim()) params.set('citation', target.citation.trim())
  if (target.statute?.trim()) params.set('statute', target.statute.trim())
  if (target.title.trim()) params.set('title', target.title.trim())
  return apiUrl(`/api/search/authority-map?${params.toString()}`)
}

export function AuthorityMapButton({
  target,
  appearance = 'button',
}: {
  target: AuthorityMapTarget
  appearance?: 'button' | 'link'
}) {
  const [open, setOpen] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<LoadState>({ status: 'idle' })
  const requestUrl = authorityMapRequestUrl(target)
  const mapId = `authority-map-${target.citation ?? target.statute ?? target.title}`

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    setState({ status: 'loading' })
    fetch(requestUrl, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('Authority map could not be loaded.')
        const parsed = authorityMapResponseSchema.parse(await response.json())
        if (!controller.signal.aborted) {
          setState({ status: 'loaded', data: parsed })
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setState({ status: 'error' })
        }
      })
    return () => controller.abort()
  }, [open, requestUrl, attempt])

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
            <div className="flex shrink-0 items-center gap-2">
              <a
                href={`/map?q=${encodeURIComponent(target.citation ?? target.title)}`}
                className="whitespace-nowrap rounded-sm border border-rule px-2.5 py-1 text-meta text-muted hover:text-ink"
              >
                Open full map
              </a>
              <DialogCloseButton inline />
            </div>
          </div>
          {state.status === 'idle' || state.status === 'loading' ? (
            <div className="flex flex-col gap-3 py-4" aria-busy="true">
              <Skeleton className="h-8 w-64" />
              <Skeleton className="h-72 w-full" />
            </div>
          ) : state.status === 'error' ? (
            <div className="flex flex-col items-start gap-3 py-4">
              <p className="text-meta text-muted">
                The authority map could not be loaded right now.
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setAttempt((count) => count + 1)}
              >
                Retry
              </Button>
            </div>
          ) : state.data.diagram ? (
            <AgentDiagram
              block={state.data.diagram}
              run={{
                id: mapId,
                matterId: null,
                evidence: state.data.evidence,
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
