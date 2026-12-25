import '@obiter/test-dom'
import { useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import {
  applyDocumentEdits,
  createSyntheticDocx,
  decideTrackedChanges,
  parseDocx,
  serialiseDocx,
} from '@scribo/ooxml'
import {
  documentCommentCreateRequestSchema,
  documentEditRequestSchema,
  documentTrackedChangeDecisionRequestSchema,
  type DocumentComment,
} from '@obiter/contracts'
import {
  documentDraftTabId,
  readDocumentDraft,
} from '../../document-draft-store'
import {
  RightSlotOutlet,
  RightSlotPortalProvider,
  type DocumentPanelTab,
} from '../../right-slot-portal'

const api = { ...(await import('../../api')) }
Object.assign(globalThis, { CSS: { escape: (value: string) => value } })
const reviewer = { author: 'Sam Example', date: '2026-01-01T00:00:00.000Z' }

async function trackedSource(...texts: string[]) {
  const document = await parseDocx(
    await createSyntheticDocx(
      texts.map((text, index) => ({
        text,
        paraId: `0000000${String(index + 1)}`,
      })),
    ),
  )
  const runs =
    document.model.stories[0]?.paragraphs.flatMap(
      (paragraph) => paragraph.runs,
    ) ?? []
  const operations = runs
    .filter((run) => run.text.includes('30') || run.text.includes('writing'))
    .map((run) => ({
      type: 'replace_run_text' as const,
      runId: run.id,
      text: run.text
        .replace('30', '60')
        .replace('in writing.', 'given in writing.'),
    }))
  applyDocumentEdits(document, operations, reviewer)
  return serialiseDocx(document)
}

const source = await trackedSource(
  '1. First clause.',
  '2. The Client shall pay within 30 days.',
  '3. Notices must be given in writing.',
)

let versions: Uint8Array[] = []
let comments: DocumentComment[] = []
let deletedComments: {
  id: string
  body: string
  authorName: string
  deletedAt: string
  isReply: boolean
}[] = []
let posts: { path: string; body: unknown }[] = []
let decisionError: InstanceType<typeof api.ApiError> | undefined
const saved = () => ({
  documentId: 'doc',
  versionId: `v${String(versions.length)}`,
  versionNumber: versions.length,
})

async function respond(path: string, init?: RequestInit) {
  const current = versions.at(-1)
  if (!current) throw new Error('Missing version')
  if (init?.method === 'POST' || init?.method === 'PATCH')
    posts.push({ path, body: JSON.parse(String(init.body)) })
  if (path.includes('/model'))
    return { ...saved(), model: (await parseDocx(current)).model }
  if (path.endsWith('/tracked-changes/decision')) {
    if (decisionError) throw decisionError
    const request = documentTrackedChangeDecisionRequestSchema.parse(
      posts.at(-1)?.body,
    )
    const document = await parseDocx(current)
    decideTrackedChanges(document, request.changeIds, request.action)
    versions.push(await serialiseDocx(document))
    return saved()
  }
  if (path.endsWith('/restore')) {
    const restored = versions[Number(/v(\d+)\/restore$/u.exec(path)?.[1]) - 1]
    if (!restored) throw new Error('Missing restored version')
    versions.push(restored)
    return saved()
  }
  if (path.endsWith('/edit')) {
    const request = documentEditRequestSchema.parse(posts.at(-1)?.body)
    const document = await parseDocx(current)
    applyDocumentEdits(document, request.operations)
    versions.push(await serialiseDocx(document))
    return saved()
  }
  if (/\/comments\/[^/]+\/replies$/u.test(path)) {
    const parentId = /comments\/([^/]+)\/replies$/u.exec(path)?.[1] ?? ''
    const body = posts.at(-1)?.body as {
      body: string
      clientKey?: string
    }
    const reply = {
      imported: false as const,
      id: `reply-${String(posts.length)}`,
      body: body.body,
      author: { id: 'user', name: 'Sam Example' },
      createdAt: '2026-01-02T00:00:00Z',
    }
    comments = comments.map((comment) =>
      comment.id === parentId
        ? { ...comment, replies: [...comment.replies, reply] }
        : comment,
    )
    return { reply }
  }
  if (path.endsWith('/resolve') || path.endsWith('/reopen')) {
    const id = /comments\/([^/]+)\/(?:resolve|reopen)$/u.exec(path)?.[1]
    const resolved = path.endsWith('/resolve')
    comments = comments.map((comment) =>
      comment.id === id
        ? {
            ...comment,
            resolvedAt: resolved ? '2026-01-02T00:00:00Z' : null,
            resolvedBy: resolved ? 'user' : null,
          }
        : comment,
    )
    const comment = comments.find((item) => item.id === id)
    if (!comment) throw new Error('Missing comment')
    return { comment }
  }
  if (path.endsWith('/delete') || path.endsWith('/restore')) {
    const id = /comments\/([^/]+)\/(?:delete|restore)$/u.exec(path)?.[1]
    if (path.endsWith('/delete')) {
      const found = comments.find((item) => item.id === id)
      if (found)
        deletedComments = [
          ...deletedComments,
          {
            id: found.id,
            body: found.body,
            authorName: found.author.name,
            deletedAt: '2026-01-02T00:00:00Z',
            isReply: false,
          },
        ]
      comments = comments.filter((item) => item.id !== id)
      return { commentId: id }
    }
    deletedComments = deletedComments.filter((item) => item.id !== id)
    return { commentId: id }
  }
  if (path.endsWith('/comments')) {
    if (init?.method === 'POST') {
      const request = documentCommentCreateRequestSchema.parse(
        posts.at(-1)?.body,
      )
      const comment = commentOn(request.anchor, request.body)
      comments = [...comments, comment]
      return { comment }
    }
    return {
      comments,
      importedComments: [],
      orphanedReplies: [],
      deletableCommentIds: comments.flatMap((comment) => [
        comment.id,
        ...comment.replies
          .filter((reply) => !reply.imported)
          .map((reply) => reply.id),
      ]),
      deletedComments,
    }
  }
  throw new Error('Unexpected request ' + path)
}
mock.module('../../api', () => ({ ...api, apiFetch: respond }))
const { ScriboDocxWorkspace } = await import('./scribo-docx-workspace')

function commentOn(
  anchor: DocumentComment['anchor'],
  body: string,
): DocumentComment {
  return {
    id: `comment-${String(comments.length)}`,
    documentId: 'doc',
    anchorVersionId: 'v1',
    anchor,
    body,
    author: { id: 'user', name: 'Alex Example' },
    resolvedAt: null,
    resolvedBy: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    replies: [],
    anchorResolved: true,
  }
}

function Workspace({ readOnly = false }: { readOnly?: boolean }) {
  const [tab, setTab] = useState<DocumentPanelTab | null>(null)
  return (
    <RightSlotPortalProvider onShow={setTab}>
      <ScriboDocxWorkspace
        documentId="doc"
        matterId="matter"
        filename="Synthetic.docx"
        readOnly={readOnly}
      />
      {tab ? <RightSlotOutlet tab={tab} /> : null}
    </RightSlotPortalProvider>
  )
}

async function mount(options: { readOnly?: boolean } = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  client.setQueryData(['current-user'], {
    user: { id: 'user', role: 'owner' },
    organisation: { id: 'org' },
  })
  render(
    <QueryClientProvider client={client}>
      <Workspace readOnly={options.readOnly} />
    </QueryClientProvider>,
  )
  await screen.findByRole('complementary', { name: 'Changes and comments' })
  await waitFor(() => expect(paragraphs().length).toBeGreaterThan(0))
}

const paragraphs = () =>
  [
    ...document.querySelectorAll<HTMLElement>(
      '[data-document-desk] [data-paragraph-id]',
    ),
  ].filter((node) => !node.closest('[inert]'))

function field() {
  const input = paragraphs()
    .find((item) => item.dataset.paragraphId === paragraphIds()[0])
    ?.querySelector('textarea')
  if (!input) throw new Error('The first paragraph is not open')
  return input
}
const paragraphIds = () => [
  ...new Set(paragraphs().map((node) => node.dataset.paragraphId)),
]
const panel = () =>
  within(screen.getByRole('complementary', { name: 'Changes and comments' }))
const openReviewTab = () => {
  fireEvent.click(screen.getByRole('tab', { name: 'Review' }))
}
function toolbarButton(name: string | RegExp) {
  const root = [
    ...document.querySelectorAll<HTMLElement>('[data-scribo-editor]'),
  ]
    .filter((node) => !node.closest('[inert]'))
    .at(-1)
  if (!root) throw new Error('No editor')
  const button =
    within(root)
      .getByRole('toolbar', { name: 'Document toolbar' })
      .querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`) ??
    within(root).getByRole('button', { name })
  if (!(button instanceof HTMLButtonElement)) throw new Error('Not a button')
  return button
}
function select(from: number, to: number) {
  const input = field()
  input.focus()
  input.setSelectionRange(from, to)
  fireEvent.select(input)
}
const pageText = () =>
  paragraphs()
    .map((node) => node.textContent)
    .join('\n')
function cardFor(text: string) {
  const item = panel()
    .getAllByRole('listitem')
    .find((entry) => entry.textContent?.includes(text))
  if (!item) throw new Error(`No card for ${text}`)
  return item
}
const originalScroll = Element.prototype.scrollIntoView
let scrolled: Element[] = []

beforeEach(() => {
  versions = [source]
  comments = []
  deletedComments = []
  posts = []
  scrolled = []
  decisionError = undefined
  Element.prototype.scrollIntoView = function () {
    scrolled.push(this)
  }
})
afterEach(() => {
  cleanup()
  Element.prototype.scrollIntoView = originalScroll
  window.localStorage.clear()
  window.sessionStorage.clear()
})

describe('the changes and comments panel', () => {
  it('adds a comment to the selected words inside this panel', async () => {
    await mount()
    openReviewTab()
    select(0, 5)
    await waitFor(() =>
      expect(toolbarButton('Add comment').disabled).toBe(false),
    )
    fireEvent.click(toolbarButton('Add comment'))
    const input = await panel().findByLabelText('New comment')
    fireEvent.change(input, { target: { value: 'Check this wording' } })
    fireEvent.click(panel().getByRole('button', { name: 'Post comment' }))
    expect(await panel().findByText('Check this wording')).toBeTruthy()
    expect(posts).toHaveLength(1)
    expect(posts[0]).toMatchObject({
      path: '/api/documents/doc/comments',
      body: {
        body: 'Check this wording',
        anchor: {
          paragraphId: paragraphIds()[0],
          startOffset: 0,
          endOffset: 5,
        },
      },
    })
    expect(versions).toHaveLength(1)
    expect(screen.queryByRole('complementary', { name: 'Comments' })).toBeNull()
  }, 20_000)

  it('refuses to anchor to words with unsaved edits', async () => {
    await mount()
    openReviewTab()
    fireEvent.change(field(), { target: { value: 'First new clause.' } })
    select(6, 9)
    await waitFor(() =>
      expect(toolbarButton('Add comment').title).toBe(
        'Save your edits before commenting on this text.',
      ),
    )
    expect(toolbarButton('Add comment').disabled).toBe(true)
  }, 20_000)

  it('replies to and resolves a comment inside the panel', async () => {
    const parsed = await parseDocx(source)
    const paragraphId = parsed.model.stories[0]?.paragraphs[0]?.id ?? ''
    comments = [
      commentOn(
        { paragraphId, startOffset: 3, endOffset: 16 },
        'Check this wording',
      ),
    ]
    await mount()
    fireEvent.click(panel().getByRole('button', { name: 'Reply' }))
    const reply = await panel().findByLabelText('Reply')
    fireEvent.change(reply, { target: { value: 'Second voice' } })
    fireEvent.click(panel().getByRole('button', { name: 'Reply' }))
    expect(await panel().findByText('Second voice')).toBeTruthy()
    expect(posts.at(-1)?.path).toBe(
      '/api/documents/doc/comments/comment-0/replies',
    )
    fireEvent.click(panel().getByRole('button', { name: 'Resolve' }))
    await waitFor(() => expect(panel().getByText('Resolved')).toBeTruthy())
    expect(panel().getByRole('button', { name: 'Reopen' })).toBeTruthy()
  }, 20_000)
})

describe('show in document', () => {
  it('shows a comment and selects its words after earlier words were edited', async () => {
    const parsed = await parseDocx(source)
    const paragraphId = parsed.model.stories[0]?.paragraphs[0]?.id ?? ''
    comments = [
      commentOn({ paragraphId, startOffset: 9, endOffset: 15 }, 'Which?'),
    ]
    await mount()
    fireEvent.change(field(), { target: { value: 'The 1. First clause.' } })
    fireEvent.click(panel().getByRole('button', { name: 'Show this comment' }))
    await waitFor(() =>
      expect(
        scrolled.some(
          (node) => node.getAttribute('data-paragraph-id') === paragraphId,
        ),
      ).toBe(true),
    )
    await waitFor(() =>
      expect(
        [...document.querySelectorAll('[data-selected-text]')]
          .map((node) => node.textContent)
          .join(''),
      ).toBe('clause'),
    )
  }, 20_000)

  it('shows a replacement in the document and reveals its actions only when chosen', async () => {
    await mount()
    expect(panel().queryByRole('button', { name: 'Accept' })).toBeNull()
    expect(panel().queryByRole('button', { name: 'Reject' })).toBeNull()
    const parsed = await parseDocx(source)
    const second = parsed.model.stories[0]?.paragraphs[1]?.id
    const ids = parsed.model.changes
      .filter((change) => change.paragraphId === second)
      .map((change) => change.id)
    fireEvent.click(
      within(cardFor('Replaced text in clause 2')).getByRole('button', {
        name: 'Show this change',
      }),
    )
    await waitFor(() =>
      expect(
        scrolled.some((node) =>
          ids
            .map((id) => `[data-inline-change="${id}"]`)
            .some((selector) => node.matches(selector)),
        ),
      ).toBe(true),
    )
    expect(
      [...document.querySelectorAll('[aria-current="true"]')]
        .filter((node) => node.hasAttribute('data-inline-change'))
        .map((node) => node.getAttribute('data-inline-change')),
    ).toEqual(ids)
    expect(panel().getByRole('button', { name: 'Current change' })).toBeTruthy()
    expect(panel().getByRole('button', { name: 'Accept' })).toBeTruthy()
    expect(panel().getByRole('button', { name: 'Reject' })).toBeTruthy()
  }, 20_000)

  it('selects the whole replacement in the panel when its words are clicked in the document', async () => {
    await mount()
    const parsed = await parseDocx(source)
    const replacement = parsed.model.changes.find(
      (change) =>
        change.paragraphId === parsed.model.stories[0]?.paragraphs[1]?.id,
    )
    if (!replacement) throw new Error('Missing replacement change')
    const span = document.querySelector<HTMLElement>(
      `[data-inline-change="${replacement.id}"]`,
    )
    if (!span) throw new Error('Missing inline change')
    fireEvent.click(span)
    await waitFor(() =>
      expect(
        panel().getByRole('button', { name: 'Current change' }),
      ).toBeTruthy(),
    )
    expect(panel().getByRole('button', { name: 'Accept' })).toBeTruthy()
    expect(
      [
        ...document.querySelectorAll(
          '[data-inline-change][aria-current="true"]',
        ),
      ].length,
    ).toBe(2)
  }, 20_000)
})

describe('replacement grouping and decisions', () => {
  it.each(['Accept', 'Reject'])(
    '%s decides both parts of a replacement together and one undo restores them',
    async (name) => {
      await mount()
      const parsed = await parseDocx(source)
      const ids = parsed.model.changes
        .filter(
          (change) =>
            change.paragraphId === parsed.model.stories[0]?.paragraphs[1]?.id,
        )
        .map((change) => change.id)
      expect(ids).toHaveLength(2)
      expect(panel().getByText('Replaced text in clause 2')).toBeTruthy()
      expect(panel().getAllByRole('listitem').length).toBe(2)
      fireEvent.click(
        within(cardFor('Replaced text in clause 2')).getByRole('button', {
          name: 'Show this change',
        }),
      )
      fireEvent.click(
        within(cardFor('Replaced text in clause 2')).getByRole('button', {
          name,
        }),
      )
      await panel().findByText('Decision saved as a new version.')
      expect(posts[0]).toEqual({
        path: '/api/documents/doc/tracked-changes/decision',
        body: {
          baseVersionId: 'v1',
          action: name.toLowerCase(),
          changeIds: ids,
        },
      })
      fireEvent.click(panel().getByRole('button', { name: 'Undo decision' }))
      await waitFor(() => expect(posts).toHaveLength(2))
      expect(posts[1]).toEqual({
        path: '/api/documents/doc/versions/v1/restore',
        body: { expectedCurrentVersionId: 'v2' },
      })
      expect(await panel().findByText('Replaced text in clause 2')).toBeTruthy()
    },
    20_000,
  )
})

describe('matching counts', () => {
  it('uses the same counts in the panel filters and the status bar', async () => {
    const parsed = await parseDocx(source)
    const paragraphId = parsed.model.stories[0]?.paragraphs[0]?.id ?? ''
    comments = [
      commentOn(
        { paragraphId, startOffset: 3, endOffset: 16 },
        'Check this wording',
      ),
    ]
    await mount()
    await waitFor(() =>
      expect(panel().getByRole('button', { name: 'All 3' })).toBeTruthy(),
    )
    expect(panel().getByRole('button', { name: 'Changes 2' })).toBeTruthy()
    expect(panel().getByRole('button', { name: 'Comments 1' })).toBeTruthy()
    expect(
      document.querySelector('.scribo-status-item--changes')?.textContent,
    ).toBe('2 tracked changes')
    expect(
      document.querySelector('.scribo-status-item--comments')?.textContent,
    ).toBe('1 comment')

    fireEvent.click(panel().getByRole('button', { name: 'Changes 2' }))
    expect(panel().getAllByRole('listitem')).toHaveLength(2)
    fireEvent.click(panel().getByRole('button', { name: 'Comments 1' }))
    expect(panel().getAllByRole('listitem')).toHaveLength(1)
    fireEvent.click(panel().getByRole('button', { name: 'All 3' }))

    fireEvent.click(
      within(cardFor('Replaced text in clause 2')).getByRole('button', {
        name: 'Show this change',
      }),
    )
    fireEvent.click(
      within(cardFor('Replaced text in clause 2')).getByRole('button', {
        name: 'Accept',
      }),
    )
    await waitFor(() =>
      expect(panel().getByRole('button', { name: 'All 2' })).toBeTruthy(),
    )
    expect(panel().getByRole('button', { name: 'Changes 1' })).toBeTruthy()
    expect(panel().getByRole('button', { name: 'Comments 1' })).toBeTruthy()
    expect(
      document.querySelector('.scribo-status-item--changes')?.textContent,
    ).toBe('1 tracked change')
    expect(
      document.querySelector('.scribo-status-item--comments')?.textContent,
    ).toBe('1 comment')
  }, 20_000)
})

describe('accepting and rejecting tracked changes', () => {
  it('decides by keyboard only once a change has been chosen in the panel', async () => {
    await mount()
    const region = screen.getByRole('complementary', {
      name: 'Changes and comments',
    })
    fireEvent.keyDown(region, { key: 'a' })
    expect(posts).toHaveLength(0)
    fireEvent.click(
      within(panel().getAllByRole('listitem')[0]!).getByRole('button', {
        name: 'Show this change',
      }),
    )
    fireEvent.keyDown(region, { key: 'a' })
    await panel().findByText('Decision saved as a new version.')
    expect(posts).toHaveLength(1)
  }, 20_000)

  it('blocks decisions until unsaved edits are saved, and keeps those edits', async () => {
    await mount()
    fireEvent.change(field(), { target: { value: 'First, edited.' } })
    fireEvent.click(
      within(panel().getAllByRole('listitem')[0]!).getByRole('button', {
        name: 'Show this change',
      }),
    )
    const accept = panel().getByRole('button', { name: 'Accept' })
    expect(accept.hasAttribute('disabled')).toBe(true)
    expect(accept.title).toBe(
      'Save or discard unsaved edits before deciding changes.',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('v2')
    await waitFor(() =>
      expect(
        panel()
          .getByRole('button', { name: 'Accept' })
          .hasAttribute('disabled'),
      ).toBe(false),
    )
    expect(pageText()).toContain('First, edited.')
  }, 20_000)

  it('leaves the change undecided and says so when the decision is refused', async () => {
    decisionError = new api.ApiError(
      'storage_unavailable',
      'Unavailable',
      503,
      'request',
    )
    await mount()
    const before = panel().getByRole('button', {
      name: 'Changes 2',
    }).textContent
    fireEvent.click(
      within(panel().getAllByRole('listitem')[0]!).getByRole('button', {
        name: 'Show this change',
      }),
    )
    fireEvent.click(
      within(panel().getAllByRole('listitem')[0]!).getByRole('button', {
        name: 'Accept',
      }),
    )
    expect(
      await panel().findByText("Your decision wasn't saved. Try again."),
    ).toBeTruthy()
    expect(panel().getByRole('button', { name: 'Changes 2' }).textContent).toBe(
      before,
    )
    expect(panel().queryByRole('button', { name: 'Undo decision' })).toBeNull()
  }, 20_000)

  it('hides decisions and disables deciding all for read-only users', async () => {
    await mount({ readOnly: true })
    openReviewTab()
    fireEvent.click(
      within(panel().getAllByRole('listitem')[0]!).getByRole('button', {
        name: 'Show this change',
      }),
    )
    expect(panel().queryByRole('button', { name: 'Accept' })).toBeNull()
    expect(panel().queryByRole('button', { name: 'Reject' })).toBeNull()
    expect(toolbarButton('Accept all').disabled).toBe(true)
    expect(toolbarButton('Reject all').disabled).toBe(true)
    expect(toolbarButton('Add comment').disabled).toBe(true)
  }, 20_000)
})

describe('deciding every change', () => {
  it.each(['Accept all', 'Reject all'])(
    '%s sends every change once and one undo restores the document',
    async (name) => {
      await mount()
      openReviewTab()
      const parsed = await parseDocx(source)
      const ids = parsed.model.changes.map((change) => change.id)
      fireEvent.click(toolbarButton(name))
      await panel().findByText('Decision saved as a new version.')
      expect(posts).toHaveLength(1)
      expect(posts[0]).toEqual({
        path: '/api/documents/doc/tracked-changes/decision',
        body: {
          baseVersionId: 'v1',
          action: name === 'Accept all' ? 'accept' : 'reject',
          changeIds: ids,
        },
      })
      fireEvent.click(panel().getByRole('button', { name: 'Undo decision' }))
      await waitFor(() => expect(posts).toHaveLength(2))
      expect(posts[1]).toEqual({
        path: '/api/documents/doc/versions/v1/restore',
        body: { expectedCurrentVersionId: 'v2' },
      })
      expect(await panel().findByText('Replaced text in clause 2')).toBeTruthy()
    },
    20_000,
  )
})

describe('comment deletion', () => {
  it('deletes a permitted thread and shows it under deleted comments', async () => {
    const parsed = await parseDocx(source)
    const paragraphId = parsed.model.stories[0]?.paragraphs[0]?.id ?? ''
    comments = [
      commentOn(
        { paragraphId, startOffset: 3, endOffset: 16 },
        'Check this wording',
      ),
    ]
    await mount()
    fireEvent.click(panel().getByRole('button', { name: 'More actions' }))
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Delete thread' }),
    )
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Delete thread',
      }),
    )
    await waitFor(() =>
      expect(posts.at(-1)?.path).toBe(
        '/api/documents/doc/comments/comment-0/delete',
      ),
    )
    fireEvent.click(panel().getByRole('button', { name: 'Comments 0' }))
    fireEvent.click(panel().getByRole('button', { name: 'Deleted comments' }))
    expect(panel().getByText('Check this wording')).toBeTruthy()
    fireEvent.click(panel().getByRole('button', { name: 'Restore thread' }))
    await waitFor(() =>
      expect(posts.at(-1)?.path).toBe(
        '/api/documents/doc/comments/comment-0/restore',
      ),
    )
  }, 20_000)
})

describe('Show changes', () => {
  it('switches to the final text and back without losing unsaved edits, undo or the stored draft', async () => {
    await mount()
    openReviewTab()
    fireEvent.change(field(), { target: { value: 'First, edited.' } })
    const scope = {
      userId: 'user',
      organisationId: 'org',
      documentId: 'scribo:doc',
      tabId: documentDraftTabId(window.sessionStorage),
    }
    const stored = readDocumentDraft(window.localStorage, scope, 'v1')
    expect(stored.status).toBe('restored')
    expect(
      document.querySelectorAll('[data-inline-change]').length,
    ).toBeGreaterThan(0)

    fireEvent.click(toolbarButton('Show changes'))
    expect(toolbarButton('Show changes').getAttribute('aria-pressed')).toBe(
      'false',
    )
    await waitFor(() => expect(pageText()).toContain('60 days'))
    expect(pageText()).toContain('First, edited.')
    expect(
      paragraphs().some((node) => node.querySelector('[data-inline-change]')),
    ).toBe(false)
    expect(toolbarButton('Add comment').disabled).toBe(true)
    expect(readDocumentDraft(window.localStorage, scope, 'v1')).toEqual(stored)

    fireEvent.click(toolbarButton('Show changes'))
    await waitFor(() =>
      expect(
        paragraphs().some((node) => node.querySelector('[data-inline-change]')),
      ).toBe(true),
    )
    expect(field().value).toBe('First, edited.')
    expect(readDocumentDraft(window.localStorage, scope, 'v1')).toEqual(stored)
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(field().value).toBe('1. First clause.'))
    expect(posts).toHaveLength(0)
  }, 20_000)
})
