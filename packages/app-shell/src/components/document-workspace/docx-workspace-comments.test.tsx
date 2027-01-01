import '@obiter/test-dom'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'bun:test'
import { vi } from '../../../../../scripts/test/vitest-compat'
import { ApiError } from '../../api'
import type {
  DocumentComment,
  DocumentImportedCommentThread,
} from '@obiter/contracts'
import { openRibbonTab } from './editor-test-commands'
import {
  mountWorkspace,
  multiParagraphModel,
  paragraph,
  command,
} from './docx-workspace-harness'

import {
  bodyField,
  clickParagraph,
  nativeSelect,
  placeCaret,
} from './paragraph-selection-harness'

const model = () =>
  multiParagraphModel([
    paragraph('p1', 'Alpha'),
    paragraph('p2', 'Bravo'),
    paragraph('p3', 'Charlie'),
  ])

function productComment(overrides: Partial<DocumentComment> = {}) {
  const comment: DocumentComment = {
    id: 'cmt_1',
    documentId: 'doc_1',
    anchorVersionId: 'ver_1',
    anchor: { paragraphId: 'p1', startOffset: 1, endOffset: 4 },
    body: 'Check this wording',
    author: { id: 'usr_1', name: 'Lex' },
    resolvedAt: null,
    resolvedBy: null,
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    replies: [],
    anchorResolved: true,
  }
  return { ...comment, ...overrides }
}

function importedThread(
  overrides: Partial<DocumentImportedCommentThread> = {},
) {
  const thread: DocumentImportedCommentThread = {
    id: 'ooxml-3',
    ooxmlId: 3,
    author: 'Reviewer A',
    createdAt: '2024-01-02T00:00:00Z',
    body: 'Imported margin note',
    bodyTruncated: false,
    paraId: 'PARA0003',
    anchor: { paragraphId: 'p2', startOffset: 0, endOffset: 5 },
    resolved: false,
    parentId: null,
    replies: [],
  }
  return { ...thread, ...overrides }
}

function openCommentsPanel() {
  openRibbonTab('Review')
  fireEvent.click(screen.getByRole('button', { name: /^Comments/ }))
}

function submitNewComment(body: string) {
  const input = screen.getByLabelText('New comment')
  fireEvent.change(input, { target: { value: body } })
  const form = input.closest('form')
  if (!form) throw new Error('comment form missing')
  fireEvent.submit(form)
}

function submitReply(body: string) {
  const input = screen.getByLabelText('Reply')
  fireEvent.change(input, { target: { value: body } })
  fireEvent.submit(input.closest('form') as HTMLFormElement)
}

function clientKeys(calls: unknown[][]) {
  return calls.map((call) => {
    const variables = call[0] as {
      clientKey?: string
      reply?: { clientKey?: string }
    }
    return variables.clientKey ?? variables.reply?.clientKey
  })
}

describe('comment anchors', () => {
  it('anchors a new comment to the selected text, not the paragraph', async () => {
    const createComment = vi.fn()
    mountWorkspace({ models: { doc_1: model() }, createComment })
    clickParagraph('p1')
    nativeSelect(1, 4)

    openCommentsPanel()
    submitNewComment('Tighten this')

    await waitFor(() => expect(createComment).toHaveBeenCalledTimes(1))
    expect(createComment).toHaveBeenCalledWith({
      body: 'Tighten this',
      anchor: { paragraphId: 'p1', startOffset: 1, endOffset: 4 },
      clientKey: expect.any(String),
    })
  })

  it('anchors a selection spanning paragraphs with an end paragraph', async () => {
    const createComment = vi.fn()
    mountWorkspace({ models: { doc_1: model() }, createComment })
    clickParagraph('p1')
    placeCaret(5)
    fireEvent.keyDown(bodyField(), { key: 'ArrowRight', shiftKey: true })
    fireEvent.keyDown(bodyField(), { key: 'ArrowRight', shiftKey: true })

    openCommentsPanel()
    submitNewComment('Spans two paragraphs')

    await waitFor(() =>
      expect(createComment).toHaveBeenCalledWith({
        body: 'Spans two paragraphs',
        anchor: {
          paragraphId: 'p1',
          startOffset: 5,
          endParagraphId: 'p2',
          endOffset: 1,
        },
        clientKey: expect.any(String),
      }),
    )
  })

  it('reuses the intent key only while its submit is unsatisfied', async () => {
    const createComment = vi
      .fn()
      .mockRejectedValueOnce(new Error('request aborted'))
    mountWorkspace({ models: { doc_1: model() }, createComment })
    clickParagraph('p1')
    nativeSelect(1, 4)

    openCommentsPanel()
    submitNewComment('Tighten this')
    await waitFor(() => expect(createComment).toHaveBeenCalledTimes(1))
    const input = screen.getByLabelText('New comment')
    expect((input as HTMLInputElement).value).toBe('Tighten this')

    submitNewComment('Tighten this')
    await waitFor(() => expect(createComment).toHaveBeenCalledTimes(2))
    await waitFor(() => expect((input as HTMLInputElement).value).toBe(''))

    submitNewComment('Tighten this')
    await waitFor(() => expect(createComment).toHaveBeenCalledTimes(3))

    const keys = clientKeys(createComment.mock.calls)
    expect(keys[1]).toBe(keys[0])
    expect(keys[2]).not.toBe(keys[0])
  })

  it('drops a conflicting intent so the next submit gets a fresh key', async () => {
    const createComment = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError(
          'comment_client_key_conflict',
          'This key was already used for a different comment or reply.',
          409,
          'req_1',
        ),
      )
    mountWorkspace({ models: { doc_1: model() }, createComment })
    clickParagraph('p1')
    nativeSelect(1, 4)

    openCommentsPanel()
    submitNewComment('Tighten this')
    await waitFor(() => expect(createComment).toHaveBeenCalledTimes(1))

    submitNewComment('Tighten this')
    await waitFor(() => expect(createComment).toHaveBeenCalledTimes(2))

    const keys = clientKeys(createComment.mock.calls)
    expect(keys[1]).not.toBe(keys[0])
  })
})

describe('comment cards', () => {
  it('posts a reply against the product comment', async () => {
    const replyComment = vi.fn()
    mountWorkspace({
      models: { doc_1: model() },
      comments: { comments: [productComment()] },
      replyComment,
    })
    openCommentsPanel()

    const input = screen.getByLabelText('Reply')
    fireEvent.change(input, { target: { value: 'Agreed' } })
    fireEvent.submit(input.closest('form') as HTMLFormElement)

    await waitFor(() =>
      expect(replyComment).toHaveBeenCalledWith({
        commentId: 'cmt_1',
        reply: { body: 'Agreed', clientKey: expect.any(String) },
      }),
    )
  })

  it('keeps a failed reply draft and replays it under the same key', async () => {
    const replyComment = vi
      .fn()
      .mockRejectedValueOnce(new Error('request aborted'))
    mountWorkspace({
      models: { doc_1: model() },
      comments: { comments: [productComment()] },
      replyComment,
    })
    openCommentsPanel()

    submitReply('Agreed')
    await waitFor(() => expect(replyComment).toHaveBeenCalledTimes(1))
    expect((screen.getByLabelText('Reply') as HTMLInputElement).value).toBe(
      'Agreed',
    )

    submitReply('Agreed')
    await waitFor(() => expect(replyComment).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect((screen.getByLabelText('Reply') as HTMLInputElement).value).toBe(
        '',
      ),
    )

    submitReply('Agreed')
    await waitFor(() => expect(replyComment).toHaveBeenCalledTimes(3))

    const keys = clientKeys(replyComment.mock.calls)
    expect(keys[1]).toBe(keys[0])
    expect(keys[2]).not.toBe(keys[0])
  })
})

describe('imported comments', () => {
  it('lists a comment read from the file and navigates to its anchor', () => {
    mountWorkspace({
      models: { doc_1: model() },
      comments: { importedComments: [importedThread()] },
    })
    openCommentsPanel()

    expect(screen.getByText('From the Word file')).toBeTruthy()
    expect(screen.getByText('Imported margin note')).toBeTruthy()
    expect(screen.getByText('Reviewer A')).toBeTruthy()

    fireEvent.click(command('Show in document'))
    expect(document.querySelector('[data-selected-text]')?.textContent).toBe(
      'Bravo',
    )
  })

  it('replies to an imported thread under its ooxml identity', async () => {
    const replyComment = vi.fn()
    mountWorkspace({
      models: { doc_1: model() },
      comments: { importedComments: [importedThread()] },
      replyComment,
    })
    openCommentsPanel()

    const input = screen.getByLabelText('Reply')
    fireEvent.change(input, { target: { value: 'Reply in product' } })
    fireEvent.submit(input.closest('form') as HTMLFormElement)

    await waitFor(() =>
      expect(replyComment).toHaveBeenCalledWith({
        commentId: 'ooxml-3',
        reply: { body: 'Reply in product', clientKey: expect.any(String) },
      }),
    )
  })

  it('surfaces replies whose imported thread left the file', () => {
    mountWorkspace({
      models: { doc_1: model() },
      comments: {
        orphanedReplies: [
          {
            imported: false,
            id: 'rpl_9',
            body: 'Reply whose thread is gone',
            author: { id: 'usr_1', name: 'Lex' },
            createdAt: '2024-01-04T00:00:00Z',
          },
        ],
      },
    })
    openCommentsPanel()

    expect(
      screen.getByText('Replies to comments no longer in this file'),
    ).toBeTruthy()
    expect(screen.getByText('Reply whose thread is gone')).toBeTruthy()
  })
})
