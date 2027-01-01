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
  type DocumentChangeWire,
  type DocumentComment,
  type DocumentCommentReply,
  type DocumentModelWire,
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
let reportsUndecided = false
let extraChanges: DocumentChangeWire[] = []
let orphanedReplies: DocumentCommentReply[] = []
let modelTransform:
  ((model: DocumentModelWire) => DocumentModelWire) | undefined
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
  if (path.includes('/model')) {
    const parsed = (await parseDocx(current)).model
    const model = modelTransform ? modelTransform(parsed) : parsed
    return {
      ...saved(),
      model: { ...model, changes: [...model.changes, ...extraChanges] },
    }
  }
  if (path.includes('/tracked-changes/decision')) {
    if (decisionError) throw decisionError
    const request = documentTrackedChangeDecisionRequestSchema.parse(
      posts.at(-1)?.body,
    )
    const document = await parseDocx(current)
    decideTrackedChanges(document, request.changeIds, request.action)
    versions.push(await serialiseDocx(document))
    return reportsUndecided
      ? { ...saved(), undecidedIds: document.model.changes.map(({ id }) => id) }
      : saved()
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
      orphanedReplies,
      deletableCommentIds: [
        ...orphanedReplies.map((reply) => reply.id),
        ...comments.flatMap((comment) => [
          comment.id,
          ...comment.replies
            .filter((reply) => !reply.imported)
            .map((reply) => reply.id),
        ]),
      ],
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
    .find(
      (entry) =>
        entry.textContent?.includes(text) ||
        entry
          .querySelector('button')
          ?.getAttribute('aria-label')
          ?.includes(text),
    )
  if (!item) throw new Error(`No card for ${text}`)
  return item
}
function selectCard(text: string) {
  const card = cardFor(text)
  const button = within(card).getAllByRole('button')[0]
  if (!button) throw new Error(`No card button for ${text}`)
  fireEvent.click(button)
  return card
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
  reportsUndecided = false
  extraChanges = []
  orphanedReplies = []
  modelTransform = undefined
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
    selectCard('Check this wording')
    fireEvent.click(panel().getByRole('button', { name: 'Reply' }))
    const reply = await panel().findByLabelText('Reply')
    fireEvent.change(reply, { target: { value: 'Second voice' } })
    fireEvent.click(panel().getByRole('button', { name: 'Reply' }))
    expect(await panel().findByText('Second voice')).toBeTruthy()
    expect(posts.at(-1)?.path).toBe(
      '/api/documents/doc/comments/comment-0/replies',
    )
    fireEvent.click(panel().getByRole('button', { name: 'Resolve' }))
    await waitFor(() => expect(panel().getByText(/Resolved/u)).toBeTruthy())
    expect(panel().getByRole('button', { name: 'Reopen' })).toBeTruthy()
  }, 20_000)
})

describe('show in document', () => {
  it('scrolls to a comment and marks it active after earlier words were edited', async () => {
    const parsed = await parseDocx(source)
    const paragraphId = parsed.model.stories[0]?.paragraphs[0]?.id ?? ''
    comments = [
      commentOn({ paragraphId, startOffset: 9, endOffset: 15 }, 'Which?'),
    ]
    await mount()
    fireEvent.change(field(), { target: { value: 'The 1. First clause.' } })
    selectCard('Which?')
    await waitFor(() =>
      expect(
        scrolled.some(
          (node) => node.getAttribute('data-paragraph-id') === paragraphId,
        ),
      ).toBe(true),
    )
    expect(cardFor('Which?').getAttribute('aria-current')).toBe('true')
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
    const card = selectCard('Replaced text in clause 2')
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
    expect(card.getAttribute('aria-current')).toBe('true')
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
        cardFor('Replaced text in clause 2').getAttribute('aria-current'),
      ).toBe('true'),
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
      expect(panel().getAllByRole('listitem').length).toBe(2)
      selectCard('Replaced text in clause 2')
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
      await waitFor(() =>
        expect(cardFor('Replaced text in clause 2')).toBeTruthy(),
      )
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
    ).toBe('2 changes')
    expect(
      document.querySelector('.scribo-status-item--comments')?.textContent,
    ).toBe('1 comment')

    fireEvent.click(panel().getByRole('button', { name: 'Changes 2' }))
    expect(panel().getAllByRole('listitem')).toHaveLength(2)
    fireEvent.click(panel().getByRole('button', { name: 'Comments 1' }))
    expect(panel().getAllByRole('listitem')).toHaveLength(1)
    fireEvent.click(panel().getByRole('button', { name: 'All 3' }))

    selectCard('Replaced text in clause 2')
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
    ).toBe('1 change')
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
    selectCard('Replaced text in clause 2')
    fireEvent.keyDown(region, { key: 'a' })
    await panel().findByText('Decision saved as a new version.')
    expect(posts).toHaveLength(1)
  }, 20_000)

  it('blocks decisions until unsaved edits are saved, and keeps those edits', async () => {
    await mount()
    fireEvent.change(field(), { target: { value: 'First, edited.' } })
    selectCard('Replaced text in clause 2')
    const accept = panel().getByRole('button', { name: 'Accept' })
    expect(accept.hasAttribute('disabled')).toBe(true)
    expect(accept.title).toBe(
      'Save or discard unsaved edits before deciding changes.',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved · v2')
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
    selectCard('Replaced text in clause 2')
    fireEvent.click(
      within(cardFor('Replaced text in clause 2')).getByRole('button', {
        name: 'Accept',
      }),
    )
    expect(
      await panel().findByText(
        "We couldn't confirm whether the decision was saved. Reload before deciding again.",
      ),
    ).toBeTruthy()
    expect(panel().getByRole('button', { name: 'Changes 2' }).textContent).toBe(
      before,
    )
    expect(panel().queryByRole('button', { name: 'Undo decision' })).toBeNull()
  }, 20_000)

  it('hides decisions and disables deciding all for read-only users', async () => {
    await mount({ readOnly: true })
    openReviewTab()
    selectCard('Replaced text in clause 2')
    expect(panel().queryByRole('button', { name: 'Accept' })).toBeNull()
    expect(panel().queryByRole('button', { name: 'Reject' })).toBeNull()
    expect(toolbarButton('Accept all').disabled).toBe(true)
    expect(toolbarButton('Reject all').disabled).toBe(true)
    expect(toolbarButton('Add comment').disabled).toBe(true)
  }, 20_000)

  it('leaves a read-only copy with no field to type, paste or drop text into', async () => {
    await mount({ readOnly: true })
    expect(
      document
        .querySelector('[data-document-desk]')
        ?.querySelectorAll('textarea').length,
    ).toBe(0)
    const paragraph = paragraphs()[0]
    if (!paragraph) throw new Error('The document has no paragraph to aim at')
    fireEvent.paste(paragraph, {
      clipboardData: { getData: () => 'pasted text' },
    })
    fireEvent.drop(paragraph, {
      dataTransfer: { getData: () => 'dropped text' },
    })
    fireEvent.keyDown(paragraph, { key: 'a' })
    expect(posts).toHaveLength(0)
    expect(paragraph.textContent).not.toContain('pasted text')
    expect(paragraph.textContent).not.toContain('dropped text')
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
      fireEvent.click(
        within(await screen.findByRole('dialog')).getByRole('button', {
          name,
        }),
      )
      await panel().findByText('Decision saved as a new version.')
      expect(posts).toHaveLength(1)
      expect(posts[0]).toEqual({
        path: '/api/documents/doc/tracked-changes/decision?everything=true',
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
      await waitFor(() =>
        expect(cardFor('Replaced text in clause 2')).toBeTruthy(),
      )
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
    selectCard('Check this wording')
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

async function singleEdit(initial: string, from: string, to: string) {
  const document = await parseDocx(
    await createSyntheticDocx([{ text: initial, paraId: '00000001' }]),
  )
  const run = document.model.stories[0]?.paragraphs[0]?.runs[0]
  if (!run) throw new Error('Missing run')
  applyDocumentEdits(
    document,
    [
      {
        type: 'replace_run_text',
        runId: run.id,
        text: initial.replace(from, to),
      },
    ],
    reviewer,
  )
  return serialiseDocx(document)
}

describe('compact cards and accessible names', () => {
  it('shows just the change before selection and opens the sentence with actions after selection', async () => {
    await mount()
    expect(
      screen
        .getByRole('complementary', { name: 'Changes and comments' })
        .style.getPropertyValue('--srp-panel-width'),
    ).toBe('288px')
    const card = cardFor('Replaced text in clause 2')
    expect(card.textContent).not.toContain('The Client shall pay')
    expect(card.textContent).toContain('30')
    expect(card.textContent).toContain('60')
    const button = card.querySelector('button')
    expect(button?.getAttribute('aria-label')).toContain('Sam Example')
    expect(button?.getAttribute('aria-label')).toContain('Replaced text')
    expect(button?.getAttribute('aria-label')).toContain('30')
    expect(button?.getAttribute('aria-label')).toContain('60')
    expect(panel().queryByRole('button', { name: 'Accept' })).toBeNull()
    selectCard('Replaced text in clause 2')
    expect(cardFor('Replaced text in clause 2').textContent).toContain(
      'The Client shall pay',
    )
    expect(panel().getByRole('button', { name: 'Accept' })).toBeTruthy()
  }, 20_000)

  it('keeps document spacing around an edited word with no stray gap', async () => {
    versions = [await singleEdit('1. Send by writing.', 'writing', 'email')]
    await mount()
    selectCard('Replaced text in clause 1')
    const card = cardFor('Replaced text in clause 1')
    expect(card.textContent).toContain('email.')
    expect(card.textContent).not.toContain('email .')
    expect(card.textContent).toContain('Send by writing.email.')
  }, 20_000)

  it('shortens unselected comments and puts actions after the whole conversation', async () => {
    const parsed = await parseDocx(source)
    const paragraphId = parsed.model.stories[0]?.paragraphs[0]?.id ?? ''
    const long =
      'Should this wording match the main contract and the schedule attached to it?'
    comments = [
      {
        ...commentOn({ paragraphId, startOffset: 3, endOffset: 16 }, long),
        replies: [
          {
            imported: false,
            id: 'reply-1',
            body: 'First reply',
            author: { id: 'other', name: 'Sam Example' },
            createdAt: '2026-01-02T00:00:00Z',
          },
          {
            imported: false,
            id: 'reply-2',
            body: 'Second reply',
            author: { id: 'other', name: 'Sam Example' },
            createdAt: '2026-01-03T00:00:00Z',
          },
        ],
      },
    ]
    await mount()
    const compact = cardFor('Should this wording')
    expect(
      within(compact)
        .getByRole('button', { name: /^Comment by Alex Example: Should this/u })
        .getAttribute('aria-label'),
    ).toContain('Comment by Alex Example:')
    expect(compact.textContent).toContain('2 replies')
    expect(compact.textContent?.length ?? 0).toBeLessThan(long.length + 120)
    expect(compact.textContent).not.toContain('Second reply')
    expect(within(compact).queryByRole('button', { name: 'Reply' })).toBeNull()
    selectCard('Should this wording')
    const active = cardFor('Should this wording')
    expect(active.textContent).toContain('Second reply')
    const replies = active.querySelector('ul')
    const actions = active.querySelector('.srp-actions')
    if (!replies || !actions) throw new Error('Missing replies or actions')
    expect(
      replies.compareDocumentPosition(actions) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  }, 20_000)
})

describe('review controls', () => {
  it('asks before Accept all, reports the numbers and excludes undecidable changes under a filter', async () => {
    const parsed = await parseDocx(source)
    const paragraphId = parsed.model.stories[0]?.paragraphs[0]?.id
    extraChanges = [
      {
        id: 'undecidable-1',
        kind: 'move',
        elementName: 'moveFrom',
        direction: 'from',
        storyPartName: 'word/document.xml',
        paragraphId,
        inlinePosition: null,
        text: 'Moved words',
        author: 'Sam Example',
        undecidable: 'unsupported-move',
      },
    ]
    await mount()
    fireEvent.click(panel().getByRole('button', { name: /Comments/u }))
    expect(panel().queryAllByRole('listitem')).toHaveLength(0)
    fireEvent.click(toolbarButton('Accept all'))
    const dialog = await screen.findByRole('dialog')
    expect(dialog.textContent).toContain('changes will be accepted')
    expect(dialog.textContent).toContain(
      '1 change cannot be decided here and will stay listed and unchanged.',
    )
    expect(posts).toHaveLength(0)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Accept all' }))
    await waitFor(() => expect(posts).toHaveLength(1))
    const request = documentTrackedChangeDecisionRequestSchema.parse(
      posts[0]?.body,
    )
    expect(request.changeIds).not.toContain('undecidable-1')
    expect(request.changeIds.length).toBe(parsed.model.changes.length)
  }, 20_000)

  it('shows orphaned replies and asks before deleting one', async () => {
    orphanedReplies = [
      {
        imported: false,
        id: 'orphan-1',
        body: 'Reply whose thread is gone',
        author: { id: 'user', name: 'Alex Example' },
        createdAt: '2026-01-03T00:00:00Z',
      },
    ]
    await mount()
    expect(panel().getByText('Reply whose thread is gone')).toBeTruthy()
    fireEvent.click(panel().getByRole('button', { name: 'Delete reply' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog.textContent).toContain('Delete reply?')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(posts.some((post) => post.path.includes('/delete'))).toBe(false)
    fireEvent.click(panel().getByRole('button', { name: 'Delete reply' }))
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'Delete reply',
      }),
    )
    await waitFor(() =>
      expect(posts.some((post) => post.path.endsWith('/orphan-1/delete'))).toBe(
        true,
      ),
    )
  }, 20_000)

  it('says when a comment anchor no longer resolves and does not quote words', async () => {
    const parsed = await parseDocx(source)
    const paragraphId = parsed.model.stories[0]?.paragraphs[0]?.id ?? ''
    comments = [
      {
        ...commentOn({ paragraphId, startOffset: 3, endOffset: 9 }, 'Lost?'),
        anchorResolved: false,
      },
    ]
    await mount()
    const card = cardFor('Lost?')
    expect(card.textContent).toContain('anchor no longer resolves')
    expect(card.textContent).not.toContain('On “')
  }, 20_000)

  it('warns when hiding changes still leaves deleted content visible', async () => {
    modelTransform = (model) => ({
      ...model,
      stories: model.stories.map((story, index) =>
        index === 0
          ? {
              ...story,
              preservedXmlFragments: [
                ...story.preservedXmlFragments,
                '<w:tr><w:trPr><w:del w:id="1"/></w:trPr></w:tr>',
              ],
            }
          : story,
      ),
    })
    await mount()
    openReviewTab()
    fireEvent.click(toolbarButton('Show changes'))
    expect(
      await screen.findByText(
        'Some deleted content is still shown because its change cannot be hidden here.',
      ),
    ).toBeTruthy()
  }, 20_000)

  it('resizes the panel with the keyboard and remembers its width', async () => {
    window.localStorage.setItem('obiter.reviewPanel.width', '320')
    await mount()
    const separator = panel().getByRole('separator', {
      name: 'Resize changes and comments panel',
    })
    const aside = screen.getByRole('complementary', {
      name: 'Changes and comments',
    })
    expect(aside.style.getPropertyValue('--srp-panel-width')).toBe('320px')
    expect(separator.getAttribute('aria-valuenow')).toBe('320')
    fireEvent.keyDown(separator, { key: 'ArrowLeft' })
    expect(aside.style.getPropertyValue('--srp-panel-width')).toBe('336px')
    expect(window.localStorage.getItem('obiter.reviewPanel.width')).toBe('336')
    fireEvent.keyDown(separator, { key: 'Home' })
    expect(aside.style.getPropertyValue('--srp-panel-width')).toBe('240px')
    fireEvent.keyDown(separator, { key: 'End' })
    expect(aside.style.getPropertyValue('--srp-panel-width')).toBe('460px')
    fireEvent.keyDown(separator, { key: 'ArrowRight' })
    expect(aside.style.getPropertyValue('--srp-panel-width')).toBe('444px')
    const layout = aside.parentElement
    if (!layout) throw new Error('Missing layout')
    layout.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        right: 1000,
        bottom: 700,
        width: 1000,
        height: 700,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect
    Object.assign(separator, {
      setPointerCapture: () => undefined,
      hasPointerCapture: () => true,
    })
    fireEvent.pointerDown(separator, { pointerId: 1, clientX: 1000 })
    fireEvent.pointerMove(separator, { pointerId: 1, clientX: 700 })
    expect(aside.style.getPropertyValue('--srp-panel-width')).toBe('300px')
    expect(window.localStorage.getItem('obiter.reviewPanel.width')).toBe('300')
  }, 20_000)
})

describe('empty and long content', () => {
  it('says there is nothing to review when a document has no changes or comments', async () => {
    versions = [
      await createSyntheticDocx([{ text: '1. Plain clause.', paraId: 'p1' }]),
    ]
    await mount()
    expect(panel().getByText('Nothing to review')).toBeTruthy()
  }, 20_000)

  it('keeps a long author name and long comment compact until selected', async () => {
    const parsed = await parseDocx(source)
    const paragraphId = parsed.model.stories[0]?.paragraphs[0]?.id ?? ''
    comments = [
      {
        ...commentOn({ paragraphId, startOffset: 3, endOffset: 16 }, 'short'),
        author: {
          id: 'user',
          name: 'Alexandra-Cassandra Montgomery-Fitzwilliam the Third of Longford',
        },
        body: 'A very long comment body that keeps going across a compact two line preview so the panel does not grow taller than the surrounding rows or push the decision buttons away from the document list it sits beside.',
      },
    ]
    await mount()
    const card = cardFor('Alexandra-Cassandra')
    expect(card.textContent).toContain('Alexandra-Cassandra')
    expect(card.querySelector('.srp-compact')).not.toBeNull()
    expect(card.textContent?.length ?? 0).toBeLessThan(250)
  }, 20_000)
})

describe('many changes', () => {
  it('lists many changes in one scrollable panel without losing their order', async () => {
    const parsed = await parseDocx(source)
    const paragraphId = parsed.model.stories[0]?.paragraphs[0]?.id
    extraChanges = Array.from({ length: 30 }, (_, index) => ({
      id: `many-${String(index)}`,
      kind: 'insert' as const,
      elementName: 'ins' as const,
      storyPartName: 'word/document.xml',
      paragraphId,
      inlinePosition: { beforeRunId: null },
      text: ` extra ${String(index)}`,
      author: 'Sam Example',
      date: '2026-01-03T00:00:00.000Z',
    }))
    await mount()
    expect(panel().getAllByRole('listitem').length).toBeGreaterThanOrEqual(30)
    expect(panel().getByRole('button', { name: 'All 32' })).toBeTruthy()
  }, 20_000)
})

describe('focus after decisions', () => {
  it('moves focus to the next card after a keyboard accept and never types into the text', async () => {
    await mount()
    const first = selectCard('Replaced text in clause 2')
    const firstButton = within(first).getAllByRole('button')[0]!
    firstButton.focus()
    fireEvent.keyDown(firstButton, { key: 'a' })
    await waitFor(() => expect(posts).toHaveLength(1))
    await waitFor(
      () => {
        const next = panel().getAllByRole('listitem')[0]
        expect(next).toBeTruthy()
        expect(document.activeElement).toBe(
          within(next!).getAllByRole('button')[0],
        )
      },
      { timeout: 5000 },
    )
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'a' })
    await waitFor(() => expect(posts).toHaveLength(2))
    expect(posts[1]?.body).toMatchObject({ action: 'accept' })
    expect(screen.queryByText('Unsaved changes')).toBeNull()
  }, 20_000)

  it('moves focus to the next card after clicking Accept', async () => {
    await mount()
    selectCard('Replaced text in clause 2')
    const accept = panel().getByRole('button', { name: 'Accept' })
    accept.focus()
    fireEvent.click(accept)
    await waitFor(() => expect(posts).toHaveLength(1))
    await waitFor(
      () => {
        const next = panel().getAllByRole('listitem')[0]
        expect(next).toBeTruthy()
        expect(document.activeElement).toBe(
          within(next!).getAllByRole('button')[0],
        )
      },
      { timeout: 5000 },
    )
  }, 20_000)
})

describe('reopening the panel', () => {
  it('opens on the matching filter from the status-bar counts', async () => {
    const parsed = await parseDocx(source)
    const paragraphId = parsed.model.stories[0]?.paragraphs[0]?.id ?? ''
    comments = [
      commentOn({ paragraphId, startOffset: 3, endOffset: 16 }, 'Check this'),
    ]
    await mount()
    await screen.findByRole('button', { name: '1 comment' })
    for (const [count, filter] of [
      ['1 comment', 'Comments 1'],
      ['2 changes', 'Changes 2'],
    ] as const) {
      fireEvent.click(
        panel().getByRole('button', { name: 'Close Changes and comments' }),
      )
      expect(
        screen.queryByRole('complementary', { name: 'Changes and comments' }),
      ).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: count }))
      expect(
        panel()
          .getByRole('button', { name: filter })
          .getAttribute('aria-pressed'),
      ).toBe('true')
    }
  }, 20_000)

  it('shows a new comment after opening on changes', async () => {
    await mount()
    fireEvent.click(await screen.findByRole('button', { name: '2 changes' }))
    openReviewTab()
    select(0, 5)
    await waitFor(() =>
      expect(toolbarButton('Add comment').disabled).toBe(false),
    )
    fireEvent.click(toolbarButton('Add comment'))
    fireEvent.change(await panel().findByLabelText('New comment'), {
      target: { value: 'Check this wording' },
    })
    fireEvent.click(panel().getByRole('button', { name: 'Post comment' }))
    expect(await panel().findByText('Check this wording')).toBeTruthy()
  }, 20_000)
})

describe('what a decision leaves pending', () => {
  const closePanel = () =>
    fireEvent.click(
      panel().getByRole('button', { name: 'Close Changes and comments' }),
    )

  it('says when a decision reveals a change, in the panel or above the document when it is closed', async () => {
    reportsUndecided = true
    await mount()
    selectCard('Replaced text in clause 2')
    fireEvent.click(panel().getByRole('button', { name: 'Accept' }))
    expect(
      await panel().findByText('1 new change needs a decision.'),
    ).toBeTruthy()
    closePanel()
    expect(screen.getAllByText('1 new change needs a decision.')).toHaveLength(
      1,
    )
  }, 20_000)

  it('gives a refusal and another message a line each above the document', async () => {
    decisionError = new api.ApiError(
      'validation_failed',
      'The tracked change request is invalid.',
      400,
      'request',
      undefined,
      'undecided-table-row',
    )
    extraChanges = [
      {
        id: 'row',
        kind: 'insert',
        elementName: 'ins',
        storyPartName: 'word/document.xml',
        inlinePosition: null,
        text: '',
        author: 'Carol Example',
      },
    ]
    modelTransform = (model) => ({
      ...model,
      changeSubjects: [
        { changeId: 'row', subject: 'table-row', text: 'Fee schedule' },
      ],
    })
    await mount()
    selectCard('Table row added')
    fireEvent.click(panel().getByRole('button', { name: 'Accept' }))
    const refusal = 'Decide the table row after this paragraph first.'
    const place = 'This change has no editable text location to show.'
    expect(await panel().findByText(refusal)).toBeTruthy()
    expect(panel().getByText(place)).toBeTruthy()
    closePanel()
    expect(screen.getByText(refusal)).toBeTruthy()
    expect(screen.getByText(place)).toBeTruthy()
  }, 20_000)

  it('offers only the decision the document allows and leaves the change out of Accept all', async () => {
    const parsed = await parseDocx(source)
    const [refused] = parsed.model.changes
    if (!refused) throw new Error('Missing change')
    modelTransform = (model) => ({
      ...model,
      undecidableChanges: [
        {
          changeId: refused.id,
          storyPartName: refused.storyPartName,
          elementName: refused.elementName,
          reason: 'section-break',
          decision: 'accept',
        },
      ],
    })
    await mount()
    openReviewTab()
    selectCard('Replaced text in clause 2')
    expect(panel().getByRole('button', { name: 'Accept' })).toHaveProperty(
      'disabled',
      true,
    )
    expect(panel().getByRole('button', { name: 'Reject' })).toHaveProperty(
      'disabled',
      false,
    )
    expect(panel().getByRole('note').textContent).toBe(
      'This can only be accepted in Word.',
    )
    fireEvent.click(toolbarButton('Accept all'))
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'Accept all',
      }),
    )
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]?.body).toMatchObject({
      changeIds: parsed.model.changes
        .map(({ id }) => id)
        .filter((id) => id !== refused.id),
    })
  }, 20_000)

  it('lists changes only Word can decide instead of claiming there is nothing to review', async () => {
    modelTransform = (model) => ({
      ...model,
      changes: [],
      undecidableChanges: [
        {
          storyPartName: 'word/document.xml',
          elementName: 'cellIns',
          reason: 'table-cell',
          author: 'Dave Example',
        },
      ],
    })
    await mount()
    const left = panel().getByRole('list', {
      name: 'Changes to decide in Word',
    })
    expect(left.textContent).toContain('Table cells')
    expect(left.textContent).toContain('Dave Example')
    expect(panel().queryByText('Nothing to review')).toBeNull()
    openReviewTab()
    expect(toolbarButton('Accept all').title).toBe(
      'The changes left can only be decided in Word.',
    )
  }, 20_000)
})
