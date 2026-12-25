import { useState } from 'react'
import type {
  DocumentComment,
  DocumentCommentAnchor,
  DocumentCommentReply,
  DocumentImportedCommentThread,
} from '@obiter/contracts'
import { Button, EmptyState, Input } from '@obiter/ui'
import { ReplyBody } from './comment-replies'
import { ReviewCommentCard } from './comment-card'
import type { ScriboReviewRow } from './scribo-review-model'
import type { WorkspaceCommentsPanelProps } from './use-workspace-comments'

type ProductCommentCard = {
  row: Extract<ScriboReviewRow, { kind: 'comment' }>
  note: string | undefined
  mainLabel: string | undefined
}

type ImportedCommentCard = ProductCommentCard & { statusLabel: string }

export function DocumentCommentsPanel({
  comments,
  importedComments,
  orphanedReplies,
  commentTarget,
  canEdit,
  currentUserId,
  canModerate,
  pending,
  error,
  onCreate,
  onReply,
  onResolve,
  onReopen,
  onRevealAnchor,
  deletableCommentIds = [],
  deletedComments = [],
  onDelete,
  onRestore,
}: {
  deletableCommentIds?: string[]
  deletedComments?: {
    id: string
    body: string
    authorName: string
    deletedAt: string
    isReply: boolean
  }[]
  onDelete?: (id: string) => void
  onRestore?: (id: string) => void
  comments: DocumentComment[]
  importedComments: DocumentImportedCommentThread[]
  orphanedReplies: DocumentCommentReply[]
  commentTarget: DocumentCommentAnchor | null
  canEdit: boolean
  currentUserId: string | undefined
  canModerate: boolean
  pending: boolean
  error: string | null
  onCreate: (body: string) => Promise<boolean>
  onReply: (input: { parentId: string; body: string }) => Promise<boolean>
  onResolve: (commentId: string) => void
  onReopen: (commentId: string) => void
  onRevealAnchor: (anchor: DocumentCommentAnchor) => void
}) {
  const [showDeleted, setShowDeleted] = useState(false)
  const [body, setBody] = useState('')
  const open = comments.filter((comment) => comment.resolvedAt === null)
  const resolved = comments.filter((comment) => comment.resolvedAt !== null)
  const panelComments: WorkspaceCommentsPanelProps = {
    comments,
    importedComments,
    orphanedReplies,
    commentTarget,
    currentUserId,
    canModerate,
    deletableCommentIds,
    deletedComments,
    onDeleteComment: (commentId) => onDelete?.(commentId),
    onRestoreComment: (commentId) => onRestore?.(commentId),
    commentsPending: pending,
    commentsError: error,
    onCreateComment: onCreate,
    onReplyComment: onReply,
    onResolveComment: onResolve,
    onReopenComment: onReopen,
    onRevealCommentAnchor: onRevealAnchor,
  }
  const productCards = [...open, ...resolved].map(
    (comment): ProductCommentCard => ({
      row: {
        kind: 'comment',
        rowId: `comment:${comment.id}`,
        id: comment.id,
        comment,
        imported: false,
        author: comment.author.name,
        authorId: comment.author.id,
        formerMember: comment.author.formerMember === true,
        date: comment.createdAt,
        body: comment.body,
        quote: '',
        resolved: comment.resolvedAt !== null,
        anchor: comment.anchor,
        order: 0,
      },
      note: comment.anchorResolved ? undefined : 'anchor no longer resolves',
      mainLabel: comment.anchorResolved ? 'Show in document' : undefined,
    }),
  )
  const importedCards = importedComments.map((comment): ImportedCommentCard => {
    const note = [
      comment.resolved ? 'resolved in file' : null,
      comment.anchor === null ? 'anchor no longer resolves' : null,
    ].filter((part) => part !== null)
    return {
      row: {
        kind: 'comment',
        rowId: `comment:${comment.id}`,
        id: comment.id,
        comment,
        imported: true,
        author: comment.author ?? 'Unknown author',
        authorId: null,
        formerMember: false,
        date: comment.createdAt,
        body: comment.body,
        quote: '',
        resolved: comment.resolved,
        anchor: comment.anchor,
        order: 0,
      },
      note: note.length > 0 ? note.join(' · ') : undefined,
      mainLabel: comment.anchor ? 'Show in document' : undefined,
      statusLabel: comment.resolved ? 'Resolved' : 'Imported',
    }
  })

  const addReason = !commentTarget
    ? 'Select text or place the caret in a paragraph first.'
    : body.trim() === ''
      ? 'Write the comment, then add it.'
      : null

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-item text-ink">
          {showDeleted ? 'Deleted comments' : 'Comments'}
        </h4>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShowDeleted(!showDeleted)}
        >
          {showDeleted ? 'Active comments' : 'Deleted comments'}
        </Button>
      </div>
      {error ? (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}

      {showDeleted ? (
        <div className="flex flex-col gap-3">
          {deletedComments.length === 0 ? (
            <p className="text-caption text-muted">
              No deleted comments you can restore.
            </p>
          ) : (
            deletedComments.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-col gap-2 border-t border-line pt-3"
              >
                <p className="text-sm font-medium text-ink">
                  {entry.authorName}
                </p>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">
                  {entry.body}
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="self-start"
                  disabled={pending}
                  onClick={() => onRestore?.(entry.id)}
                >
                  Restore {entry.isReply ? 'reply' : 'thread'}
                </Button>
              </div>
            ))
          )}
        </div>
      ) : (
        <>
          {commentTarget === null ? (
            <p className="text-caption text-subtle">
              Select text or place the caret in a paragraph to comment.
            </p>
          ) : null}

          {canEdit ? (
            <form
              className="flex flex-col gap-2"
              onSubmit={async (event) => {
                event.preventDefault()
                if (!commentTarget || body.trim() === '') return
                if (await onCreate(body.trim())) setBody('')
              }}
            >
              <Input
                label="New comment"
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder={
                  commentTarget
                    ? 'Write a comment'
                    : 'Select text or place the caret first'
                }
                disabled={!commentTarget || pending}
                className="disabled:opacity-60"
              />
              <div className="flex flex-col items-start gap-1">
                <Button
                  type="submit"
                  size="sm"
                  className="disabled:opacity-60"
                  disabled={!commentTarget || body.trim() === '' || pending}
                  loading={pending}
                  aria-describedby="comment-add-reason"
                >
                  Add comment
                </Button>
                {addReason ? (
                  <span
                    id="comment-add-reason"
                    className="text-caption text-subtle"
                  >
                    {addReason}
                  </span>
                ) : null}
              </div>
            </form>
          ) : (
            <p className="text-caption text-muted">
              You can read comments on this matter. Editing requires edit
              access.
            </p>
          )}

          {comments.length === 0 &&
          importedComments.length === 0 &&
          orphanedReplies.length === 0 ? (
            <EmptyState
              title="No comments yet"
              body="Comments stay with this document and are written into exported Word files."
            />
          ) : (
            <>
              {productCards.length > 0 ? (
                <ul className="flex flex-col gap-3" aria-label="Comments">
                  {productCards.map(({ row, note, mainLabel }) => (
                    <ReviewCommentCard
                      key={row.id}
                      row={row}
                      comments={panelComments}
                      active={false}
                      current={false}
                      canEdit={canEdit}
                      replyAlwaysOpen
                      statusLabel={row.resolved ? 'Resolved' : 'Open'}
                      note={note}
                      mainLabel={mainLabel}
                      onSelect={() => {
                        if (row.anchor) onRevealAnchor(row.anchor)
                      }}
                    />
                  ))}
                </ul>
              ) : null}

              {importedCards.length > 0 ? (
                <div className="flex flex-col gap-2">
                  <h4 className="text-item text-ink">From the Word file</h4>
                  <ul
                    className="flex flex-col gap-3"
                    aria-label="Imported comments"
                  >
                    {importedCards.map(
                      ({ row, note, mainLabel, statusLabel }) => (
                        <ReviewCommentCard
                          key={row.id}
                          row={row}
                          comments={panelComments}
                          active={false}
                          current={false}
                          canEdit={canEdit}
                          replyAlwaysOpen
                          statusLabel={statusLabel}
                          note={note}
                          mainLabel={mainLabel}
                          onSelect={() => {
                            if (row.anchor) onRevealAnchor(row.anchor)
                          }}
                        />
                      ),
                    )}
                  </ul>
                </div>
              ) : null}

              {orphanedReplies.length > 0 ? (
                <div className="flex flex-col gap-2">
                  <h4 className="text-item text-ink">
                    Replies to comments no longer in this file
                  </h4>
                  <ul
                    className="flex flex-col gap-3"
                    aria-label="Replies without a comment"
                  >
                    {orphanedReplies.map((reply) => (
                      <li
                        key={reply.id}
                        className="flex flex-col gap-1 border-t border-line pt-3"
                      >
                        <ReplyBody reply={reply} />
                        {deletableCommentIds.includes(reply.id) ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="-ml-2 self-start"
                            disabled={pending}
                            onClick={() => onDelete?.(reply.id)}
                          >
                            Delete reply
                          </Button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          )}
        </>
      )}
    </div>
  )
}
