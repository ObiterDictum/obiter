import { ActSearchActions, ActSearchDetails } from './ActSearchDetails'
import { AuthorityMapButton } from '../../views/AuthorityMapButton'
import { Link } from '@tanstack/react-router'
import { Card, CardBody, CardFoot, CardHead, StatusDot } from '@obiter/ui'
import { Scales } from '@obiter/ui/icons'
import { caseResultLocation } from '../../case-navigation'
import { formatDate } from '../../format'
import {
  legislationExtent,
  legislationNotices,
  legislationTypeName,
} from '../../legislation-copy'
import { provisionResultLocation } from '../../legislation-navigation'
import { LegislationLicence } from '../../legislation-licence'
import { LegislationNotice } from '../../legislation-notice'
import {
  JudgmentExtractProvenance,
  LegislationExtractProvenance,
} from './SearchSnippet'
import { FindCaseLawNotices } from './FindCaseLawNotices'
import { isFindCaseLawSource } from './provenance'
import type { SearchResultRow } from './searchResultRows'
import { getReadableCourtLabel } from './searchTypes'
import {
  legislationCheckedLabel,
  legislationStatusDisplay,
} from '../../legislation-status'

export function SearchPreview({
  row,
  embedded = false,
}: {
  row: SearchResultRow | undefined
  embedded?: boolean
}) {
  if (!row) {
    return (
      <Card aria-label="Result preview">
        {embedded ? null : <CardHead title="Preview" />}
        <CardBody className={embedded ? undefined : 'pt-6'}>
          <p className="text-meta text-muted">
            Select a result to see the source text and where it came from.
          </p>
        </CardBody>
      </Card>
    )
  }
  return row.kind === 'judgment' ? (
    <JudgmentPreview row={row} embedded={embedded} />
  ) : (
    <LegislationPreview row={row} embedded={embedded} />
  )
}

function JudgmentPreview({
  row,
  embedded,
}: {
  row: Extract<SearchResultRow, { kind: 'judgment' }>
  embedded: boolean
}) {
  const hit = row.hit
  const snippet = hit.snippets?.[0]
  return (
    <Card aria-label="Result preview">
      {embedded ? null : <CardHead title="Preview" />}
      <CardBody className="flex flex-col gap-4 pt-6">
        <p className="text-meta text-subtle">
          Judgment · {getReadableCourtLabel(hit.court)}
        </p>
        <h2 className="text-section leading-snug">
          <span className="italic">{hit.title}</span>
        </h2>
        <p className="flex flex-wrap items-center gap-2 text-meta text-subtle">
          <span>{hit.neutralCitation ?? 'No neutral citation'}</span>
          <span aria-hidden>·</span>
          <span className="tabular-nums">{formatDate(hit.dateDecided)}</span>
        </p>
        {snippet ? (
          <div className="rounded-md bg-fill p-4">
            <p className="flex items-center gap-1 text-caption text-subtle">
              <Scales aria-hidden size={12} /> Judgment extract
            </p>
            <p className="mt-1 text-meta leading-relaxed text-ink">
              {snippet.text}
            </p>
            <JudgmentExtractProvenance hit={hit} snippet={snippet} />
          </div>
        ) : (
          <p className="text-meta text-muted">
            No extracted text for this result. Open the judgment to read the
            source.
          </p>
        )}
        <p className="text-caption text-subtle">
          Extracted from the judgment, not an Obiter summary.
        </p>
      </CardBody>
      <CardFoot>
        <Link
          {...caseResultLocation(hit)}
          className="text-meta text-ink underline-offset-2 hover:underline"
        >
          Open judgment
        </Link>
        <AuthorityMapButton
          appearance="link"
          target={{
            citation: hit.neutralCitation,
            title: hit.title,
          }}
        />
        <a
          href={hit.sourceUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="text-meta text-ink underline-offset-2 hover:underline"
        >
          Open original
        </a>
      </CardFoot>
      {isFindCaseLawSource(hit.sourceUrl) ? (
        <div className="px-6 pt-2 pb-6">
          <FindCaseLawNotices key={hit.id} />
        </div>
      ) : null}
    </Card>
  )
}

function LegislationPreview({
  row,
  embedded,
}: {
  row: Extract<SearchResultRow, { kind: 'legislation' }>
  embedded: boolean
}) {
  const hit = row.hit
  if (!hit.labelPath) {
    return (
      <Card aria-label="Result preview">
        {embedded ? null : <CardHead title="Preview" />}
        <CardBody className="flex flex-col gap-4 pt-6">
          <p className="text-meta text-subtle">
            {legislationTypeName(hit.documentIdentity)}
          </p>
          <h2 className="text-section leading-snug">{hit.title}</h2>
          <ActSearchDetails hit={hit} />
        </CardBody>
        <CardFoot>
          <ActSearchActions hit={hit} />
          <AuthorityMapButton
            appearance="link"
            target={{
              statute: hit.documentIdentity,
              title: hit.title,
            }}
          />
        </CardFoot>
      </Card>
    )
  }
  const outdated = hit.legislationStatus === 'amended_not_held'
  const status = legislationStatusDisplay(
    hit.legislationStatus,
    hit.repealedFrom,
  )
  const extract = hit.snippets?.[0]?.text ?? hit.text
  const notices = legislationNotices(
    hit.documentIdentity,
    hit.extent,
    hit.notice,
  )
  return (
    <Card aria-label="Result preview">
      {embedded ? null : <CardHead title="Preview" />}
      <CardBody className="flex flex-col gap-4 pt-6">
        <p className="text-meta text-subtle">
          Legislation · legislation.gov.uk
        </p>
        <h2 className="text-section leading-snug">
          {hit.provisionLabel} · {hit.title}
        </h2>
        {notices.length > 0 ? (
          <div
            className={
              outdated || hit.legislationStatus === 'current'
                ? 'rounded-md bg-warning-soft p-4'
                : 'rounded-md bg-fill p-4'
            }
          >
            <div className="flex flex-col gap-2">
              {notices.map((notice, index) => (
                <LegislationNotice key={`${index}-${notice}`}>
                  {notice}
                </LegislationNotice>
              ))}
            </div>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-2 text-meta text-subtle">
          <span>{legislationExtent(hit.extent).label}</span>
          <span aria-hidden>·</span>
          <StatusDot tone={status.tone}>{status.label}</StatusDot>
        </div>
        {extract ? (
          <div
            className={
              outdated
                ? 'rounded-md bg-warning-soft p-4'
                : 'rounded-md bg-fill p-4'
            }
          >
            <p className="mt-1 flex items-center gap-1 text-caption text-muted">
              <Scales aria-hidden size={12} /> Legislation extract
            </p>
            <p className="mt-1 text-meta leading-relaxed text-ink">{extract}</p>
            <LegislationExtractProvenance hit={hit} />
          </div>
        ) : hit.legislationStatus === 'repealed' ||
          notices.length > 0 ? null : (
          <p className="text-meta text-muted">
            No extracted provision text for this result.
          </p>
        )}
        <p className="text-caption text-subtle">
          {legislationCheckedLabel(hit)}. Check legislation.gov.uk before
          relying on the text.
        </p>
        <LegislationLicence />
      </CardBody>
      <CardFoot>
        <Link
          {...provisionResultLocation(hit)}
          className="text-meta text-ink underline-offset-2 hover:underline"
        >
          Open provision
        </Link>
        <AuthorityMapButton
          appearance="link"
          target={{
            statute: hit.documentIdentity,
            title: hit.title,
          }}
        />
        <a
          href={hit.officialUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="text-meta text-ink underline-offset-2 hover:underline"
        >
          legislation.gov.uk
        </a>
      </CardFoot>
    </Card>
  )
}
