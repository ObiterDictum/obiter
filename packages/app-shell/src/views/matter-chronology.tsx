import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import type {
  ChronologyEventCategory,
  MatterChronologyEvent,
  MatterEntity,
} from '@obiter/contracts'
import {
  Badge,
  Button,
  EmptyState,
  Skeleton,
  cn,
  useToast,
  type BadgeTone,
} from '@obiter/ui'
import {
  ArrowsClockwise,
  CalendarBlank,
  FileText,
  Plus,
  Trash,
  User,
} from '@obiter/ui/icons'
import { ApiError, isApiNotFound } from '../api'
import type { MatterDocumentRecord } from '../documents'
import {
  useDeleteMatterChronologyEvent,
  useDeleteMatterEntity,
  useExtractMatterChronology,
  useMatterChronology,
} from '../matter-chronology'
import {
  AddChronologyEventForm,
  AddMatterEntityForm,
} from './matter-chronology-forms'
import { ErrorNotice } from './settings-fields'

type ChronologyTab = 'events' | 'entities'

const CATEGORY_META = {
  event: { label: 'Event', tone: 'neutral' },
  deadline: { label: 'Deadline', tone: 'danger' },
  filing: { label: 'Filing', tone: 'info' },
  correspondence: { label: 'Correspondence', tone: 'neutral' },
  hearing: { label: 'Hearing', tone: 'brand' },
} satisfies Record<ChronologyEventCategory, { label: string; tone: BadgeTone }>

function formatEventDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value)
  if (!match) return value
  const parsed = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return value
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parsed)
}

function SourceCitation({
  matterId,
  documentId,
  documentName,
  excerpt,
}: {
  matterId: string
  documentId: string | null
  documentName: string | null
  excerpt: string | null
}) {
  if (!documentId && !excerpt) return null
  return (
    <div className="mt-1.5 flex flex-col gap-1">
      {excerpt ? (
        <p className="border-l-2 border-line pl-2 text-caption italic text-muted">
          “{excerpt}”
        </p>
      ) : null}
      {documentId ? (
        <Link
          to="/matters/$matterId/documents/$documentId"
          params={{ matterId, documentId }}
          className="inline-flex w-fit items-center gap-1 text-caption text-brand hover:underline"
        >
          <FileText size={12} aria-hidden />
          <span>{documentName ?? 'View source document'}</span>
        </Link>
      ) : null}
    </div>
  )
}

function ChronologyEventsList({
  matterId,
  events,
  onDelete,
  deletingId,
}: {
  matterId: string
  events: readonly MatterChronologyEvent[]
  onDelete: (id: string) => void
  deletingId: string | null
}) {
  if (events.length === 0) {
    return (
      <EmptyState
        title="No chronology entries yet"
        body="Extract dates and deadlines from matter documents or add key dates manually."
      />
    )
  }

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-raised">
      <ul className="divide-y divide-line">
        {events.map((event) => {
          const meta = CATEGORY_META[event.category]
          return (
            <li
              key={event.id}
              className="flex items-start justify-between gap-4 px-4 py-3"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:gap-5">
                <div className="flex shrink-0 flex-col gap-1 sm:w-32">
                  <span className="text-meta font-medium tabular-nums text-ink">
                    {formatEventDate(event.eventDate)}
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                    {event.uncertain || event.datePrecision !== 'exact' ? (
                      <Badge tone="warning">
                        {event.uncertain ? 'Uncertain' : event.datePrecision}
                      </Badge>
                    ) : null}
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-item font-medium text-ink">
                    {event.title}
                  </p>
                  {event.summary ? (
                    <p className="mt-0.5 text-meta text-muted">
                      {event.summary}
                    </p>
                  ) : null}
                  {event.uncertaintyNote ? (
                    <p className="mt-0.5 text-caption text-warning">
                      {event.uncertaintyNote}
                    </p>
                  ) : null}
                  <SourceCitation
                    matterId={matterId}
                    documentId={event.sourceDocumentId}
                    documentName={event.sourceDocumentName}
                    excerpt={event.sourceExcerpt}
                  />
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Remove ${event.title}`}
                disabled={deletingId === event.id}
                onClick={() => onDelete(event.id)}
              >
                <Trash size={14} aria-hidden />
              </Button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function DramatisPersonaeList({
  matterId,
  entities,
  onDelete,
  deletingId,
}: {
  matterId: string
  entities: readonly MatterEntity[]
  onDelete: (id: string) => void
  deletingId: string | null
}) {
  if (entities.length === 0) {
    return (
      <EmptyState
        title="No parties or entities recorded yet"
        body="Extract people and organisations from matter documents or add key figures manually."
      />
    )
  }

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-raised">
      <ul className="divide-y divide-line">
        {entities.map((entity) => (
          <li
            key={entity.id}
            className="flex items-start justify-between gap-4 px-4 py-3"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-item font-medium text-ink">
                  {entity.name}
                </span>
                <Badge tone="neutral">
                  {entity.kind === 'organisation' ? 'Organisation' : 'Person'}
                </Badge>
                <span className="text-meta text-muted">{entity.role}</span>
              </div>
              {entity.notes ? (
                <p className="mt-0.5 text-meta text-muted">{entity.notes}</p>
              ) : null}
              <SourceCitation
                matterId={matterId}
                documentId={entity.sourceDocumentId}
                documentName={entity.sourceDocumentName}
                excerpt={entity.sourceExcerpt}
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`Remove ${entity.name}`}
              disabled={deletingId === entity.id}
              onClick={() => onDelete(entity.id)}
            >
              <Trash size={14} aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function MatterChronologySection({
  matterId,
  documents = [],
}: {
  matterId: string
  documents?: readonly MatterDocumentRecord[]
}) {
  const [tab, setTab] = useState<ChronologyTab>('events')
  const [adding, setAdding] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const { toast } = useToast()

  const chronology = useMatterChronology(matterId)
  const extract = useExtractMatterChronology(matterId)
  const deleteEvent = useDeleteMatterChronologyEvent(matterId)
  const deleteEntity = useDeleteMatterEntity(matterId)

  async function handleExtract() {
    try {
      const result = await extract.mutateAsync()
      toast({
        title: 'Chronology updated',
        description: `Added ${result.addedEvents} ${result.addedEvents === 1 ? 'date' : 'dates'} and ${result.addedEntities} ${result.addedEntities === 1 ? 'party' : 'parties'} from matter documents.`,
      })
    } catch (cause) {
      toast({
        title: 'Extraction failed',
        description:
          cause instanceof ApiError
            ? cause.message
            : 'Could not extract dates and parties from documents.',
        tone: 'danger',
      })
    }
  }

  async function handleDeleteEvent(eventId: string) {
    setDeletingId(eventId)
    try {
      await deleteEvent.mutateAsync(eventId)
    } finally {
      setDeletingId(null)
    }
  }

  async function handleDeleteEntity(entityId: string) {
    setDeletingId(entityId)
    try {
      await deleteEntity.mutateAsync(entityId)
    } finally {
      setDeletingId(null)
    }
  }

  const events = chronology.data?.events ?? []
  const entities = chronology.data?.entities ?? []

  return (
    <section aria-labelledby="matter-chronology" className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="matter-chronology" className="text-section text-ink">
            Chronology & parties
          </h2>
          <div
            role="tablist"
            aria-label="Chronology views"
            className="inline-flex rounded-md border border-line bg-surface-subtle p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'events'}
              onClick={() => {
                setTab('events')
                setAdding(false)
              }}
              className={cn(
                'inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-caption transition-colors',
                tab === 'events'
                  ? 'bg-raised font-medium text-ink shadow-xs'
                  : 'text-muted hover:text-ink',
              )}
            >
              <CalendarBlank size={12} aria-hidden />
              <span>Key dates ({events.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'entities'}
              onClick={() => {
                setTab('entities')
                setAdding(false)
              }}
              className={cn(
                'inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-caption transition-colors',
                tab === 'entities'
                  ? 'bg-raised font-medium text-ink shadow-xs'
                  : 'text-muted hover:text-ink',
              )}
            >
              <User size={12} aria-hidden />
              <span>Dramatis personae ({entities.length})</span>
            </button>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={extract.isPending}
            disabled={chronology.isPending || isApiNotFound(chronology.error)}
            onClick={handleExtract}
          >
            <ArrowsClockwise size={14} aria-hidden />
            Extract from documents
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={chronology.isPending || isApiNotFound(chronology.error)}
            onClick={() => setAdding((current) => !current)}
          >
            <Plus size={14} aria-hidden />
            {tab === 'events' ? 'Add date' : 'Add party'}
          </Button>
        </div>
      </div>

      {adding ? (
        <div className="mb-3">
          {tab === 'events' ? (
            <AddChronologyEventForm
              matterId={matterId}
              documents={documents}
              onDone={() => setAdding(false)}
            />
          ) : (
            <AddMatterEntityForm
              matterId={matterId}
              documents={documents}
              onDone={() => setAdding(false)}
            />
          )}
        </div>
      ) : null}

      {chronology.isPending ? (
        <Skeleton className="h-32" />
      ) : chronology.isError && isApiNotFound(chronology.error) ? (
        <EmptyState
          title="Chronology is not enabled on this server yet"
          body="Living chronology and dramatis personae will appear here once enabled."
        />
      ) : chronology.isError ? (
        <ErrorNotice
          message={
            chronology.error instanceof ApiError
              ? chronology.error.message
              : 'Chronology could not be loaded.'
          }
        />
      ) : tab === 'events' ? (
        <ChronologyEventsList
          matterId={matterId}
          events={events}
          onDelete={handleDeleteEvent}
          deletingId={deletingId}
        />
      ) : (
        <DramatisPersonaeList
          matterId={matterId}
          entities={entities}
          onDelete={handleDeleteEntity}
          deletingId={deletingId}
        />
      )}
    </section>
  )
}
