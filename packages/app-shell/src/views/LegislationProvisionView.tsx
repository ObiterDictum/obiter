import { AuthorityMapButton } from './AuthorityMapButton'
import { SourcePageLinks } from './SourcePageLinks'
import { LegislationProvisionBody } from './LegislationProvisionBody'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  Button,
  Card,
  CardBody,
  CardHead,
  Skeleton,
  StatusDot,
} from '@obiter/ui'
import { ContentFrame } from '../content-frame'
import { PageScaffold } from '../page-scaffold'
import { sourceNameForUrl } from '../components/search/provenance'
import { SourceActions } from '../components/sources/SourceActions'
import { formatDate } from '../format'
import {
  legislationExtent,
  legislationExtentNotice,
  legislationTypeName,
} from '../legislation-copy'
import { provisionResultLocation } from '../legislation-navigation'
import { LegislationLicence } from '../legislation-licence'
import { LegislationNotice } from '../legislation-notice'
import {
  legislationCheckedLabel,
  legislationStatusDisplay,
} from '../legislation-status'
import {
  legislationProvisionQueryOptions,
  type LegislationAmendment,
  type LegislationAmendmentHistory,
} from './legislation-document-query'

export { legislationProvisionQueryOptions }
export type { LegislationProvisionResponse } from './legislation-document-query'

export function LegislationProvisionView({
  provisionPath,
}: {
  provisionPath: string
}) {
  const query = useQuery(legislationProvisionQueryOptions(provisionPath))

  if (query.isPending) {
    return (
      <ContentFrame className="flex flex-col gap-6 py-14" aria-busy="true">
        <Skeleton className="h-8 w-96" />
        <Skeleton className="h-96" />
        <span className="sr-only">Loading the provision…</span>
      </ContentFrame>
    )
  }

  if (query.isError) {
    return (
      <ContentFrame className="flex flex-col items-start gap-4 py-14">
        <div>
          <p className="mb-1 text-meta text-subtle">
            {legislationTypeName(provisionPath)}
          </p>
          <h1 className="text-page text-ink">Provision could not be loaded</h1>
          <p className="mt-2 max-w-[68ch] text-body text-muted">
            legislation.gov.uk or the stored provision did not answer. The text
            has not been guessed or substituted.
          </p>
        </div>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          Retry
        </Button>
      </ContentFrame>
    )
  }

  const provision = query.data.provision
  const status = legislationStatusDisplay(
    provision.legislationStatus,
    provision.repealedFrom,
  )
  const sourceName = sourceNameForUrl(provision.sourceUrl)
  const checked = legislationCheckedLabel(provision)
  const extent = legislationExtent(provision.extent).label
  const versionNotice =
    provision.versionNote ??
    legislationExtentNotice(provision.documentIdentity, provision.extent)

  return (
    <PageScaffold
      eyebrow={legislationTypeName(provision.documentIdentity)}
      title={`${provision.provisionLabel} · ${provision.title}`}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <span>{extent}</span>
          <span aria-hidden>·</span>
          <StatusDot tone={status.tone}>{status.label}</StatusDot>
          <span aria-hidden>·</span>
          <span>{checked}</span>
        </span>
      }
      actions={
        <>
          <AuthorityMapButton
            target={{
              statute: provision.documentIdentity,
              title: provision.title,
            }}
          />
          <SourceActions
            source={{
              kind: 'legislation',
              sourceId: `${provision.documentIdentity}/${provision.labelPath}`,
              title: provision.title,
              citation: provision.provisionLabel,
              sourceUrl: provision.officialUrl,
            }}
          />
          <SourcePageLinks sourceUrl={provision.officialUrl} />
        </>
      }
    >
      <div className="grid items-start gap-6 @pane-wide:grid-cols-[minmax(0,1fr)_320px]">
        <section className="flex min-w-0 flex-col gap-4">
          {versionNotice ? (
            <LegislationNotice className="rounded-md bg-warning-soft px-4 py-3">
              {versionNotice}
            </LegislationNotice>
          ) : null}
          <LegislationProvisionBody
            provision={provision}
            documentIdentity={provision.documentIdentity}
            provisionLabel={provision.provisionLabel}
            title={provision.title}
            heading={provision.heading}
            standalone
          />
          <p className="text-caption text-subtle">
            {provision.title}, {provision.provisionLabel} · source: {sourceName}{' '}
            · {checked}.
          </p>
          <LegislationLicence />
          {provision.amendments ? (
            <AmendmentHistory
              history={provision.amendments}
              provisionLabel={provision.provisionLabel}
              officialUrl={provision.officialUrl}
            />
          ) : null}
        </section>

        <aside aria-label="Provision details">
          <Card>
            <CardHead title="Provision details" />
            <CardBody>
              <dl className="grid grid-cols-[minmax(84px,auto)_minmax(0,1fr)] gap-x-3 gap-y-2 text-meta">
                <dt className="text-subtle">Legislation</dt>
                <dd className="text-ink">{provision.title}</dd>
                <dt className="text-subtle">Provision</dt>
                <dd className="text-ink">{provision.provisionLabel}</dd>
                <dt className="text-subtle">Extent</dt>
                <dd className="text-ink">{extent}</dd>
                <dt className="text-subtle">Status</dt>
                <dd className="text-ink">
                  <StatusDot tone={status.tone} className="whitespace-nowrap">
                    {status.label}
                  </StatusDot>
                </dd>
                <dt className="text-subtle">Source</dt>
                <dd className="flex flex-col gap-1 text-ink">
                  <a
                    href={provision.officialUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="underline-offset-2 hover:underline"
                  >
                    {sourceName}
                  </a>
                  <span className="text-caption text-subtle">
                    {provision.acquiredAt
                      ? `Retrieved ${formatDate(provision.acquiredAt)}`
                      : 'Retrieval date not recorded'}
                  </span>
                  <a
                    href={provision.officialUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-caption text-ink underline-offset-2 hover:underline"
                  >
                    Open original
                  </a>
                </dd>
              </dl>
              <div className="mt-4 rounded-md bg-warning-soft px-4 py-3">
                <p className="text-caption text-warning">{checked}</p>
                <p className="mt-1 text-caption text-muted">
                  Check legislation.gov.uk before relying on the text. This page
                  shows the stored version, not a guarantee that later
                  amendments are incorporated.
                </p>
              </div>
            </CardBody>
          </Card>
        </aside>
      </div>
    </PageScaffold>
  )
}

function amendmentTiming(amendment: LegislationAmendment): string | null {
  if (amendment.prospective) return 'Prospective'
  if (amendment.inForceDate) {
    const date = formatDate(amendment.inForceDate)
    return amendment.applied === false
      ? `In force ${date}, not yet applied to the text`
      : `In force ${date}`
  }
  return amendment.applied === false ? 'Not yet applied to the text' : null
}

function AmendmentHistory({
  history,
  provisionLabel,
  officialUrl,
}: {
  history: LegislationAmendmentHistory
  provisionLabel: string
  officialUrl: string
}) {
  return (
    <Card aria-label="History of this provision">
      <CardHead title="History">
        <span className="text-meta text-subtle">
          {history.items.length === 0
            ? 'No changes recorded'
            : `${history.items.length}${history.truncated ? '+' : ''} ${
                history.items.length === 1 ? 'change' : 'changes'
              } recorded`}
        </span>
      </CardHead>
      <CardBody>
        {history.items.length === 0 ? (
          <p className="text-meta text-muted">
            No amendments, repeals or commencements of this provision are
            recorded.
          </p>
        ) : (
          <ol className="flex flex-col divide-y divide-line">
            {history.items.map((amendment) => {
              const timing = amendmentTiming(amendment)
              const changed =
                amendment.changedProvision &&
                amendment.changedProvision !== provisionLabel
                  ? amendment.changedProvision
                  : null
              const by = [
                amendment.affecting.citation,
                amendment.affecting.provision,
              ]
                .filter(Boolean)
                .join(' ')
              return (
                <li
                  key={amendment.id}
                  className="flex flex-col gap-0.5 py-3"
                  data-amendment-effect={amendment.effect}
                >
                  <p className="text-item text-ink">
                    {amendment.effect}
                    {changed ? (
                      <span className="text-muted"> · {changed}</span>
                    ) : null}
                  </p>
                  <p className="text-meta text-muted">
                    By{' '}
                    {amendment.affecting.href ? (
                      <Link
                        {...provisionResultLocation({
                          documentIdentity: amendment.affecting.href.replace(
                            /^\/ln\//,
                            '',
                          ),
                          labelPath: '',
                        })}
                        className="text-ink underline-offset-2 hover:underline"
                      >
                        {by}
                      </Link>
                    ) : (
                      <a
                        href={amendment.affecting.officialUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="text-ink underline-offset-2 hover:underline"
                      >
                        {by}
                      </a>
                    )}
                    {timing ? <span> · {timing}</span> : null}
                  </p>
                </li>
              )
            })}
          </ol>
        )}
        {history.truncated ? (
          <p className="mt-3 text-caption text-subtle">
            Showing the most recent changes.{' '}
            <a
              href={officialUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="text-ink underline-offset-2 hover:underline"
            >
              See the full record on legislation.gov.uk
            </a>
          </p>
        ) : null}
      </CardBody>
    </Card>
  )
}
