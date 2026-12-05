import { StaffGate } from './staff-gate'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import {
  Badge,
  Button,
  Dialog,
  DialogClose,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
  Skeleton,
} from '@obiter/ui'
import type { BadgeTone } from '@obiter/ui'
import type { StaffPromotion, StaffReleaseResponse } from '@obiter/contracts'
import { formatDateTime } from '../format'
import { PageScaffold } from '../page-scaffold'
import {
  staffPromoteMutationOptions,
  staffPromotionQueryOptions,
  staffReleaseQueryOptions,
} from '../staff'
import { confirmTwoFactorEnrolment } from '../two-factor'
import { ShellNotFound } from '../shell-states'
import { ErrorNotice } from './settings-fields'

const STATE_LABELS = {
  releasing: 'Moving main',
  deploying: 'Deploying',
  done: 'Live',
  failed: 'Failed',
} as const satisfies Record<StaffPromotion['state'], string>

const STATE_TONES = {
  releasing: 'info',
  deploying: 'info',
  done: 'success',
  failed: 'danger',
} as const satisfies Record<StaffPromotion['state'], BadgeTone>

export function StaffReleaseRouteView() {
  return (
    <StaffGate>
      <StaffRelease />
    </StaffGate>
  )
}

function short(commit: string | null | undefined) {
  return commit ? commit.slice(0, 8) : 'unknown'
}

function StaffRelease() {
  const release = useQuery(staffReleaseQueryOptions())
  const [promoting, setPromoting] = useState(false)
  const [watching, setWatching] = useState<string | null>(null)

  if (release.isPending) {
    return (
      <PageScaffold title="Release" compact>
        <div className="grid gap-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-48" />
        </div>
      </PageScaffold>
    )
  }
  if (release.data === null) return <ShellNotFound />
  if (release.isError || !release.data) {
    return (
      <PageScaffold title="Release" compact>
        <ErrorNotice
          message={release.error?.message ?? 'Could not load release status.'}
        />
      </PageScaffold>
    )
  }

  const data = release.data
  const watched = watching ?? running(data)?.id ?? null
  return (
    <PageScaffold
      title="Release"
      description="Promote what this environment runs to production. Nothing is rebuilt: production gets the images tested here."
      compact
      actions={
        <Button
          disabled={!data.ready || watched !== null}
          onClick={() => setPromoting(true)}
        >
          Promote to production
        </Button>
      }
    >
      <ReleaseSummary data={data} />
      {watched ? (
        <PromotionProgress id={watched} onFinished={() => setWatching(null)} />
      ) : null}
      <ReleaseChanges data={data} />
      <RecentPromotions promotions={data.promotions} />
      {promoting && data.staging.commit ? (
        <PromoteDialog
          commit={data.staging.commit}
          changeCount={data.changes.length}
          onClose={() => setPromoting(false)}
          onStarted={(id) => {
            setPromoting(false)
            setWatching(id)
          }}
        />
      ) : null}
    </PageScaffold>
  )
}

function running(data: StaffReleaseResponse) {
  return data.promotions.find(
    (promotion) =>
      promotion.state === 'releasing' || promotion.state === 'deploying',
  )
}

function ReleaseSummary({ data }: { data: StaffReleaseResponse }) {
  return (
    <section
      aria-label="Release status"
      className="grid gap-4 rounded-lg border border-line p-4 @pane:grid-cols-3"
    >
      <Figure
        label="This environment"
        value={short(data.staging.commit)}
        note={data.staging.healthy ? 'Healthy' : 'Not healthy'}
        tone={data.staging.healthy ? 'success' : 'danger'}
      />
      <Figure
        label="Production"
        value={short(data.production.commit)}
        note={`main ${short(data.main)}`}
      />
      <div className="flex flex-col gap-1">
        <span className="text-caption text-subtle">Status</span>
        {data.ready ? (
          <Badge tone="success">Ready to promote</Badge>
        ) : (
          <Badge tone="neutral">Not ready</Badge>
        )}
        {data.reasons.map((reason) => (
          <span key={reason} className="text-caption text-muted">
            {reason}
          </span>
        ))}
      </div>
    </section>
  )
}

function Figure({
  label,
  value,
  note,
  tone,
}: {
  label: string
  value: string
  note: string
  tone?: BadgeTone
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-caption text-subtle">{label}</span>
      <span className="font-mono text-body tabular-nums">{value}</span>
      {tone ? (
        <Badge tone={tone}>{note}</Badge>
      ) : (
        <span className="text-caption text-muted">{note}</span>
      )}
    </div>
  )
}

function ReleaseChanges({ data }: { data: StaffReleaseResponse }) {
  if (data.changes.length === 0) return null
  return (
    <section aria-label="What would ship" className="mt-6">
      <h2 className="mb-2 text-body font-medium">
        What would ship ({data.changes.length})
      </h2>
      <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
        {data.changes.map((change) => (
          <li key={change.commit} className="flex gap-3 px-3 py-2">
            <span className="shrink-0 font-mono text-caption text-subtle">
              {short(change.commit)}
            </span>
            <span className="min-w-0 truncate text-caption">
              {change.subject}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function RecentPromotions({ promotions }: { promotions: StaffPromotion[] }) {
  if (promotions.length === 0) return null
  return (
    <section aria-label="Recent promotions" className="mt-6">
      <h2 className="mb-2 text-body font-medium">Recent promotions</h2>
      <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
        {promotions.map((promotion) => (
          <li
            key={promotion.id}
            className="flex flex-wrap items-center gap-3 px-3 py-2"
          >
            <Badge tone={STATE_TONES[promotion.state]}>
              {STATE_LABELS[promotion.state]}
            </Badge>
            <span className="font-mono text-caption">
              {short(promotion.commit)}
            </span>
            <span className="text-caption text-muted">
              {promotion.requestedBy}, {formatDateTime(promotion.startedAt)}
            </span>
            {promotion.error ? (
              <span className="w-full text-caption text-danger">
                {promotion.error}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}

function PromotionProgress({
  id,
  onFinished,
}: {
  id: string
  onFinished: () => void
}) {
  const promotion = useQuery(staffPromotionQueryOptions(id))
  const data = promotion.data
  const finished = data?.state === 'done' || data?.state === 'failed'
  return (
    <section
      aria-label="Promotion in progress"
      aria-live="polite"
      className="mt-6 rounded-lg border border-line p-4"
    >
      <div className="mb-2 flex items-center gap-3">
        {data ? (
          <Badge tone={STATE_TONES[data.state]}>
            {STATE_LABELS[data.state]}
          </Badge>
        ) : (
          <Badge tone="info">Starting</Badge>
        )}
        <span className="font-mono text-caption">{short(data?.commit)}</span>
        {finished ? (
          <Button variant="ghost" size="sm" onClick={onFinished}>
            Close
          </Button>
        ) : null}
      </div>
      {data?.error ? <ErrorNotice message={data.error} /> : null}
      {data?.log ? (
        <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded bg-canvas p-3 font-mono text-caption">
          {data.log}
        </pre>
      ) : null}
    </section>
  )
}

function PromoteDialog({
  commit,
  changeCount,
  onClose,
  onStarted,
}: {
  commit: string
  changeCount: number
  onClose: () => void
  onStarted: (id: string) => void
}) {
  const promote = useMutation(staffPromoteMutationOptions())
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function confirm() {
    if (submitting) return
    setError(null)
    setSubmitting(true)
    try {
      const verified = await confirmTwoFactorEnrolment(code.trim())
      if (!verified.ok) {
        setError(verified.message ?? 'That code did not work. Try again.')
        return
      }
      const promotion = await promote.mutateAsync({ commit })
      onStarted(promotion.id)
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Could not start promotion.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !submitting) onClose()
      }}
    >
      <DialogContent size="md">
        <DialogTitle>Promote to production</DialogTitle>
        <DialogDescription>
          {`Production will run ${short(commit)}${changeCount ? `, with ${changeCount} change${changeCount === 1 ? '' : 's'}` : ''}. Main moves in every repository first, then the tested images deploy.`}
        </DialogDescription>
        {error ? <ErrorNotice message={error} /> : null}
        <form
          className="mt-4 flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void confirm()
          }}
          noValidate
        >
          <Input
            label="Authenticator code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            required
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
          />
        </form>
        <div className="mt-6 flex justify-end gap-2">
          <DialogClose
            render={
              <Button variant="ghost" disabled={submitting}>
                Cancel
              </Button>
            }
          />
          <Button
            disabled={submitting || code.length !== 6}
            loading={submitting}
            onClick={() => void confirm()}
          >
            Promote
          </Button>
        </div>
        <DialogCloseButton />
      </DialogContent>
    </Dialog>
  )
}
