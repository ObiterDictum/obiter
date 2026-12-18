import { useState } from 'react'
import { Button, EmptyState, Skeleton } from '@obiter/ui'
import { CopySimple, DownloadSimple } from '@obiter/ui/icons'
import type { PassiveTimeTrailDay } from '@obiter/contracts'
import { ApiError, isApiNotFound } from '../api'
import { usePassiveTimeTrailEnabled } from '../matter-tool-preferences'
import { useMatterTimeTrail } from '../matter-tools'
import { ErrorNotice } from './settings-fields'

function csvEscape(value: string) {
  if (/[",\r\n]/u.test(value)) {
    return `"${value.replaceAll('"', '""')}"`
  }
  return value
}

function downloadCsv(
  matterName: string,
  days: PassiveTimeTrailDay[],
  edits: Record<string, string>,
) {
  const header = ['Date', 'Matter', 'Narrative', 'ActivityCount'].join(',')
  const rows = days.map((day) => {
    const narrative = edits[day.date] ?? day.draftNarrative
    return [
      day.date,
      csvEscape(matterName),
      csvEscape(narrative),
      String(day.eventCount),
    ].join(',')
  })
  const blob = new Blob([[header, ...rows].join('\n')], {
    type: 'text/csv;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${matterName.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}-time-trail.csv`
  link.click()
  URL.revokeObjectURL(url)
}

export function MatterTimeTrailSection({ matterId }: { matterId: string }) {
  const enabled = usePassiveTimeTrailEnabled()
  const query = useMatterTimeTrail(matterId, enabled)
  const [edits, setEdits] = useState<Record<string, string>>({})
  const [copiedDate, setCopiedDate] = useState<string | null>(null)

  if (!enabled) return null

  const days = query.data?.days ?? []
  const matterName = query.data?.matterName ?? 'Matter'

  async function handleCopy(day: PassiveTimeTrailDay) {
    const narrative = edits[day.date] ?? day.draftNarrative
    try {
      await navigator.clipboard.writeText(`${day.date} — ${narrative}`)
      setCopiedDate(day.date)
      window.setTimeout(() => setCopiedDate(null), 2000)
    } catch {
      return
    }
  }

  return (
    <section aria-labelledby="matter-time-trail" className="min-w-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="matter-time-trail" className="text-section text-ink">
            Passive time trail
          </h2>
          <p className="mt-0.5 text-caption text-subtle">
            Editable draft narratives from your own matter activity. Review
            before copying into billing software.
          </p>
        </div>
        {days.length > 0 ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => downloadCsv(matterName, days, edits)}
          >
            <DownloadSimple size={13} aria-hidden />
            Export CSV
          </Button>
        ) : null}
      </div>

      {query.isPending ? (
        <Skeleton className="h-28" />
      ) : query.isError && isApiNotFound(query.error) ? (
        <EmptyState
          title="Passive time trail is not enabled on this server yet"
          body="Your local preference is on; narratives will appear once the API route is available."
        />
      ) : query.isError ? (
        <ErrorNotice
          message={
            query.error instanceof ApiError
              ? query.error.message
              : 'Time trail could not be loaded.'
          }
        />
      ) : days.length === 0 ? (
        <EmptyState
          title="No logged activity on this matter yet"
          body="As you edit documents, run redactions, verify citations, or update the chronology, daily draft narratives will appear here."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {days.map((day) => {
            const value = edits[day.date] ?? day.draftNarrative
            return (
              <div
                key={day.date}
                className="rounded-lg border border-line bg-surface p-3.5"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-meta font-medium text-ink">
                      {day.date}
                    </span>
                    <span className="rounded bg-surface-subtle px-1.5 py-0.5 text-caption text-subtle">
                      {day.eventCount}{' '}
                      {day.eventCount === 1 ? 'action' : 'actions'}
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void handleCopy(day)}
                  >
                    <CopySimple size={12} aria-hidden />
                    {copiedDate === day.date ? 'Copied' : 'Copy'}
                  </Button>
                </div>
                <textarea
                  aria-label={`Draft narrative for ${day.date}`}
                  rows={2}
                  value={value}
                  onChange={(event) =>
                    setEdits((current) => ({
                      ...current,
                      [day.date]: event.target.value,
                    }))
                  }
                  className="w-full rounded-md border border-line bg-surface-subtle/40 px-2.5 py-1.5 text-meta text-ink focus:border-ink focus:outline-none"
                />
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
