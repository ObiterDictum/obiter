import type {
  DocumentComment,
  DocumentCommentAnchor,
  DocumentImportedComment,
  DocumentImportedCommentThread,
} from '@obiter/contracts'

export type Order = readonly [number, number, number]
type CommentSource =
  | { imported: false; comment: DocumentComment }
  | { imported: true; comment: DocumentImportedCommentThread }

export type CommentRowBase = {
  kind: 'comment'
  rowId: string
  id: string
  author: string
  authorId: string | null
  formerMember: boolean
  date: string | null
  body: string
  quote: string
  resolved: boolean
  anchor: DocumentCommentAnchor | null
  lostAnchor: boolean
  replies: number
  clause: string | null
  order: Order
}

export type CommentRow =
  | (CommentRowBase & { comment: DocumentComment; imported: false })
  | (CommentRowBase & {
      comment: DocumentImportedCommentThread
      imported: true
    })

export function buildCommentRow(
  source: CommentSource,
  quote: string,
  order: Order,
  lostAnchor = false,
  clause: string | null = null,
): CommentRow {
  if (source.imported) {
    const comment = source.comment
    return {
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
      quote: lostAnchor ? '' : quote,
      resolved: comment.resolved,
      anchor: lostAnchor ? null : comment.anchor,
      lostAnchor,
      replies: comment.replies.length,
      clause,
      order,
    }
  }
  const comment = source.comment
  return {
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
    quote: lostAnchor ? '' : quote,
    resolved: comment.resolvedAt !== null,
    anchor: lostAnchor ? null : comment.anchor,
    lostAnchor,
    replies: comment.replies.length,
    clause,
    order,
  }
}

export function reviewCommentMarks(
  comments: readonly DocumentComment[],
  importedComments: readonly DocumentImportedCommentThread[],
): DocumentImportedComment[] {
  return [
    ...comments
      .filter((comment) => comment.anchorResolved)
      .map((comment) => ({
        id: comment.id,
        ooxmlId: null,
        author: comment.author.name,
        createdAt: comment.createdAt,
        body: comment.body,
        bodyTruncated: false,
        paraId: comment.anchor.paragraphId,
        anchor: comment.anchor,
        resolved: comment.resolvedAt !== null,
        parentId: null,
      })),
    ...importedComments
      .filter((comment) => comment.anchor !== null)
      .map((comment) => ({
        id: comment.id,
        ooxmlId: comment.ooxmlId,
        author: comment.author,
        createdAt: comment.createdAt,
        body: comment.body,
        bodyTruncated: comment.bodyTruncated,
        paraId: comment.paraId,
        anchor: comment.anchor,
        resolved: comment.resolved,
        parentId: comment.parentId,
      })),
  ]
}
