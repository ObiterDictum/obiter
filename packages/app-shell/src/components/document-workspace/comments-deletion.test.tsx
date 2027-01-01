import '@obiter/test-dom'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { expect, it, mock } from 'bun:test'
import { DocumentCommentsPanel } from './comments-panel'
const comment = {
  id: 'c1',
  documentId: 'd1',
  anchorVersionId: 'v1',
  anchor: { paragraphId: 'p1', startOffset: 0, endOffset: 1 },
  body: 'Synthetic review note',
  author: { id: 'u1', name: 'Reviewer' },
  resolvedAt: null,
  resolvedBy: null,
  createdAt: '2026-11-05T10:00:00Z',
  updatedAt: '2026-11-05T10:00:00Z',
  replies: [],
  anchorResolved: true,
}
const props = {
  comments: [comment],
  importedComments: [],
  orphanedReplies: [],
  commentTarget: null,
  canEdit: true,
  currentUserId: 'u1',
  canModerate: true,
  pending: false,
  error: null,
  onCreate: async () => true,
  onReply: async () => true,
  onResolve: () => {},
  onReopen: () => {},
  onRevealAnchor: () => {},
}

it('asks before deleting an orphaned reply', () => {
  const onDelete = mock(() => {})
  render(
    <DocumentCommentsPanel
      {...props}
      orphanedReplies={[
        {
          imported: false,
          id: 'r1',
          body: 'Orphan reply',
          author: { id: 'u2', name: 'Sam' },
          createdAt: '2026-11-05T10:00:00Z',
        },
      ]}
      deletableCommentIds={['r1']}
      onDelete={onDelete}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Delete reply' }))
  expect(screen.getByRole('dialog').textContent).toContain('Delete reply?')
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }),
  )
  expect(onDelete).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Delete reply' }))
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: 'Delete reply',
    }),
  )
  expect(onDelete).toHaveBeenCalledWith('r1')
})
