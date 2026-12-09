import { useEffect, useRef, useState } from 'react'
import {
  Button,
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Skeleton,
} from '@obiter/ui'
import { apiFetch } from '../api'
import { getReadableCourtLabel } from '../components/search/searchTypes'
import { formatDate } from '../format'
import type {
  CaseLawDocumentResponse,
  CaseLawParagraph,
} from './case-law-document-query'

export interface JudgmentPreviewTarget {
  readonly authorityId: string
  readonly title: string
  readonly neutralCitation: string | null
  readonly paragraphNumber: number | null
}

type LoadState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'loaded'; readonly data: CaseLawDocumentResponse }
  | { readonly status: 'error' }

function extractParagraphs(data: CaseLawDocumentResponse): CaseLawParagraph[] {
  return data.document.paragraphs ?? []
}

export function JudgmentPreviewDialog({
  target,
  open,
  onOpenChange,
}: {
  target: JudgmentPreviewTarget | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<LoadState>({ status: 'idle' })
  const highlightedRef = useRef<HTMLDivElement | null>(null)
  const authorityId = target?.authorityId ?? null

  useEffect(() => {
    if (!open || !authorityId) return
    let cancelled = false
    setState({ status: 'loading' })
    apiFetch<CaseLawDocumentResponse>(
      `/api/search/documents/${encodeURIComponent(authorityId)}`,
    )
      .then((data) => {
        if (!cancelled) setState({ status: 'loaded', data })
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error' })
      })
    return () => {
      cancelled = true
    }
  }, [open, authorityId, attempt])

  useEffect(() => {
    if (state.status !== 'loaded' || !highlightedRef.current) return
    highlightedRef.current.scrollIntoView?.({
      block: 'center',
      behavior: 'smooth',
    })
  }, [state, target?.paragraphNumber])

  const paragraphs =
    state.status === 'loaded' ? extractParagraphs(state.data) : []
  const doc = state.status === 'loaded' ? state.data.document : null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[85vh] w-[min(860px,calc(100vw-2rem))] max-w-[860px] flex-col overflow-hidden p-0"
        size="lg"
      >
        <div className="flex items-start justify-between gap-4 border-b border-rule px-6 py-4">
          <div className="min-w-0">
            <DialogTitle className="font-serif text-lg">
              {doc?.title ?? target?.title ?? 'Judgment'}
            </DialogTitle>
            <DialogDescription className="mt-1 flex flex-wrap items-center gap-2 font-mono text-caption text-muted">
              {(doc?.neutralCitation ?? target?.neutralCitation) ? (
                <span>{doc?.neutralCitation ?? target?.neutralCitation}</span>
              ) : null}
              {doc?.court ? (
                <span>· {getReadableCourtLabel(doc.court)}</span>
              ) : null}
              {doc?.dateDecided ? (
                <span>· {formatDate(doc.dateDecided)}</span>
              ) : null}
              {target?.paragraphNumber ? (
                <span className="rounded-sm border border-accent bg-accent/15 px-1.5 py-0.5 text-ink">
                  Paragraph [{target.paragraphNumber}]
                </span>
              ) : null}
            </DialogDescription>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {authorityId ? (
              <a
                href={`/cases/${encodeURIComponent(authorityId)}${target?.paragraphNumber ? `#p-${target.paragraphNumber}` : ''}`}
                className="whitespace-nowrap rounded-sm border border-rule px-2.5 py-1 text-caption text-muted hover:text-ink"
              >
                Open full page
              </a>
            ) : null}
            <DialogCloseButton inline />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {state.status === 'idle' || state.status === 'loading' ? (
            <div className="flex flex-col gap-3" aria-busy="true">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          ) : state.status === 'error' ? (
            <div className="flex flex-col items-start gap-3">
              <p className="text-meta text-muted">
                This judgment could not be loaded right now.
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
          ) : state.data.withdrawn ? (
            <div className="rounded-sm border border-rule bg-panel p-4 text-meta text-muted">
              {state.data.withdrawn.message}
            </div>
          ) : paragraphs.length === 0 ? (
            <p className="text-meta text-muted">
              No paragraph text is stored for this judgment.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {paragraphs.map((paragraph, index) => {
                const isTarget =
                  target?.paragraphNumber !== null &&
                  target?.paragraphNumber !== undefined &&
                  paragraph.paragraphNumber === target.paragraphNumber
                return (
                  <div
                    key={`${paragraph.id}-${index}`}
                    ref={isTarget ? highlightedRef : undefined}
                    className={
                      isTarget
                        ? 'rounded-md border border-accent bg-accent/10 px-4 py-3 text-body leading-relaxed text-ink'
                        : 'px-2 py-1 text-body leading-relaxed text-ink/90'
                    }
                  >
                    <span className="mr-2 font-mono text-caption text-subtle">
                      [{paragraph.label ?? paragraph.paragraphNumber}]
                    </span>
                    <span>{paragraph.text}</span>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
