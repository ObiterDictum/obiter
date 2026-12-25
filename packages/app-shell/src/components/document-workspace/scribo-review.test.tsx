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
  const runId =
    document.model.stories[0]?.paragraphs
      .flatMap(({ runs }) => runs)
      .find(({ text }) => text.startsWith('Pay'))?.id ?? ''
  applyDocumentEdits(
    document,
    [{ type: 'replace_run_text', runId, text: 'Pay in 60 days.' }],
    reviewer,
  )
  return serialiseDocx(document)
}
const source = await trackedSource('First clause.', 'Pay in 30 days.')

let versions: Uint8Array[] = []
let comments: DocumentComment[] = []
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
  if (init?.method === 'POST')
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
      deletableCommentIds: [],
      deletedComments: [],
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

function Workspace() {
  const [tab, setTab] = useState<DocumentPanelTab | null>(null)
  return (
    <RightSlotPortalProvider onShow={setTab}>
      <ScriboDocxWorkspace
        documentId="doc"
        matterId="matter"
        filename="Synthetic.docx"
      />
      {tab ? <RightSlotOutlet tab={tab} /> : null}
    </RightSlotPortalProvider>
  )
}

async function mount() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  client.setQueryData(['current-user'], {
    user: { id: 'user', role: 'owner' },
    organisation: { id: 'org' },
  })
  render(
    <QueryClientProvider client={client}>
      <Workspace />
    </QueryClientProvider>,
  )
  await screen.findByRole('group', { name: 'Document review' })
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

function select(from: number, to: number) {
  const input = field()
  input.focus()
  input.setSelectionRange(from, to)
  fireEvent.select(input)
}

const bar = () => within(screen.getByRole('group', { name: 'Document review' }))
const barButton = (name: RegExp | string) => {
  const button = bar().getByRole('button', { name })
  if (!(button instanceof HTMLButtonElement)) throw new Error('Not a button')
  return button
}
const openReview = () => {
  fireEvent.click(barButton(/^Review changes/))
  return within(
    screen.getByRole('complementary', { name: 'Changes and comments' }),
  )
}
const pageText = () =>
  paragraphs()
    .map((node) => node.textContent)
    .join('\n')

const originalScroll = Element.prototype.scrollIntoView
let scrolled: Element[] = []

beforeEach(() => {
  versions = [source]
  comments = []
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

describe('comments from a selection', () => {
  it('anchors a new comment to the selected words through the comments endpoint', async () => {
    await mount()
    select(0, 5)
    await waitFor(() =>
      expect(barButton('Comment on selection').disabled).toBe(false),
    )
    fireEvent.click(barButton('Comment on selection'))
    const input = await screen.findByLabelText('New comment')
    fireEvent.change(input, { target: { value: 'Check this wording' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add comment' }))
    expect(await screen.findByText('Check this wording')).toBeTruthy()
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
  }, 20_000)

  it('refuses to anchor to words with unsaved edits, whose offsets the server cannot place', async () => {
    await mount()
    fireEvent.change(field(), { target: { value: 'First new clause.' } })
    select(6, 9)
    expect(
      await screen.findByText(
        'Save your edits before commenting on this text.',
      ),
    ).toBeTruthy()
    expect(barButton('Comment on selection').disabled).toBe(true)
  }, 20_000)
})

describe('show in document', () => {
  it('scrolls to a comment and selects its words after earlier words were edited', async () => {
    await mount()
    const id = paragraphIds()[0] ?? ''
    comments = [
      commentOn({ paragraphId: id, startOffset: 6, endOffset: 12 }, 'Which?'),
    ]
    cleanup()
    await mount()
    fireEvent.change(field(), { target: { value: 'The First clause.' } })
    const panel = openReview()
    fireEvent.click(
      await panel.findByRole('button', { name: 'Show this comment' }),
    )
    await waitFor(() =>
      expect(
        scrolled.some((node) => node.getAttribute('data-paragraph-id') === id),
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

  it('scrolls to a tracked change and marks its words', async () => {
    await mount()
    const [change] = (await parseDocx(source)).model.changes
    if (!change) throw new Error('Missing change')
    const [first] = openReview().getAllByRole('button', {
      name: 'Show this change',
    })
    if (!first) throw new Error('Missing change row')
    fireEvent.click(first)
    await waitFor(() =>
      expect(
        scrolled.some(
          (node) => node.getAttribute('data-inline-change') === change.id,
        ),
      ).toBe(true),
    )
    expect(
      [...document.querySelectorAll('style')].some((node) =>
        node.textContent?.includes('[data-inline-change='),
      ),
    ).toBe(true)
  }, 20_000)
})

describe('accepting and rejecting tracked changes', () => {
  it.each(['Accept', 'Reject'])(
    '%s decides one change against the loaded version, and undo restores that version',
    async (name) => {
      await mount()
      const { changes } = (await parseDocx(source)).model
      const total = changes.length
      const [button] = openReview().getAllByRole('button', { name })
      if (!button) throw new Error('Missing decision')
      fireEvent.click(button)
      await screen.findByText('Decision saved as a new version.')
      expect(posts[0]).toEqual({
        path: '/api/documents/doc/tracked-changes/decision',
        body: {
          baseVersionId: 'v1',
          action: name.toLowerCase(),
          changeIds: [changes[0]?.id],
        },
      })
      expect(barButton(`Review changes (${String(total - 1)})`)).toBeTruthy()
      expect(screen.getByText('All changes saved')).toBeTruthy()

      fireEvent.click(screen.getByRole('button', { name: 'Undo decision' }))
      await waitFor(() =>
        expect(barButton(`Review changes (${String(total)})`)).toBeTruthy(),
      )
      expect(posts[1]).toEqual({
        path: '/api/documents/doc/versions/v1/restore',
        body: { expectedCurrentVersionId: 'v2' },
      })
      expect(screen.queryByText('Undo decision')).toBeNull()
    },
    20_000,
  )

  it('decides by keyboard only once a change has been chosen in the panel', async () => {
    versions = [await trackedSource('Pay in 30 days.', 'Last clause.')]
    await mount()
    const panel = openReview()
    const region = screen.getByRole('complementary', {
      name: 'Changes and comments',
    })
    select(0, 5)
    fireEvent.keyDown(region, { key: 'a' })
    expect(posts).toHaveLength(0)
    const [first] = panel.getAllByRole('button', { name: 'Show this change' })
    if (!first) throw new Error('Missing change row')
    fireEvent.click(first)
    fireEvent.keyDown(region, { key: 'a' })
    await screen.findByText('Decision saved as a new version.')
    expect(posts).toHaveLength(1)
  }, 20_000)

  it('blocks decisions until unsaved edits are saved, and keeps those edits', async () => {
    await mount()
    fireEvent.change(field(), { target: { value: 'First, edited.' } })
    const panel = openReview()
    expect(
      await screen.findByText(
        'Save or discard unsaved edits before deciding changes.',
      ),
    ).toBeTruthy()
    const [accept] = panel.getAllByRole('button', { name: 'Accept' })
    expect(accept?.hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('v2')
    await waitFor(() =>
      expect(
        panel
          .getAllByRole('button', { name: 'Accept' })[0]
          ?.hasAttribute('disabled'),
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
    const panel = openReview()
    const before = barButton(/^Review changes/).textContent
    const [accept] = panel.getAllByRole('button', { name: 'Accept' })
    if (!accept) throw new Error('Missing decision')
    fireEvent.click(accept)
    expect(
      await panel.findByText("Your decision wasn't saved. Try again."),
    ).toBeTruthy()
    expect(barButton(/^Review changes/).textContent).toBe(before)
    expect(screen.queryByText('Undo decision')).toBeNull()
  }, 20_000)
})

describe('Show changes', () => {
  it('switches to the final text and back without losing unsaved edits, undo or the stored draft', async () => {
    await mount()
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

    fireEvent.click(barButton('Show changes'))
    expect(barButton('Show changes').getAttribute('aria-pressed')).toBe('false')
    await waitFor(() => expect(pageText()).toContain('Pay in 60 days.'))
    expect(pageText()).toContain('First, edited.')
    expect(
      paragraphs().some((node) => node.querySelector('[data-inline-change]')),
    ).toBe(false)
    expect(barButton('Comment on selection').disabled).toBe(true)
    expect(readDocumentDraft(window.localStorage, scope, 'v1')).toEqual(stored)

    fireEvent.click(barButton('Show changes'))
    await waitFor(() =>
      expect(
        paragraphs().some((node) => node.querySelector('[data-inline-change]')),
      ).toBe(true),
    )
    expect(field().value).toBe('First, edited.')
    expect(readDocumentDraft(window.localStorage, scope, 'v1')).toEqual(stored)
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(field().value).toBe('First clause.'))
    expect(posts).toHaveLength(0)
  }, 20_000)
})
