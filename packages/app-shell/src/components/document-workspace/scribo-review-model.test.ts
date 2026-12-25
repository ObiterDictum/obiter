import { describe, expect, it } from 'bun:test'
import type {
  DocumentComment,
  DocumentImportedCommentThread,
} from '@obiter/contracts'
import { reviewCommentMarks } from './scribo-review-model'

const comment: DocumentComment = {
  id: 'comment-1',
  documentId: 'doc',
  anchorVersionId: 'v1',
  anchor: { paragraphId: 'p1', startOffset: 2, endOffset: 9 },
  body: 'Check this wording',
  author: { id: 'user', name: 'Alex Example' },
  resolvedAt: null,
  resolvedBy: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  replies: [],
  anchorResolved: true,
}

const imported: DocumentImportedCommentThread = {
  id: 'comment-2',
  ooxmlId: 4,
  author: 'Sam Example',
  createdAt: '2026-01-02T00:00:00Z',
  body: 'Imported note',
  bodyTruncated: false,
  paraId: 'p1',
  anchor: { paragraphId: 'p1', startOffset: 0, endOffset: 4 },
  resolved: true,
  parentId: null,
  replies: [],
}

describe('reviewCommentMarks', () => {
  it('maps product and imported comments into document comment marks', () => {
    const marks = reviewCommentMarks([comment], [imported])
    expect(marks).toEqual([
      {
        id: 'comment-1',
        ooxmlId: null,
        author: 'Alex Example',
        createdAt: '2026-01-01T00:00:00Z',
        body: 'Check this wording',
        bodyTruncated: false,
        paraId: 'p1',
        anchor: { paragraphId: 'p1', startOffset: 2, endOffset: 9 },
        resolved: false,
        parentId: null,
      },
      {
        id: 'comment-2',
        ooxmlId: 4,
        author: 'Sam Example',
        createdAt: '2026-01-02T00:00:00Z',
        body: 'Imported note',
        bodyTruncated: false,
        paraId: 'p1',
        anchor: { paragraphId: 'p1', startOffset: 0, endOffset: 4 },
        resolved: true,
        parentId: null,
      },
    ])
  })
})
