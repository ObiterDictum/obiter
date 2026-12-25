import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import type {
  ChronologyDatePrecision,
  ChronologyEventCategory,
  CreateMatterChronologyEventRequest,
  MatterAction,
} from '@obiter/contracts'
import { Badge, type BadgeTone } from '@obiter/ui'
import { Bookmarks, CalendarBlank, FileText, Folders } from '@obiter/ui/icons'
import { caseResultLocation } from '../case-navigation'
import { provisionResultLocation } from '../legislation-navigation'
import { splitLegislationSourceId } from '../saved-sources'

const CATEGORY_META = {
  event: { label: 'Event', tone: 'neutral' },
  deadline: { label: 'Deadline', tone: 'danger' },
  filing: { label: 'Filing', tone: 'info' },
  correspondence: { label: 'Correspondence', tone: 'neutral' },
  hearing: { label: 'Hearing', tone: 'brand' },
} satisfies Record<ChronologyEventCategory, { label: string; tone: BadgeTone }>

const PRECISION_LABELS = {
  exact: 'Exact date',
  approximate: 'Approximate',
  month: 'Month only',
  year: 'Year only',
} satisfies Record<ChronologyDatePrecision, string>

export function actionTitle(kind: MatterAction['kind']) {
  switch (kind) {
    case 'create_matter':
      return 'Create matter'
    case 'add_chronology_events':
      return 'Add chronology events'
    case 'save_sources':
      return 'Save sources'
  }
}

export function ActionGlyph({ kind }: { kind: MatterAction['kind'] }) {
  if (kind === 'create_matter') return <Folders size={16} aria-hidden />
  if (kind === 'add_chronology_events')
    return <CalendarBlank size={16} aria-hidden />
  return <Bookmarks size={16} aria-hidden />
}

function formatChronologyDate(eventDate: string) {
  const iso =
    eventDate.length === 4
      ? `${eventDate}-01-01T00:00:00Z`
      : eventDate.length === 7
        ? `${eventDate}-01T00:00:00Z`
        : `${eventDate}T00:00:00Z`
  if (!/^\d{4}-\d{2}(?:-\d{2})?T/u.test(iso)) return eventDate
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return eventDate
  return new Intl.DateTimeFormat('en-GB', {
    ...(eventDate.length === 4
      ? { year: 'numeric' }
      : eventDate.length === 7
        ? { month: 'short', year: 'numeric' }
        : { day: 'numeric', month: 'short', year: 'numeric' }),
    timeZone: 'UTC',
  }).format(parsed)
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-caption text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-meta text-ink">{children}</dd>
    </div>
  )
}

function CreateMatterDetails({
  matter,
}: {
  matter: Extract<MatterAction, { kind: 'create_matter' }>['matter']
}) {
  return (
    <dl className="flex flex-col gap-2.5">
      <Detail label="Name">
        <span className="font-medium">{matter.name}</span>
      </Detail>
      {matter.clientReference ? (
        <Detail label="Client reference">{matter.clientReference}</Detail>
      ) : null}
      <Detail label="Jurisdiction">{matter.primaryJurisdiction}</Detail>
      {matter.legalDomains.length > 0 ? (
        <div className="grid gap-0.5 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:gap-4">
          <dt className="text-caption text-muted">Practice areas</dt>
          <dd className="flex flex-wrap gap-1.5">
            {matter.legalDomains.map((domain) => (
              <Badge key={domain} tone="neutral">
                {domain}
              </Badge>
            ))}
          </dd>
        </div>
      ) : null}
      {matter.description ? (
        <Detail label="Description">
          <span className="whitespace-pre-wrap">{matter.description}</span>
        </Detail>
      ) : null}
    </dl>
  )
}

function ChronologyEvent({
  matterId,
  event,
}: {
  matterId: string
  event: CreateMatterChronologyEventRequest
}) {
  const meta = CATEGORY_META[event.category]
  return (
    <li className="flex flex-col gap-1.5 py-2.5 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2 text-caption">
        <span className="font-medium tabular-nums text-ink">
          {formatChronologyDate(event.eventDate)}
        </span>
        <Badge tone={meta.tone}>{meta.label}</Badge>
        {event.datePrecision !== 'exact' ? (
          <Badge tone="warning">{PRECISION_LABELS[event.datePrecision]}</Badge>
        ) : null}
        {event.uncertain ? <Badge tone="warning">Uncertain</Badge> : null}
      </div>
      <p className="break-words text-meta font-medium text-ink">
        {event.title}
      </p>
      {event.summary ? (
        <p className="break-words text-meta text-muted">{event.summary}</p>
      ) : null}
      {event.uncertaintyNote ? (
        <p className="break-words text-caption text-warning">
          {event.uncertaintyNote}
        </p>
      ) : null}
      {event.sourceExcerpt ? (
        <p className="break-words border-l-2 border-line pl-2 text-caption italic text-muted">
          {`“${event.sourceExcerpt}”`}
        </p>
      ) : null}
      {event.sourceDocumentId ? (
        <Link
          to="/matters/$matterId/documents/$documentId"
          params={{ matterId, documentId: event.sourceDocumentId }}
          className="inline-flex w-fit items-center gap-1 text-caption text-brand hover:underline"
        >
          <FileText size={12} aria-hidden />
          View source document
        </Link>
      ) : null}
    </li>
  )
}

function ChronologyDetails({
  action,
}: {
  action: Extract<MatterAction, { kind: 'add_chronology_events' }>
}) {
  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-meta text-muted">
        Add to <span className="font-medium text-ink">{action.matterName}</span>
      </p>
      <ul className="flex flex-col divide-y divide-line border-y border-line">
        {action.events.map((event, index) => (
          <ChronologyEvent
            key={`${event.eventDate}:${event.title}:${index}`}
            matterId={action.matterId}
            event={event}
          />
        ))}
      </ul>
    </div>
  )
}

function SavedSourcesDetails({
  action,
}: {
  action: Extract<MatterAction, { kind: 'save_sources' }>
}) {
  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-meta text-muted">
        Save to{' '}
        <span className="font-medium text-ink">{action.matterName}</span>
      </p>
      <ul className="flex flex-col divide-y divide-line border-y border-line">
        {action.sources.map((source) => (
          <li
            key={`${source.kind}:${source.sourceId}`}
            className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="neutral">
                {source.kind === 'judgment' ? 'Judgment' : 'Legislation'}
              </Badge>
              {source.citation ? (
                <span className="break-words text-caption text-muted">
                  {source.citation}
                </span>
              ) : null}
            </div>
            {source.kind === 'judgment' ? (
              <Link
                {...caseResultLocation({ id: source.sourceId })}
                className="w-fit max-w-full break-words text-meta italic text-ink underline-offset-2 hover:underline"
              >
                {source.title}
              </Link>
            ) : (
              <Link
                {...provisionResultLocation(
                  splitLegislationSourceId(source.sourceId),
                )}
                className="w-fit max-w-full break-words text-meta text-ink underline-offset-2 hover:underline"
              >
                {source.title}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ProposalDetails({ action }: { action: MatterAction }) {
  if (action.kind === 'create_matter')
    return <CreateMatterDetails matter={action.matter} />
  if (action.kind === 'add_chronology_events')
    return <ChronologyDetails action={action} />
  return <SavedSourcesDetails action={action} />
}
