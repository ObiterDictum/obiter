import { useState } from 'react'
import {
  Button,
  Dialog,
  DialogClose,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  StatusDot,
  useToast,
} from '@obiter/ui'
import { DotsThree, Trash, Warning } from '@obiter/ui/icons'
import { ApiError } from '@obiter/app-shell'
import { detectionFailureMessage } from './detection-failure'
import { useDeleteRedactionRun } from './hooks'
import { formatDate } from './span-copy'
import type { RedactionRun } from './types'

const runStatus = {
  pending: { label: 'Waiting to start', tone: 'neutral' },
  detecting: { label: 'Detecting', tone: 'info' },
  ready_for_review: { label: 'Ready for review', tone: 'warning' },
  reviewing: { label: 'In review', tone: 'info' },
  finalized: { label: 'Finalised', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
} satisfies Record<
  RedactionRun['status'],
  { label: string; tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger' }
>

export function RunRow({
  run,
  canManage,
  onOpenRun,
}: {
  run: RedactionRun
  canManage: boolean
  onOpenRun: (runId: string) => void
}) {
  const deleteRun = useDeleteRedactionRun()
  const { toast } = useToast()
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const status = runStatus[run.status]
  const action =
    run.status === 'finalized'
      ? 'View'
      : run.status === 'failed'
        ? 'Details'
        : 'Continue'
  return (
    <li className="flex items-start justify-between gap-3 border-b border-line px-6 py-4 last:border-b-0">
      <div className="min-w-0">
        <p
          className="text-item line-clamp-2 break-words text-ink"
          title={run.sourceFilename}
        >
          {run.sourceFilename}
        </p>
        <p className="mt-0.5 text-caption text-subtle">
          {run.matterName ?? 'Not filed in a matter'} ·{' '}
          {formatDate(run.createdAt)}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          <StatusDot tone={status.tone}>{status.label}</StatusDot>
          <span className="text-caption tabular-nums text-muted">
            {run.summary.reviewedCount} of {run.summary.totalSpans} decided
          </span>
        </p>
        {run.status === 'failed' ? (
          <p className="mt-1 text-caption text-danger">
            {detectionFailureMessage(run)}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          size="sm"
          variant={run.status === 'finalized' ? 'ghost' : 'secondary'}
          onClick={() => onOpenRun(run.id)}
        >
          {action}
        </Button>
        {canManage ? (
          <Menu>
            <MenuTrigger
              render={
                <Button
                  size="sm"
                  variant="ghost"
                  className="size-8 px-0"
                  aria-label={`More actions for ${run.sourceFilename}`}
                >
                  <DotsThree size={16} aria-hidden="true" />
                </Button>
              }
            />
            <MenuContent>
              <MenuItem onClick={() => setConfirmingDelete(true)}>
                <Trash size={14} aria-hidden="true" />
                Delete run…
              </MenuItem>
            </MenuContent>
          </Menu>
        ) : null}
      </div>
      {canManage ? (
        <Dialog
          open={confirmingDelete}
          onOpenChange={(next) => {
            setDeleteError(null)
            setConfirmingDelete(next)
          }}
        >
          <DialogContent size="md">
            <DialogTitle>Delete redaction run</DialogTitle>
            <DialogDescription>
              {run.sourceFilename} and its review state will be removed.
              Removals are soft — the rows persist for the audit.
            </DialogDescription>
            <p className="flex items-start gap-2 rounded-lg bg-warning-soft p-3 text-meta text-ink">
              <Warning
                size={16}
                aria-hidden="true"
                className="mt-0.5 shrink-0 text-warning"
              />
              The redacted copy and the schedule already produced from this run
              stay in the audit record.
            </p>
            {deleteError ? (
              <p className="text-meta text-danger" role="alert">
                {deleteError}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <DialogClose render={<Button variant="ghost">Cancel</Button>} />
              <Button
                variant="danger"
                loading={deleteRun.isPending}
                onClick={async () => {
                  setDeleteError(null)
                  try {
                    await deleteRun.mutateAsync(run.id)
                  } catch (cause) {
                    setDeleteError(
                      cause instanceof ApiError
                        ? cause.message
                        : 'The redaction run could not be deleted. Try again.',
                    )
                    return
                  }
                  setConfirmingDelete(false)
                  toast({ title: 'Redaction run deleted' })
                }}
              >
                Delete run
              </Button>
            </div>
            <DialogCloseButton />
          </DialogContent>
        </Dialog>
      ) : null}
    </li>
  )
}
