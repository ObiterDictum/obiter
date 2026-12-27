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
import { formatDateTime, formatShortDate } from '../../format'
import {
  commentDeleteItems,
  DeleteCommentDialog,
  type DeletingComment,
} from './comment-deletion'
import { ReplyList, ReplyForm } from './comment-replies'
import type { ScriboReviewRow } from './scribo-review-model'
import type { WorkspaceCommentsPanelProps } from './use-workspace-comments'

function clipBody(body: string) {
  const trimmed = body.trim()
  return trimmed.length > 120 ? `${trimmed.slice(0, 120)}…` : trimmed
}

function ThreadCard({
  author,
  date,
  heading,
  hideQuote,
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
  compact,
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
  heading?: string
  hideQuote?: boolean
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
  compact: boolean
  mainLabel: string
  onSelect: () => void
  onResolve: () => void
  onReopen: () => void
  onReply: (input: { parentId: string; body: string }) => Promise<boolean>
  menu: ReactNode | null
  replies: DocumentCommentReply[]
  parentId: string
  replyAlwaysOpen?: boolean
}) {
  const [replying, setReplying] = useState(false)
  const replyCount =
    replies.length === 1 ? '1 reply' : `${String(replies.length)} replies`
  const labels = [
    statusLabel ?? (resolved ? 'Resolved' : null),
    !heading || (compact && replies.length > 0) ? replyCount : null,
  ].filter((label): label is string => label !== null)
  return (
    <li
      className={cn(
        'srp-card',
        active && 'srp-card-active',
        resolved && 'srp-card-resolved',
      )}
      aria-current={active ? 'true' : undefined}
      data-current={current ? 'true' : undefined}
      data-review-card-id={`comment:${parentId}`}
    >
      <button
        type="button"
        className="srp-card-main"
        aria-label={mainLabel}
        onClick={onSelect}
      >
        <span className="srp-row-head">
          <span className="srp-author">{heading ?? author}</span>
          <span className="srp-date">
            {heading ? (
              <>
                {author} · {date ? formatShortDate(date) : ''}
              </>
            ) : date ? (
              formatDateTime(date)
            ) : (
              ''
            )}
          </span>
        </span>
        {compact ? null : quote && !hideQuote ? (
          <span className="srp-quote">On “{quote}”</span>
        ) : null}
        {note ? <span className="srp-kind">{note}</span> : null}
        <span
          className={
            compact ? 'srp-comment-body srp-compact' : 'srp-comment-body'
          }
        >
          {compact ? clipBody(body) : body}
          {!compact && bodyTruncated ? '…' : ''}
        </span>
        {labels.length > 0 ? (
          <span className="srp-kind">{labels.join(' · ')}</span>
        ) : null}
      </button>
      {compact ? null : (
        <>
          <ReplyList replies={replies} />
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
          {canEdit && canReply && (replyAlwaysOpen || replying) ? (
            <ReplyForm
              parentId={parentId}
              pending={pending}
              onReply={onReply}
              onCancel={replyAlwaysOpen ? undefined : () => setReplying(false)}
            />
          ) : null}
        </>
      )}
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
  heading,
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
  heading?: string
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
        heading={heading}
        hideQuote={heading !== undefined}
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
        compact={!active && !replyAlwaysOpen}
        mainLabel={
          mainLabel ??
          `${row.imported ? 'Comment from the Word file' : 'Comment'} by ${row.author}: ${row.body}`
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
