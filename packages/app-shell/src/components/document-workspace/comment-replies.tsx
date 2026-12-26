import type { DocumentCommentReply } from '@obiter/contracts'
import { Button, Input, PersonName } from '@obiter/ui'
import { useState } from 'react'
import { formatShortDate } from '../../format'
export function ReplyList({ replies }: { replies: DocumentCommentReply[] }) {
  if (replies.length === 0) return null
  return (
    <ul className="srp-replies">
      {replies.map((reply) => (
        <li key={reply.id} className="srp-reply">
          <ReplyBody reply={reply} />
        </li>
      ))}
    </ul>
  )
}

export function ReplyBody({ reply }: { reply: DocumentCommentReply }) {
  return (
    <>
      <div className="srp-reply-head">
        <p className="srp-reply-author">
          {reply.imported ? (
            (reply.author.name ?? 'Unknown author')
          ) : (
            <PersonName person={reply.author} />
          )}
        </p>
        {reply.createdAt ? (
          <p className="srp-reply-date">{formatShortDate(reply.createdAt)}</p>
        ) : null}
      </div>
      <p className="srp-reply-body">{reply.body}</p>
    </>
  )
}

export function ReplyForm({
  parentId,
  pending,
  onReply,
  onCancel,
}: {
  parentId: string
  pending: boolean
  onReply: (input: { parentId: string; body: string }) => Promise<boolean>
  onCancel?: () => void
}) {
  const [body, setBody] = useState('')
  return (
    <form
      className="srp-reply-form"
      onSubmit={async (event) => {
        event.preventDefault()
        if (body.trim() === '') return
        if (await onReply({ parentId, body: body.trim() })) setBody('')
      }}
    >
      <div className="min-w-0 flex-1">
        <Input
          label="Reply"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder="Reply to this comment"
          disabled={pending}
        />
      </div>
      {onCancel ? (
        <Button
          type="button"
          variant="ghost"
          className="srp-control"
          onClick={onCancel}
        >
          Cancel
        </Button>
      ) : null}
      <Button
        type="submit"
        variant="ghost"
        className="srp-control"
        disabled={body.trim() === '' || pending}
      >
        Reply
      </Button>
    </form>
  )
}
