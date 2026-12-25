import {
  Badge,
  Button,
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@obiter/ui'
import { MagnifyingGlass, ShieldCheck } from '@obiter/ui/icons'
import { Link } from '@tanstack/react-router'
import type { ConflictCheckMatchField } from '@obiter/contracts'
import { useState } from 'react'
import { ApiError } from '../api'
import { useConflictCheck } from '../ethical-walls'
import { formatDateTime } from '../format'
import { ErrorNotice } from './settings-fields'

const MATCH_FIELD_LABELS = {
  matter_name: 'Matter name',
  client_reference: 'Client reference',
  description: 'Description',
  known_party: 'Known party',
} satisfies Record<ConflictCheckMatchField, string>

function formatConflictMatchDate(value: unknown) {
  if (typeof value !== 'string' || value.trim().length === 0) return null
  const timestamp = new Date(value).getTime()
  if (!Number.isFinite(timestamp) || timestamp <= 0) return null
  return formatDateTime(value)
}

function linkableMatterId(
  matterId: string | null | undefined,
  walledOff: boolean,
) {
  if (walledOff) return null
  const trimmed = matterId?.trim() ?? ''
  if (trimmed.length === 0 || trimmed.toLowerCase() === 'restricted')
    return null
  return trimmed
}

export function ConflictCheckDialog() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [includeArchived, setIncludeArchived] = useState(true)
  const conflictCheck = useConflictCheck()

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (query.trim().length < 2) return
    try {
      await conflictCheck.mutateAsync({
        query: query.trim(),
        includeArchived,
      })
    } catch {
      return
    }
  }

  return (
    <>
      <Button
        variant="secondary"
        size="md"
        iconStart={<ShieldCheck size={16} />}
        onClick={() => setOpen(true)}
      >
        Conflict check
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <div className="flex items-start justify-between gap-4">
            <div>
              <DialogTitle>Organisation conflict check</DialogTitle>
              <DialogDescription>
                Screen matter names, client references, descriptions, and known
                parties across the organisation without exposing walled-off
                document contents. Every conflict check is recorded in the audit
                log.
              </DialogDescription>
            </div>
            <DialogCloseButton />
          </div>

          <form
            onSubmit={(event) => void handleSubmit(event)}
            className="mt-4 flex flex-col gap-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex h-control min-w-0 flex-1 items-center gap-2 rounded-sm border border-line bg-surface pr-3 pl-3 text-subtle focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
                <MagnifyingGlass size={14} aria-hidden />
                <input
                  type="search"
                  aria-label="Conflict check search query"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Enter party name, client reference, or matter title…"
                  minLength={2}
                  maxLength={200}
                  className="w-full min-w-0 bg-transparent text-body text-ink placeholder:text-subtle focus:outline-none"
                />
              </label>
              <Button
                type="submit"
                size="md"
                loading={conflictCheck.isPending}
                disabled={query.trim().length < 2}
              >
                Run check
              </Button>
            </div>

            <label className="flex items-center gap-2 text-caption text-muted">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(event) => setIncludeArchived(event.target.checked)}
                className="rounded border-line"
              />
              Include archived matters
            </label>
          </form>

          <div className="mt-4 flex flex-col gap-3">
            {conflictCheck.isError ? (
              <ErrorNotice
                message={
                  conflictCheck.error instanceof ApiError
                    ? conflictCheck.error.message
                    : 'Conflict check could not be completed. Please try again.'
                }
              />
            ) : null}

            {conflictCheck.data ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-subtle">
                  <span>
                    {conflictCheck.data.totalMatches === 0
                      ? `No conflicts found for “${conflictCheck.data.query}”.`
                      : `${conflictCheck.data.totalMatches} ${
                          conflictCheck.data.totalMatches === 1
                            ? 'potential conflict'
                            : 'potential conflicts'
                        } for “${conflictCheck.data.query}”`}
                  </span>
                  <span>
                    Checked {formatDateTime(conflictCheck.data.checkedAt)}
                  </span>
                </div>

                {conflictCheck.data.matches.length > 0 ? (
                  <ul className="flex max-h-96 flex-col gap-2 overflow-y-auto">
                    {conflictCheck.data.matches.map((match, index) => {
                      const accessibleMatterId = linkableMatterId(
                        match.matterId,
                        match.walledOff,
                      )
                      const createdLabel = formatConflictMatchDate(
                        match.createdAt,
                      )
                      const matterLabel =
                        match.matterName.trim() || 'Restricted matter'
                      return (
                        <li
                          key={`${match.matterId ?? 'restricted'}:${match.createdAt ?? 'unknown'}:${index}`}
                          className="flex flex-col gap-1.5 rounded-sm border border-line bg-surface px-3.5 py-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 flex-wrap items-center gap-2">
                              {accessibleMatterId ? (
                                <Link
                                  to="/matters/$matterId"
                                  params={{ matterId: accessibleMatterId }}
                                  onClick={() => setOpen(false)}
                                  className="text-body font-medium text-ink underline-offset-2 hover:underline"
                                >
                                  {matterLabel}
                                </Link>
                              ) : (
                                <span className="text-body font-medium text-ink">
                                  {matterLabel}
                                </span>
                              )}
                              {match.clientReference ? (
                                <span className="font-mono text-caption text-subtle">
                                  {match.clientReference}
                                </span>
                              ) : null}
                              {match.walledOff ? (
                                <Badge tone="danger">Ethical wall active</Badge>
                              ) : accessibleMatterId === null ? (
                                <Badge tone="danger">Restricted match</Badge>
                              ) : null}
                              {match.status === 'archived' ? (
                                <Badge tone="neutral">Archived</Badge>
                              ) : null}
                            </div>
                            <span className="text-caption text-subtle">
                              {createdLabel ?? 'Date unavailable'}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {match.matchedFields.map((field) => (
                              <Badge key={field} tone="warning">
                                {MATCH_FIELD_LABELS[field]}
                              </Badge>
                            ))}
                          </div>

                          {match.matchedSnippet ? (
                            <p className="text-caption text-muted">
                              {match.matchedSnippet}
                            </p>
                          ) : null}
                        </li>
                      )
                    })}
                  </ul>
                ) : null}
              </>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
