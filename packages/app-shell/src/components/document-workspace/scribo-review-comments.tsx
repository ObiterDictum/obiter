import { useState, type ReactNode } from 'react'
import type { DocumentCommentReply } from '@obiter/contracts'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  PersonName,
  cn,
} from '@obiter/ui'
import { DotsThree } from '@obiter/ui/icons'
import { formatDateTime } from '../../format'
import { ReplyForm, ReplyList } from './comment-replies'
import type { ScriboReviewRow } from './scribo-review-model'
import type { WorkspaceCommentsPanelProps } from './use-workspace-comments'

export function CommentCard({
  row,
  active,
  current,
  canEdit,
  comments,
  loading,
  onSelect,
}: {
  row: Extract<ScriboReviewRow, { kind: 'comment' }>
  active: boolean
  current: boolean
  canEdit: boolean
  comments: WorkspaceCommentsPanelProps
  loading: boolean
  onSelect: () => void
}) {
  const [replying, setReplying] = useState(false)
  const [deleting, setDeleting] = useState<{
    id: string
    body: string
    thread: boolean
  } | null>(null)
  const comment = row.comment
  const product = row.imported ? null : row.comment
  const imported = row.imported ? row.comment : null
  const mayResolve =
    canEdit &&
    product !== null &&
    (product.author.id === comments.currentUserId || comments.canModerate)
  const deleteThread =
    product && comments.deletableCommentIds.includes(product.id) ? (
      <MenuItem
        key="thread"
        className="text-danger data-[highlighted]:text-danger"
        disabled={comments.commentsPending}
        onClick={() =>
          setDeleting({
            id: product.id,
            body: product.body,
            thread: true,
          })
        }
      >
        Delete thread
      </MenuItem>
    ) : null
  const deleteReply = (reply: DocumentCommentReply) =>
    !reply.imported && comments.deletableCommentIds.includes(reply.id) ? (
      <MenuItem
        key={reply.id}
        className="text-danger data-[highlighted]:text-danger"
        disabled={comments.commentsPending}
        onClick={() =>
          setDeleting({
            id: reply.id,
            body: reply.body,
            thread: false,
          })
        }
      >
        Delete reply by {reply.author.name}
      </MenuItem>
    ) : null
  const items: ReactNode[] = []
  if (deleteThread) items.push(deleteThread)
  for (const reply of comment.replies) {
    const entry = deleteReply(reply)
    if (entry) items.push(entry)
  }
  const menu = items.length > 0 ? <>{items}</> : null
  const person = { name: row.author, formerMember: row.formerMember }
  const canReply = !row.imported || imported?.ooxmlId !== null

  return (
    <li
      className={cn(
        'srp-card',
        active && 'srp-card-active',
        row.resolved && 'srp-card-resolved',
      )}
      aria-current={active ? 'true' : undefined}
      data-current={current ? 'true' : undefined}
    >
      <button
        type="button"
        className="srp-card-main"
        aria-label={
          row.imported ? 'Comment from the Word file' : 'Show this comment'
        }
        onClick={onSelect}
      >
        <span className="srp-row-head">
          <span className="srp-author">
            <PersonName person={person} />
          </span>
          <span className="srp-date">
            {row.date ? formatDateTime(row.date) : ''}
          </span>
        </span>
        {row.quote ? <span className="srp-quote">On “{row.quote}”</span> : null}
        <span className="srp-comment-body">
          {row.body}
          {imported?.bodyTruncated ? '…' : ''}
        </span>
        {row.resolved ? <span className="srp-kind">Resolved</span> : null}
      </button>
      {canEdit && !row.resolved ? (
        <div className="srp-actions">
          {canReply && !replying ? (
            <Button
              variant="secondary"
              size="sm"
              className="srp-control"
              onClick={() => setReplying(true)}
            >
              Reply
            </Button>
          ) : null}
          {mayResolve ? (
            <Button
              variant="secondary"
              size="sm"
              className="srp-control"
              disabled={comments.commentsPending}
              onClick={() => comments.onResolveComment(row.id)}
            >
              Resolve
            </Button>
          ) : null}
          {menu ? <CommentMenu menu={menu} /> : null}
        </div>
      ) : null}
      {canEdit && row.resolved && mayResolve ? (
        <div className="srp-actions">
          <Button
            variant="secondary"
            size="sm"
            className="srp-control"
            disabled={comments.commentsPending}
            onClick={() => comments.onReopenComment(row.id)}
          >
            Reopen
          </Button>
          {menu ? <CommentMenu menu={menu} /> : null}
        </div>
      ) : null}
      {row.resolved && !mayResolve && menu ? (
        <div className="srp-actions">
          <CommentMenu menu={menu} />
        </div>
      ) : null}
      <ReplyList replies={comment.replies} />
      {replying && canEdit ? (
        <ReplyForm
          parentId={row.id}
          pending={comments.commentsPending}
          onReply={comments.onReplyComment}
          onCancel={() => setReplying(false)}
        />
      ) : null}
      {loading ? (
        <p className="text-caption text-muted" role="status">
          Loading comments…
        </p>
      ) : null}
      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null)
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
          <p className="whitespace-pre-wrap text-sm text-ink">
            {deleting?.body}
          </p>
          <div className="flex gap-2">
            <Button
              variant="ghost"
              className="srp-control"
              onClick={() => setDeleting(null)}
            >
              Cancel
            </Button>
            <Button
              className="srp-control"
              disabled={comments.commentsPending}
              onClick={() => {
                if (deleting) comments.onDeleteComment(deleting.id)
                setDeleting(null)
              }}
            >
              Delete {deleting?.thread ? 'thread' : 'reply'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </li>
  )
}

function CommentMenu({ menu }: { menu: ReactNode }) {
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            className="srp-control"
            aria-label="More actions"
          >
            <DotsThree size={18} aria-hidden />
          </Button>
        }
      />
      <MenuContent aria-label="Comment actions" className="w-56">
        {menu}
      </MenuContent>
    </Menu>
  )
}

export function CommentComposer({
  comments,
  quote,
  pending,
  onCancel,
  onDone,
}: {
  comments: WorkspaceCommentsPanelProps
  quote: string
  pending: boolean
  onCancel: () => void
  onDone: () => void
}) {
  const [body, setBody] = useState('')
  const target = comments.commentTarget
  return (
    <form
      className="srp-composer"
      onSubmit={async (event) => {
        event.preventDefault()
        if (!target || body.trim() === '' || pending) return
        if (await comments.onCreateComment(body.trim())) {
          setBody('')
          onDone()
        }
      }}
    >
      {quote ? <p className="srp-quote">On “{quote}”</p> : null}
      <Input
        label="New comment"
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder="Write a comment"
        disabled={!target || pending}
        className="srp-control"
      />
      <div className="srp-actions">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="srp-control"
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          className="srp-control"
          disabled={!target || body.trim() === '' || pending}
          loading={pending}
        >
          Post comment
        </Button>
      </div>
      {!target ? <p className="srp-reason">Select text to comment.</p> : null}
    </form>
  )
}

export function DeletedComments({
  comments,
}: {
  comments: WorkspaceCommentsPanelProps
}) {
  if (comments.deletedComments.length === 0)
    return (
      <p className="text-caption text-muted">
        No deleted comments you can restore.
      </p>
    )
  return (
    <div className="flex flex-col gap-3">
      {comments.deletedComments.map((entry) => (
        <div key={entry.id} className="srp-card">
          <p className="srp-author">{entry.authorName}</p>
          <p className="srp-comment-body">{entry.body}</p>
          <Button
            variant="secondary"
            size="sm"
            className="srp-control self-start"
            disabled={comments.commentsPending}
            onClick={() => comments.onRestoreComment(entry.id)}
          >
            Restore {entry.isReply ? 'reply' : 'thread'}
          </Button>
        </div>
      ))}
    </div>
  )
}

export function ReplyBody({ reply }: { reply: DocumentCommentReply }) {
  return (
    <>
      <p className="srp-author">{reply.author.name ?? 'Unknown author'}</p>
      <p className="srp-comment-body">{reply.body}</p>
    </>
  )
}
