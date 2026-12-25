import type { DocumentCommentReply } from '@obiter/contracts'
import {
  Button,
  Menu,
  MenuContent,
  MenuTrigger,
  PersonName,
  cn,
} from '@obiter/ui'
import { DotsThree } from '@obiter/ui/icons'
import { useState, type ReactNode } from 'react'
import { formatDateTime } from '../../format'
import {
  commentDeleteItems,
  DeleteCommentDialog,
  type DeletingComment,
} from './comment-deletion'
import { ReplyList, ReplyForm } from './comment-replies'
import type { ScriboReviewRow } from './scribo-review-model'
import type { WorkspaceCommentsPanelProps } from './use-workspace-comments'

function ThreadCard({
  author,
  date,
  body,
  bodyTruncated,
  quote,
  note,
  statusLabel,
  resolved,
  canEdit,
  canReply,
  mayResolve,
  pending,
  active,
  current,
  mainLabel,
  onSelect,
  onResolve,
  onReopen,
  onReply,
  menu,
  replies,
  parentId,
  replyAlwaysOpen,
}: {
  author: ReactNode
  date?: string | null
  body: string
  bodyTruncated?: boolean
  quote?: string
  note?: string
  statusLabel?: string
  resolved: boolean
  canEdit: boolean
  canReply: boolean
  mayResolve: boolean
  pending: boolean
  active: boolean
  current: boolean
  mainLabel?: string
  onSelect?: () => void
  onResolve: () => void
  onReopen: () => void
  onReply: (input: { parentId: string; body: string }) => Promise<boolean>
  menu: ReactNode | null
  replies: DocumentCommentReply[]
  parentId: string
  replyAlwaysOpen?: boolean
}) {
  const [replying, setReplying] = useState(false)
  return (
    <li
      className={cn(
        'srp-card',
        active && 'srp-card-active',
        resolved && 'srp-card-resolved',
      )}
      aria-current={active ? 'true' : undefined}
      data-current={current ? 'true' : undefined}
    >
      <button
        type="button"
        className="srp-card-main"
        aria-label={mainLabel}
        onClick={onSelect}
      >
        <span className="srp-row-head">
          <span className="srp-author">{author}</span>
          <span className="srp-date">{date ? formatDateTime(date) : ''}</span>
        </span>
        {quote ? <span className="srp-quote">On “{quote}”</span> : null}
        <span className="srp-comment-body">
          {body}
          {bodyTruncated ? '…' : ''}
        </span>
        {note ? <span className="srp-kind">{note}</span> : null}
        {(statusLabel ?? (resolved ? 'Resolved' : null)) ? (
          <span className="srp-kind">
            {statusLabel ?? (resolved ? 'Resolved' : null)}
          </span>
        ) : null}
      </button>
      {canEdit && (!resolved || mayResolve || menu) ? (
        <div className="srp-actions">
          {!replyAlwaysOpen && !resolved && canReply && !replying ? (
            <Button
              variant="secondary"
              size="sm"
              className="srp-control"
              onClick={() => setReplying(true)}
            >
              Reply
            </Button>
          ) : null}
          {mayResolve && !resolved ? (
            <Button
              variant="secondary"
              size="sm"
              className="srp-control"
              disabled={pending}
              onClick={onResolve}
            >
              Resolve
            </Button>
          ) : null}
          {mayResolve && resolved ? (
            <Button
              variant="secondary"
              size="sm"
              className="srp-control"
              disabled={pending}
              onClick={onReopen}
            >
              Reopen
            </Button>
          ) : null}
          {menu ? (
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
          ) : null}
        </div>
      ) : null}
      <ReplyList replies={replies} />
      {canEdit && canReply && (replyAlwaysOpen || replying) ? (
        <ReplyForm
          parentId={parentId}
          pending={pending}
          onReply={onReply}
          onCancel={replyAlwaysOpen ? undefined : () => setReplying(false)}
        />
      ) : null}
    </li>
  )
}

export function ReviewCommentCard({
  row,
  active,
  current,
  canEdit,
  comments,
  onSelect,
  note,
  statusLabel,
  mainLabel,
  replyAlwaysOpen,
}: {
  row: Extract<ScriboReviewRow, { kind: 'comment' }>
  active: boolean
  current: boolean
  canEdit: boolean
  comments: WorkspaceCommentsPanelProps
  onSelect: () => void
  note?: string
  statusLabel?: string
  mainLabel?: string
  replyAlwaysOpen?: boolean
}) {
  const [deleting, setDeleting] = useState<DeletingComment | null>(null)
  const product = row.imported ? null : row.comment
  const imported = row.imported ? row.comment : null
  const mayResolve =
    canEdit &&
    product !== null &&
    (product.author.id === comments.currentUserId || comments.canModerate)
  const menu = commentDeleteItems(
    row.comment,
    comments.deletableCommentIds,
    comments.commentsPending,
    setDeleting,
  )
  return (
    <>
      <ThreadCard
        author={
          <PersonName
            person={{ name: row.author, formerMember: row.formerMember }}
          />
        }
        date={row.date}
        body={row.body}
        bodyTruncated={imported?.bodyTruncated}
        quote={row.quote}
        note={note}
        statusLabel={statusLabel}
        resolved={row.resolved}
        canEdit={canEdit}
        canReply={!row.imported || imported?.ooxmlId !== null}
        mayResolve={mayResolve}
        pending={comments.commentsPending}
        active={active}
        current={current}
        mainLabel={
          mainLabel ??
          (row.imported ? 'Comment from the Word file' : 'Show this comment')
        }
        onSelect={onSelect}
        onResolve={() => comments.onResolveComment(row.id)}
        onReopen={() => comments.onReopenComment(row.id)}
        onReply={comments.onReplyComment}
        menu={menu}
        replies={row.comment.replies}
        parentId={row.id}
        replyAlwaysOpen={replyAlwaysOpen}
      />
      <DeleteCommentDialog
        deleting={deleting}
        pending={comments.commentsPending}
        onCancel={() => setDeleting(null)}
        onConfirm={(id) => comments.onDeleteComment(id)}
      />
    </>
  )
}
