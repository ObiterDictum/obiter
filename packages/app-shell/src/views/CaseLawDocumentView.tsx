import { AuthorityMapButton } from './AuthorityMapButton'
import { SourcePageLinks } from './SourcePageLinks'
import { placePages, isPdfPageMarker } from './judgment-pages'
import {
  anchorOwners,
  courtParagraphText,
  isStructured,
  opinionsOf,
} from './judgment-structure'
import { JudgmentCover, JudgmentEntry, OpinionsCard } from './JudgmentStructure'
import { useQuery } from '@tanstack/react-query'
import {
  Button,
  Card,
  CardBody,
  CardHead,
  EmptyState,
  Input,
  Skeleton,
  buttonClassName,
} from '@obiter/ui'
import { ArrowUpRight, MagnifyingGlass } from '@obiter/ui/icons'
import type { CaseLawSummaryResponse } from '@obiter/contracts'
import { useRef, useState } from 'react'
import { JudgmentReaderTools } from './JudgmentReaderTools'
import {
  judgmentPageSections,
  judgmentSections,
  sectionLabel,
} from './judgment-sections'
import { FindCaseLawNotices } from '../components/search/FindCaseLawNotices'
import { ContentFrame } from '../content-frame'
import { PageScaffold } from '../page-scaffold'
import { formatDate } from '../format'
import { selectJudgmentParagraphs } from '../legal-search-selection'
import { getReadableCourtLabel } from '../components/search/searchTypes'
import {
  findCaseLawUrlForDocumentId,
  isFindCaseLawSource,
  sourceNameForUrl,
} from '../components/search/provenance'
import { SourceActions } from '../components/sources/SourceActions'
import {
  caseLawDocumentQueryOptions,
  type CaseLawDocument,
  type CaseLawParagraph,
} from './case-law-document-query'
import { legislationActsQueryOptions } from './legislation-document-query'

export { caseLawDocumentQueryOptions }
export type { CaseLawDocumentResponse } from './case-law-document-query'

export function CaseLawDocumentView({ caseId }: { caseId: string }) {
  const [caseQuery, setCaseQuery] = useState('')
  const [section, setSection] = useState({ caseId, index: 0 })
  const article = useRef<HTMLElement>(null)
  const query = useQuery(caseLawDocumentQueryOptions(caseId))
  const acts = useQuery(legislationActsQueryOptions())

  if (query.isPending) {
    return (
      <ContentFrame className="flex flex-col gap-6 py-14" aria-busy="true">
        <Skeleton className="h-8 w-96" />
        <Skeleton className="h-96" />
        <span className="sr-only">Loading the judgment…</span>
      </ContentFrame>
    )
  }

  if (query.isError) {
    const originalUrl = findCaseLawUrlForDocumentId(caseId)
    return (
      <ContentFrame className="flex flex-col items-start gap-4 py-14">
        <div>
          <p className="mb-1 text-meta text-subtle">Case law · Judgment</p>
          <h1 className="text-page text-ink">Judgment could not be loaded</h1>
          <p className="mt-2 max-w-[68ch] text-body text-muted">
            The source did not answer. It may be temporarily unavailable, or the
            stored record may be incomplete. Nothing has been guessed in its
            place.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => void query.refetch()}>
            Retry
          </Button>
          {originalUrl ? (
            <a
              className={buttonClassName({ variant: 'ghost', size: 'md' })}
              href={originalUrl}
              target="_blank"
              rel="noreferrer noopener"
            >
              Open original on The National Archives
              <ArrowUpRight aria-hidden size={14} />
            </a>
          ) : null}
        </div>
      </ContentFrame>
    )
  }

  const response = query.data
  const data = response.document
  const withdrawn = response.withdrawn
  const showParagraphNumbers = response.courtParagraphNumbers === true
  const stored = selectJudgmentParagraphs(data)
  const structured = isStructured(stored)
  const paragraphs = (
    structured
      ? stored
      : stored.filter((paragraph) =>
          isDisplayJudgmentParagraph(paragraph, data),
        )
  ).filter((paragraph) => !isPdfPageMarker(paragraph.text))
  const trimmedCaseQuery = caseQuery.trim()
  const entries = paragraphs.map((paragraph, at) => ({ paragraph, at }))
  const matches = trimmedCaseQuery
    ? entries.filter(({ paragraph }) =>
        paragraph.text.toLowerCase().includes(trimmedCaseQuery.toLowerCase()),
      )
    : entries
  const pages = placePages(response.pages, paragraphs)
  const fullSections = judgmentPageSections(entries, pages)
  const sections = trimmedCaseQuery ? judgmentSections(matches) : fullSections
  const index = Math.min(
    section.caseId === caseId ? section.index : 0,
    Math.max(0, sections.length - 1),
  )
  const visibleParagraphs = sections[index]?.entries ?? []
  const currentPages = sectionLabel(sections[index])
  const lastPage = sections.at(-1)?.pages?.last
  const unit = currentPages ? 'page' : 'section'
  const heldLegislation = acts.isError
    ? new Set<string>()
    : acts.data?.acts
      ? new Set(acts.data.acts.map((act) => act.identity))
      : undefined
  const owners = anchorOwners(paragraphs)
  const opinions = opinionsOf(paragraphs)
  const opinionIds = new Map(
    opinions.map((opinion) => [opinion.at, opinion.id]),
  )
  const courtLabel = getReadableCourtLabel(data.court)
  const sourceName = sourceNameForUrl(data.sourceUrl)
  const judges = response.judges ?? []
  const summary = response.summary ?? null
  const paragraphTargets = new Map(
    entries
      .filter(
        ({ paragraph }) =>
          owners.get(paragraph.paragraphNumber) === paragraph.id,
      )
      .map(({ paragraph, at }) => [`para-${paragraph.paragraphNumber}`, at]),
  )
  const targets = new Map([
    ...(showParagraphNumbers ? paragraphTargets : []),
    ...(pages ?? []).map((page) => [`page-${page.page}`, page.at] as const),
    ...opinions.map((opinion) => [opinion.id, opinion.at] as const),
  ])
  function revealTarget(id: string) {
    const at = targets.get(id)
    if (at === undefined) return false
    const targetIndex = fullSections.findIndex((section) =>
      section.entries.some((entry) => entry.at === at),
    )
    setCaseQuery('')
    setSection({ caseId, index: targetIndex })
    return true
  }
  function changeSection(index: number) {
    setSection({ caseId, index })
    const url = new URL(window.location.href)
    url.hash = ''
    window.history.replaceState(window.history.state, '', url.href)
    article.current?.scrollIntoView?.({ block: 'start' })
  }
  const sectionControls =
    sections.length > 1 ? (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => changeSection(index - 1)}
          disabled={index === 0}
        >
          Previous {unit}
        </Button>
        <span className="text-meta text-muted tabular-nums" role="status">
          {currentPages
            ? `${currentPages} of ${lastPage}`
            : `Section ${index + 1} of ${sections.length}`}
        </span>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => changeSection(index + 1)}
          disabled={index + 1 === sections.length}
        >
          Next {unit}
        </Button>
      </div>
    ) : null

  return (
    <PageScaffold
      eyebrow={`${courtLabel} · Judgment`}
      title={<em>{data.title}</em>}
      description={
        <span className="flex flex-col gap-1">
          <span className="flex flex-wrap items-center gap-2">
            <span>{formatNeutralCitation(data.neutralCitation)}</span>
            <span aria-hidden>·</span>
            <span className="tabular-nums">{formatDate(data.dateDecided)}</span>
          </span>
          {judges.length > 0 ? (
            <span className="text-meta text-subtle">
              Coram: {judges.join(' · ')}
            </span>
          ) : null}
        </span>
      }
      actions={
        <>
          <AuthorityMapButton
            target={{
              citation: data.neutralCitation,
              title: data.title,
            }}
          />
          <SourceActions
            source={{
              kind: 'judgment',
              sourceId: data.id,
              title: data.title,
              citation: data.neutralCitation,
              sourceUrl: data.sourceUrl,
            }}
          />
          <SourcePageLinks sourceUrl={data.sourceUrl} />
        </>
      }
    >
      {withdrawn ? (
        <div className="rounded-lg bg-danger-soft px-6 py-4" role="alert">
          <p className="text-item text-danger">
            Withdrawn upstream
            {withdrawn.withdrawnAt
              ? ` on ${formatDate(withdrawn.withdrawnAt)}`
              : ''}
          </p>
          <p className="mt-1 text-meta text-muted">{withdrawn.message}</p>
          <a
            className="mt-2 inline-block text-meta text-ink underline"
            href={withdrawn.officialUrl}
            target="_blank"
            rel="noreferrer noopener"
          >
            View the official judgment page
          </a>
        </div>
      ) : null}

      {summary ? (
        <PublishedSummaryCard summary={summary} courtLabel={courtLabel} />
      ) : null}

      <div className="grid items-start gap-6 @pane-wide:grid-cols-[minmax(0,1fr)_320px]">
        <section className="flex min-w-0 flex-col gap-4">
          <JudgmentReaderTools
            key={data.id}
            name={data.title}
            citation={data.neutralCitation}
            clearSearch={() => setCaseQuery('')}
            revealTarget={revealTarget}
            searchControl={
              <>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <MagnifyingGlass
                      aria-hidden
                      size={14}
                      className="text-subtle"
                    />
                    <Input
                      aria-label="Search within case"
                      type="search"
                      name="case-search"
                      placeholder="Find text…"
                      value={caseQuery}
                      onChange={(event) => {
                        setCaseQuery(event.target.value)
                        setSection({ caseId, index: 0 })
                      }}
                      className="w-56"
                    />
                  </div>
                  {trimmedCaseQuery ? (
                    <span className="text-meta text-muted tabular-nums">
                      {matches.length}{' '}
                      {matches.length === 1 ? 'match' : 'matches'}
                    </span>
                  ) : null}
                </div>
              </>
            }
          >
            {visibleParagraphs.length > 0 ? (
              <>
                {sectionControls}
                <article
                  ref={article}
                  role="document"
                  aria-label={data.title}
                  className="rounded-lg bg-paper px-8 py-10 font-serif text-paper-ink shadow-md md:px-12"
                >
                  {data.cover && !trimmedCaseQuery && index === 0 ? (
                    <JudgmentCover cover={data.cover} />
                  ) : null}
                  <div className="flex flex-col gap-2">
                    {visibleParagraphs.map(({ paragraph, at }) => (
                      <JudgmentEntry
                        key={paragraph.id}
                        paragraph={paragraph}
                        sourceUrl={data.sourceUrl}
                        previous={paragraphs[at - 1]}
                        at={at}
                        owner={
                          owners.get(paragraph.paragraphNumber) === paragraph.id
                        }
                        showNumbers={showParagraphNumbers}
                        showHeadings={!trimmedCaseQuery}
                        opinionId={opinionIds.get(at)}
                        courtText={courtParagraphText(paragraphs, at)}
                        pages={pages}
                        query={trimmedCaseQuery}
                        name={data.title}
                        citation={data.neutralCitation}
                        heldLegislation={heldLegislation}
                      />
                    ))}
                  </div>
                </article>
                {sectionControls}
              </>
            ) : (
              <EmptyState
                title={
                  trimmedCaseQuery
                    ? 'No matches found'
                    : 'Full text unavailable'
                }
                body={
                  trimmedCaseQuery
                    ? `No paragraphs match "${trimmedCaseQuery}".`
                    : 'The authority metadata is cached, but no paragraph text is stored for this case yet.'
                }
              />
            )}
          </JudgmentReaderTools>
          {!withdrawn && isFindCaseLawSource(data.sourceUrl) ? (
            <FindCaseLawNotices key={`notices-${data.id}`} />
          ) : null}
        </section>

        <aside aria-label="Judgment details" className="flex flex-col gap-6">
          <Card>
            <CardHead title="Case details" />
            <CardBody>
              <dl className="grid grid-cols-[minmax(84px,auto)_minmax(0,1fr)] gap-x-3 gap-y-2 text-meta">
                <dt className="text-subtle">Court</dt>
                <dd className="text-ink">{courtLabel}</dd>
                <dt className="text-subtle">Date</dt>
                <dd className="text-ink tabular-nums">
                  {formatDate(data.dateDecided)}
                </dd>
                <dt className="text-subtle">Citation</dt>
                <dd className="text-ink">
                  {formatNeutralCitation(data.neutralCitation)}
                </dd>
                <dt className="text-subtle">Source</dt>
                <dd className="flex flex-col gap-1 text-ink">
                  <a
                    href={data.sourceUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="underline-offset-2 hover:underline"
                  >
                    {sourceName}
                  </a>
                  <span className="text-caption text-subtle">
                    {response.acquiredAt
                      ? `Retrieved ${formatDate(response.acquiredAt)}`
                      : 'Retrieval date not recorded'}
                  </span>
                  <a
                    href={data.sourceUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-caption text-ink underline-offset-2 hover:underline"
                  >
                    Open original
                  </a>
                </dd>
              </dl>
            </CardBody>
          </Card>

          {opinions.length > 0 && !trimmedCaseQuery ? (
            <OpinionsCard opinions={opinions} />
          ) : null}

          {response.pages ? (
            <p className="text-caption text-subtle">
              Page numbers are from the court's PDF as published by Find Case
              Law.
            </p>
          ) : null}
          <p className="text-caption text-subtle">
            The text is the stored source. Paragraph numbers and anchors are the
            court’s own where the record carries them; judges and the summary
            are the source’s published metadata, and nothing is inferred when
            the source omits them.
          </p>
        </aside>
      </div>
    </PageScaffold>
  )
}

function PublishedSummaryCard({
  summary,
  courtLabel,
}: {
  summary: CaseLawSummaryResponse
  courtLabel: string
}) {
  return (
    <Card aria-label="Summary" className="max-w-[68ch]">
      <CardHead title="Summary" />
      <CardBody className="flex flex-col gap-3">
        <p className="text-meta text-subtle">
          {publishedSummaryLabels[summary.kind]}, {courtLabel}
          {' · '}
          <a
            href={summary.sourceUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="text-ink underline-offset-2 hover:underline"
          >
            Open original
          </a>
        </p>
        {summary.paragraphs.map((paragraph, index) => (
          <p key={index} className="text-body leading-relaxed text-ink">
            {paragraph}
          </p>
        ))}
      </CardBody>
    </Card>
  )
}

const publishedSummaryLabels = {
  press_summary: 'Press summary',
} satisfies Record<CaseLawSummaryResponse['kind'], string>

function formatNeutralCitation(neutralCitation: string | null) {
  return neutralCitation ?? 'No neutral citation'
}

function isDisplayJudgmentParagraph(
  paragraph: CaseLawParagraph,
  document: CaseLawDocument,
) {
  const text = paragraph.text.replace(/\s+/g, ' ').trim()
  const lower = text.toLowerCase()
  const title = document.title.toLowerCase()
  const citation = document.neutralCitation?.toLowerCase() ?? ''
  const excluded = [
    'we place some essential cookies',
    'additional cookies',
    'this information will help us make improvements',
    'access official court judgments',
    'skip to main content',
    'open justice licence',
  ]

  if (excluded.some((phrase) => lower.includes(phrase))) return false
  if (lower === title || lower === `${title} -`) return false
  if (
    (citation && lower === citation) ||
    lower.startsWith('neutral citation number')
  )
    return false
  if (lower.length < 8) return false

  return true
}
