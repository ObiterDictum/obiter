import type {
  DocumentComment,
  DocumentImportedCommentThread,
} from '@obiter/contracts'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  MenuItem,
} from '@obiter/ui'
import type { ReactNode } from 'react'

export type DeletingComment = {
  id: string
  body: string
  thread: boolean
}

export function commentDeleteItems(
  comment: DocumentComment | DocumentImportedCommentThread,
  deletableCommentIds: readonly string[],
  pending: boolean,
  onPick: (deleting: DeletingComment) => void,
): ReactNode {
  const items: ReactNode[] = []
  if (deletableCommentIds.includes(comment.id))
    items.push(
      <MenuItem
        key="thread"
        className="text-danger data-[highlighted]:text-danger"
        disabled={pending}
        onClick={() =>
          onPick({ id: comment.id, body: comment.body, thread: true })
        }
      >
        Delete thread
      </MenuItem>,
    )
  for (const reply of comment.replies) {
    if (reply.imported || !deletableCommentIds.includes(reply.id)) continue
    items.push(
      <MenuItem
        key={reply.id}
        className="text-danger data-[highlighted]:text-danger"
        disabled={pending}
        onClick={() =>
          onPick({ id: reply.id, body: reply.body, thread: false })
        }
      >
        Delete reply by {reply.author.name}
      </MenuItem>,
    )
  }
  return items.length > 0 ? <>{items}</> : null
}

export function DeleteCommentDialog({
  deleting,
  pending,
  onCancel,
  onConfirm,
}: {
  deleting: DeletingComment | null
  pending: boolean
  onCancel: () => void
  onConfirm: (id: string) => void
}) {
  return (
    <Dialog
      open={deleting !== null}
      onOpenChange={(open) => {
        if (!open) onCancel()
      }}
    >
      <DialogContent>
        <DialogTitle>
          Delete {deleting?.thread ? 'thread' : 'reply'}?
        </DialogTitle>
        <DialogDescription>
          {deleting?.thread
            ? 'This deletes the comment and all its replies.'
            : 'This deletes only this reply.'}{' '}
          You can restore it from Deleted comments.
        </DialogDescription>
        <p className="whitespace-pre-wrap text-sm text-ink">{deleting?.body}</p>
        <div className="flex gap-2">
          <Button variant="ghost" className="srp-control" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            className="srp-control"
            disabled={pending}
            onClick={() => {
              if (deleting) onConfirm(deleting.id)
              onCancel()
            }}
          >
            Delete {deleting?.thread ? 'thread' : 'reply'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
