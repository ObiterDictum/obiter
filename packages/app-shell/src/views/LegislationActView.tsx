import { AuthorityMapButton } from './AuthorityMapButton'
import { SourcePageLinks } from './SourcePageLinks'
import { LegislationActReader } from './LegislationActReader'
import { useQuery } from '@tanstack/react-query'
import { Button, Skeleton, StatusDot } from '@obiter/ui'
import { ContentFrame } from '../content-frame'
import { PageScaffold } from '../page-scaffold'
import { sourceNameForUrl } from '../components/search/provenance'
import { formatDate } from '../format'
import {
  legislationEnactmentLabel,
  legislationExtent,
  legislationExtentNotice,
  legislationTypeName,
} from '../legislation-copy'
import { LegislationLicence } from '../legislation-licence'
import { LegislationNotice } from '../legislation-notice'
import {
  legislationCheckedLabel,
  legislationStatusDisplay,
} from '../legislation-status'
import { legislationActQueryOptions } from './legislation-document-query'

export { legislationActQueryOptions }

export function LegislationActView({
  identity,
  hash = '',
}: {
  identity: string
  hash?: string
}) {
  const query = useQuery(legislationActQueryOptions(identity))

  if (query.isPending) {
    return (
      <ContentFrame className="flex flex-col gap-6 py-14" aria-busy="true">
        <Skeleton className="h-8 w-96" />
        <Skeleton className="h-96" />
        <span className="sr-only">Loading the legislation…</span>
      </ContentFrame>
    )
  }

  if (query.isError) {
    return (
      <ContentFrame className="flex flex-col items-start gap-4 py-14">
        <div>
          <p className="mb-1 text-meta text-subtle">
            {legislationTypeName(identity)}
          </p>
          <h1 className="text-page text-ink">
            Legislation could not be loaded
          </h1>
          <p className="mt-2 max-w-[68ch] text-body text-muted">
            legislation.gov.uk or the stored legislation did not answer. The
            text has not been guessed or substituted.
          </p>
        </div>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          Retry
        </Button>
      </ContentFrame>
    )
  }

  const act = query.data.act
  const sourceName = sourceNameForUrl(act.sourceUrl)
  const repealedAct = act.status === 'repealed'
  const extent = legislationExtent(act.extent).label
  const extentNotice = legislationExtentNotice(act.identity, act.extent)
  const enactmentLabel = act.enactmentDate
    ? legislationEnactmentLabel(act.identity, act.enactmentDate)
    : null

  return (
    <PageScaffold
      eyebrow={legislationTypeName(act.identity)}
      title={act.title}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <span>{act.chapter}</span>
          <span aria-hidden>·</span>
          <span>{extent}</span>
          <span aria-hidden>·</span>
          {repealedAct ? (
            <StatusDot tone="neutral">
              {legislationStatusDisplay('repealed', act.repealedFrom).label}
            </StatusDot>
          ) : (
            <span>
              {act.totalCount}{' '}
              {act.totalCount === 1 ? 'provision' : 'provisions'}
            </span>
          )}
          <span aria-hidden>·</span>
          <span>{legislationCheckedLabel(act)}</span>
        </span>
      }
      actions={
        <>
          <AuthorityMapButton
            target={{
              statute: act.identity,
              title: act.title,
            }}
          />
          <SourcePageLinks sourceUrl={act.officialUrl} />
        </>
      }
    >
      <div className="space-y-2 text-meta text-muted">
        <p>
          Source{' '}
          <a
            className="text-ink underline underline-offset-2"
            href={act.officialUrl}
            target="_blank"
            rel="noreferrer noopener"
          >
            {sourceName}
          </a>
          {' · '}
          {act.acquiredAt
            ? `Retrieved ${formatDate(act.acquiredAt)}`
            : 'Retrieval date not recorded'}
          {enactmentLabel ? ` · ${enactmentLabel}` : ''}
        </p>
        <p>Check legislation.gov.uk before relying on the stored version.</p>
        <LegislationLicence />
        {extentNotice ? (
          <LegislationNotice className="rounded-md bg-warning-soft px-4 py-3">
            {extentNotice}
          </LegislationNotice>
        ) : null}
        {act.withheldCount > 0 ? (
          <LegislationNotice className="rounded-md bg-warning-soft px-4 py-3">
            {act.withheldCount === 1
              ? `1 of ${act.totalCount} provisions needs checking before you rely on it. It is marked with the reason and a link to the official version.`
              : `${act.withheldCount} of ${act.totalCount} provisions need checking before you rely on them. Each is marked with the reason and a link to the official version.`}
          </LegislationNotice>
        ) : null}
      </div>
      <LegislationActReader key={act.identity} act={act} hash={hash} />
    </PageScaffold>
  )
}
