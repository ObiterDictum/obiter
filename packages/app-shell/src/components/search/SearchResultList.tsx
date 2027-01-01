import { ActSearchActions, ActSearchDetails } from './ActSearchDetails'
import { Link } from '@tanstack/react-router'
import { Button, StatusDot } from '@obiter/ui'
import { caseResultLocation } from '../../case-navigation'
import { formatDate } from '../../format'
import { provisionResultLocation } from '../../legislation-navigation'
import {
  JudgmentExtractProvenance,
  LegislationExtractProvenance,
  SearchSnippet,
} from './SearchSnippet'
import { FindCaseLawNotices } from './FindCaseLawNotices'
import { isFindCaseLawSource } from './provenance'
import type { SearchResultRow } from './searchResultRows'
import { getReadableCourtLabel } from './searchTypes'
import { legislationExtent, legislationNotices } from '../../legislation-copy'
import { LegislationLicence } from '../../legislation-licence'
import { LegislationNotice } from '../../legislation-notice'
import { legislationStatusDisplay } from '../../legislation-status'

export function SearchResultList({
  rows,
  selectedIndex,
  onSelectIndex,
  onPreview,
}: {
  rows: SearchResultRow[]
  selectedIndex: number
  onSelectIndex: (index: number) => void
  onPreview: (index: number) => void
}) {
  return (
    <div className="flex flex-col gap-3">
      <ul
        className="divide-y divide-line overflow-hidden rounded-lg bg-surface"
        aria-label="Search results"
      >
        {rows.map((row, index) => (
          <li key={`${row.kind}-${row.hit.id}`}>
            {row.kind === 'judgment' ? (
              <JudgmentResult
                row={row}
                index={index}
                selected={selectedIndex === index}
                onSelect={() => onSelectIndex(index)}
                onPreview={() => onPreview(index)}
              />
            ) : (
              <LegislationResult
                row={row}
                index={index}
                selected={selectedIndex === index}
                onSelect={() => onSelectIndex(index)}
                onPreview={() => onPreview(index)}
              />
            )}
          </li>
        ))}
      </ul>
      {rows.some(({ kind }) => kind === 'legislation') ? (
        <LegislationLicence />
      ) : null}
    </div>
  )
}

function JudgmentResult({
  row,
  index,
  selected,
  onSelect,
  onPreview,
}: {
  row: Extract<SearchResultRow, { kind: 'judgment' }>
  index: number
  selected: boolean
  onSelect: () => void
  onPreview: () => void
}) {
  const hit = row.hit
  const snippet = hit.snippets?.[0]
  return (
    <article
      aria-current={selected ? 'true' : undefined}
      data-result-index={index}
      data-current={selected ? 'true' : undefined}
      className="p-6 data-[current=true]:bg-raised"
      onFocus={onSelect}
      onMouseEnter={onSelect}
    >
      <div className="flex items-start justify-between gap-4">
        <h3 className="min-w-0 text-item leading-snug">
          <Link
            {...caseResultLocation(hit)}
            className="italic text-ink underline-offset-2 hover:underline"
          >
            {hit.title}
          </Link>
        </h3>
        <Button
          variant="secondary"
          size="sm"
          className="@pane-full:hidden"
          onClick={onPreview}
        >
          Preview
        </Button>
      </div>
      <p className="mt-1 flex flex-wrap items-center gap-2 text-meta text-subtle">
        <span>{hit.neutralCitation ?? 'No neutral citation'}</span>
        <span aria-hidden>·</span>
        <span>{getReadableCourtLabel(hit.court)}</span>
        <span aria-hidden>·</span>
        <span className="tabular-nums">{formatDate(hit.dateDecided)}</span>
      </p>
      {snippet ? (
        <>
          <SearchSnippet snippet={snippet} className="mt-3 max-w-[68ch]" />
          <JudgmentExtractProvenance hit={hit} snippet={snippet} />
        </>
      ) : (
        <p className="mt-3 text-meta text-muted">
          No extracted text for this result. Open the judgment to read the
          source.
        </p>
      )}
      <div className="mt-3 text-caption">
        <Link
          {...caseResultLocation(hit)}
          className="text-ink underline-offset-2 hover:underline"
        >
          Open judgment
        </Link>
      </div>
      {isFindCaseLawSource(hit.sourceUrl) ? (
        <div className="mt-3">
          <FindCaseLawNotices />
        </div>
      ) : null}
    </article>
  )
}

function LegislationResult({
  row,
  index,
  selected,
  onSelect,
  onPreview,
}: {
  row: Extract<SearchResultRow, { kind: 'legislation' }>
  index: number
  selected: boolean
  onSelect: () => void
  onPreview: () => void
}) {
  const hit = row.hit
  const isAct = !hit.labelPath
  const status = legislationStatusDisplay(
    hit.legislationStatus,
    hit.repealedFrom,
  )
  const extract = hit.snippets?.[0]?.text ?? hit.text
  const notices = isAct
    ? []
    : legislationNotices(hit.documentIdentity, hit.extent, hit.notice)
  return (
    <article
      aria-current={selected ? 'true' : undefined}
      data-result-index={index}
      data-current={selected ? 'true' : undefined}
      className="p-6 data-[current=true]:bg-raised"
      onFocus={onSelect}
      onMouseEnter={onSelect}
    >
      <div className="flex items-start justify-between gap-4">
        <h3 className="min-w-0 text-item leading-snug">
          <Link
            {...provisionResultLocation(hit)}
            className="text-ink underline-offset-2 hover:underline"
          >
            {isAct ? hit.title : `${hit.provisionLabel} · ${hit.title}`}
          </Link>
        </h3>
        <Button
          variant="secondary"
          size="sm"
          className="@pane-full:hidden"
          onClick={onPreview}
        >
          Preview
        </Button>
      </div>
      {isAct ? (
        <div className="mt-2 flex flex-col gap-3">
          <ActSearchDetails hit={hit} />
          <ActSearchActions hit={hit} />
        </div>
      ) : (
        <>
          {notices.length > 0 ? (
            <div className="mt-2 flex flex-col gap-1">
              {notices.map((notice, index) => (
                <LegislationNotice key={`${index}-${notice}`}>
                  {notice}
                </LegislationNotice>
              ))}
            </div>
          ) : null}
          <div className="mt-1 flex flex-wrap items-center gap-2 text-meta text-subtle">
            <span>{legislationExtent(hit.extent).label}</span>
            <span aria-hidden>·</span>
            <StatusDot tone={status.tone}>{status.label}</StatusDot>
          </div>
          {extract ? (
            <>
              <p className="mt-2 max-w-[68ch] text-meta leading-relaxed text-muted">
                {extract}
              </p>
              <LegislationExtractProvenance hit={hit} />
            </>
          ) : null}
        </>
      )}
    </article>
  )
}
