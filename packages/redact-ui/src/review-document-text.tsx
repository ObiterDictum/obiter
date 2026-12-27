import type { ReactNode } from 'react'
import type { RedactionSpan } from '@obiter/redaction-policy'
import { Tooltip, TooltipContent, TooltipTrigger } from '@obiter/ui'
import {
  categoryClasses,
  categoryLabel,
  confidenceLabel,
  decisionMarkClass,
  sourceLabel,
  spanDecisionState,
} from './span-copy'
import type { RedactionRun } from './types'

const sourceClasses = {
  rampart_model: 'border-solid',
  rampart_deterministic: 'border-dotted',
  uk_supplement: 'border-dashed',
} satisfies Record<RedactionSpan['source'], string>

export function CategoryLegend({
  categories,
}: {
  categories: RedactionSpan['category'][]
}) {
  if (!categories.length) return null
  return (
    <ul
      className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-muted"
      aria-label="Category colours in this document"
    >
      {categories.map((category) => (
        <li key={category} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={`size-2.5 rounded-xs ${categoryClasses[category]}`}
          />
          {categoryLabel[category]}
        </li>
      ))}
    </ul>
  )
}

export function HighlightedText({
  text,
  run,
  selectedId,
  onSelect,
}: {
  text: string
  run: Pick<RedactionRun, 'spans' | 'decisions'>
  selectedId: string | null
  onSelect: (id: string) => void
}) {
  const rank = (span: RedactionSpan) =>
    span.end - span.start + (run.decisions[span.id] ? text.length : 0)
  const spans = [...run.spans].sort((left, right) => rank(left) - rank(right))
  const edges = [0, ...spans.flatMap((span) => [span.start, span.end])].sort(
    (left, right) => left - right,
  )
  return (
    <article
      className="max-w-[68ch] text-base leading-relaxed whitespace-pre-wrap wrap-anywhere"
      aria-label="Original document text"
    >
      {edges.map((from, index) => {
        const part = text.slice(from, edges[index + 1])
        const marks = spans.filter(
          (span) => span.start <= from && span.end > from,
        )
        const chosen = marks.findIndex((span) => span.id === selectedId)
        const span = marks[chosen] ?? marks[0]
        if (!part || !span) return part
        const selected = chosen >= 0
        return (
          <Tooltip key={from}>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  data-span-id={span.id}
                  onClick={() =>
                    onSelect((marks[(chosen + 1) % marks.length] ?? span).id)
                  }
                  className={[
                    'inline rounded-sm border-b-2 px-0.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                    categoryClasses[span.category],
                    sourceClasses[span.source],
                    marks[1] ? 'underline decoration-double' : '',
                    decisionMarkClass[
                      spanDecisionState(run.decisions[span.id]?.decision)
                    ],
                    selected ? 'inset-ring-2 inset-ring-ring' : '',
                  ].join(' ')}
                  aria-pressed={selected}
                />
              }
            >
              {part}
              <span className="sr-only">
                {[...new Set([span, ...marks])].map(
                  (mark, order) =>
                    `, ${order ? 'overlaps ' : ''}${categoryLabel[mark.category]}${mark.text === part ? '' : `: ${mark.text}`}`,
                )}
              </span>
            </TooltipTrigger>
            <TooltipContent>
              {`${categoryLabel[span.category]} · ${sourceLabel[span.source].toLowerCase()} · ${confidenceLabel[span.confidence].toLowerCase()} confidence`}
            </TooltipContent>
          </Tooltip>
        )
      })}
    </article>
  )
}

export function Paper({ children }: { children: ReactNode }) {
  return (
    <div className="flex justify-center px-12 py-8 @max-pane:px-8">
      <div
        data-theme="light"
        className="w-full max-w-[860px] rounded-lg bg-paper px-10 py-10 text-body text-paper-ink shadow-md"
      >
        {children}
      </div>
    </div>
  )
}
