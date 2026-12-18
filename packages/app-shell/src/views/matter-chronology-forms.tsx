import { useState } from 'react'
import {
  chronologyDatePrecisionSchema,
  chronologyEventCategorySchema,
  matterEntityKindSchema,
  type ChronologyDatePrecision,
  type ChronologyEventCategory,
  type MatterEntityKind,
} from '@obiter/contracts'
import { Button, Input } from '@obiter/ui'
import { ApiError } from '../api'
import { documentDisplayName, type MatterDocumentRecord } from '../documents'
import {
  useCreateMatterChronologyEvent,
  useCreateMatterEntity,
} from '../matter-chronology'
import { ErrorNotice } from './settings-fields'

export function AddChronologyEventForm({
  matterId,
  documents,
  onDone,
}: {
  matterId: string
  documents: readonly MatterDocumentRecord[]
  onDone: () => void
}) {
  const createEvent = useCreateMatterChronologyEvent(matterId)
  const [eventDate, setEventDate] = useState('')
  const [category, setCategory] = useState<ChronologyEventCategory>('event')
  const [datePrecision, setDatePrecision] =
    useState<ChronologyDatePrecision>('exact')
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [sourceDocumentId, setSourceDocumentId] = useState('')
  const [sourceExcerpt, setSourceExcerpt] = useState('')
  const [uncertain, setUncertain] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!eventDate.trim() || !title.trim()) return
    setErrorMessage(null)
    try {
      await createEvent.mutateAsync({
        eventDate: eventDate.trim(),
        datePrecision,
        category,
        title: title.trim(),
        summary: summary.trim() || null,
        uncertain,
        uncertaintyNote: uncertain ? 'Marked uncertain by lawyer' : null,
        sourceDocumentId: sourceDocumentId || null,
        sourceExcerpt: sourceExcerpt.trim() || null,
      })
      onDone()
    } catch (cause) {
      setErrorMessage(
        cause instanceof ApiError
          ? cause.message
          : 'Could not add chronology event.',
      )
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 rounded-lg border border-line bg-surface-subtle p-3.5"
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-caption text-muted">
          Date
          <Input
            type="date"
            aria-label="Event date"
            value={eventDate}
            onChange={(e) => setEventDate(e.target.value)}
            required
          />
        </label>
        <label className="flex flex-col gap-1 text-caption text-muted">
          Category
          <select
            aria-label="Event category"
            value={category}
            onChange={(e) => {
              const parsed = chronologyEventCategorySchema.safeParse(
                e.target.value,
              )
              if (parsed.success) setCategory(parsed.data)
            }}
            className="h-9 rounded-md border border-line bg-raised px-2.5 text-meta text-ink focus-visible:outline-2 focus-visible:outline-ring"
          >
            <option value="event">Event</option>
            <option value="deadline">Deadline</option>
            <option value="filing">Filing</option>
            <option value="correspondence">Correspondence</option>
            <option value="hearing">Hearing</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-caption text-muted">
          Precision
          <select
            aria-label="Date precision"
            value={datePrecision}
            onChange={(e) => {
              const parsed = chronologyDatePrecisionSchema.safeParse(
                e.target.value,
              )
              if (parsed.success) setDatePrecision(parsed.data)
            }}
            className="h-9 rounded-md border border-line bg-raised px-2.5 text-meta text-ink focus-visible:outline-2 focus-visible:outline-ring"
          >
            <option value="exact">Exact date</option>
            <option value="approximate">Approximate</option>
            <option value="month">Month only</option>
            <option value="year">Year only</option>
          </select>
        </label>
      </div>
      <Input
        aria-label="Event title"
        placeholder="e.g. Termination notice served under clause 14"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        required
      />
      <textarea
        aria-label="Event summary"
        rows={2}
        placeholder="Optional summary or significance"
        value={summary}
        onChange={(e) => setSummary(e.target.value)}
        className="w-full rounded-md border border-line bg-raised px-3 py-2 text-meta text-ink placeholder:text-subtle focus-visible:outline-2 focus-visible:outline-ring"
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-caption text-muted">
          Source document (optional)
          <select
            aria-label="Source document"
            value={sourceDocumentId}
            onChange={(e) => setSourceDocumentId(e.target.value)}
            className="h-9 rounded-md border border-line bg-raised px-2.5 text-meta text-ink focus-visible:outline-2 focus-visible:outline-ring"
          >
            <option value="">No linked document</option>
            {documents.map((doc) => (
              <option key={doc.id} value={doc.id}>
                {documentDisplayName(doc)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-caption text-muted">
          Source quote (optional)
          <Input
            aria-label="Source quote"
            placeholder="Exact supporting passage"
            value={sourceExcerpt}
            onChange={(e) => setSourceExcerpt(e.target.value)}
          />
        </label>
      </div>
      <label className="inline-flex items-center gap-2 text-caption text-muted">
        <input
          type="checkbox"
          checked={uncertain}
          onChange={(e) => setUncertain(e.target.checked)}
        />
        Flag date or fact as uncertain
      </label>
      {errorMessage ? <ErrorNotice message={errorMessage} /> : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          loading={createEvent.isPending}
          disabled={!eventDate.trim() || !title.trim()}
        >
          Save event
        </Button>
      </div>
    </form>
  )
}

export function AddMatterEntityForm({
  matterId,
  documents,
  onDone,
}: {
  matterId: string
  documents: readonly MatterDocumentRecord[]
  onDone: () => void
}) {
  const createEntity = useCreateMatterEntity(matterId)
  const [name, setName] = useState('')
  const [kind, setKind] = useState<MatterEntityKind>('person')
  const [role, setRole] = useState('')
  const [notes, setNotes] = useState('')
  const [sourceDocumentId, setSourceDocumentId] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim() || !role.trim()) return
    setErrorMessage(null)
    try {
      await createEntity.mutateAsync({
        name: name.trim(),
        kind,
        role: role.trim(),
        notes: notes.trim() || null,
        sourceDocumentId: sourceDocumentId || null,
      })
      onDone()
    } catch (cause) {
      setErrorMessage(
        cause instanceof ApiError ? cause.message : 'Could not add party.',
      )
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 rounded-lg border border-line bg-surface-subtle p-3.5"
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Input
          aria-label="Party or person name"
          placeholder="e.g. Sarah Jenkins"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <select
          aria-label="Entity type"
          value={kind}
          onChange={(e) => {
            const parsed = matterEntityKindSchema.safeParse(e.target.value)
            if (parsed.success) setKind(parsed.data)
          }}
          className="h-9 rounded-md border border-line bg-raised px-2.5 text-meta text-ink focus-visible:outline-2 focus-visible:outline-ring"
        >
          <option value="person">Person</option>
          <option value="organisation">Organisation</option>
        </select>
        <Input
          aria-label="Role in matter"
          placeholder="e.g. Commercial Director (Claimant)"
          value={role}
          onChange={(e) => setRole(e.target.value)}
          required
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          aria-label="Party notes"
          placeholder="Optional notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
        <select
          aria-label="Party source document"
          value={sourceDocumentId}
          onChange={(e) => setSourceDocumentId(e.target.value)}
          className="h-9 rounded-md border border-line bg-raised px-2.5 text-meta text-ink focus-visible:outline-2 focus-visible:outline-ring"
        >
          <option value="">No linked document</option>
          {documents.map((doc) => (
            <option key={doc.id} value={doc.id}>
              {documentDisplayName(doc)}
            </option>
          ))}
        </select>
      </div>
      {errorMessage ? <ErrorNotice message={errorMessage} /> : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          loading={createEntity.isPending}
          disabled={!name.trim() || !role.trim()}
        >
          Save party
        </Button>
      </div>
    </form>
  )
}
