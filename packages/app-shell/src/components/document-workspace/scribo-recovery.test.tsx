import '@obiter/test-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it, mock } from 'bun:test'
import { createSyntheticDocx, parseDocx } from '@scribo/ooxml'
import {
  documentEditRequestSchema,
  type DocumentModelResponse,
} from '@obiter/contracts'
import {
  documentDraftTabId,
  readDocumentDraft,
  writeDocumentDraft,
} from '../../document-draft-store'
import { emptyDraftState } from '../../document-draft-state'

const api = { ...(await import('../../api')) }
const { model } = await parseDocx(
  await createSyntheticDocx([
    { text: 'Original', paraId: '00000001' },
    { text: 'Second', paraId: '00000002' },
  ]),
)
const original = { documentId: 'doc', versionId: 'v1', versionNumber: 1, model }
const run = model.stories[0]?.paragraphs[0]?.runs[0]?.id ?? ''
let latest: DocumentModelResponse = original
const saves: string[] = []
let earlierRefused = false
mock.module('../../api', () => ({
  ...api,
  apiFetch: (path: string, init?: RequestInit) => {
    if (path.endsWith('/edit')) {
      saves.push(String(init?.body))
      if (saves.length === 1 && Array.isArray(JSON.parse(saves[0] ?? '')))
        throw new api.ApiError(
          'storage_unavailable',
          'Unavailable',
          503,
          'request',
        )
      if (saves.length === 1)
        throw new api.ApiError('conflict_detected', 'Conflict', 409, 'request')
      return { versionNumber: 3, versionId: 'v3', documentId: 'doc' }
    }
    if (earlierRefused && path.includes('versionId=v1'))
      throw new api.ApiError(
        'document_not_found',
        'Document not found.',
        404,
        'request',
      )
    if (path.includes('/model'))
      return path.includes('versionId=v1') ? original : latest
    if (path.endsWith('/comments'))
      return { comments: [], importedComments: [] }
    throw new Error('Unexpected request ' + path)
  },
}))
const { ScriboDocxWorkspace } = await import('./scribo-docx-workspace')

function mount() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  client.setQueryData(['current-user'], {
    user: { id: 'user' },
    organisation: { id: 'org' },
  })
  render(
    <QueryClientProvider client={client}>
      <ScriboDocxWorkspace
        documentId="doc"
        matterId="matter"
        filename="Synthetic.docx"
      />
    </QueryClientProvider>,
  )
}
afterEach(() => {
  cleanup()
  window.localStorage.clear()
  window.sessionStorage.clear()
  latest = original
  earlierRefused = false
  saves.length = 0
})
describe('embedded Scribo preview', () => {
  it('restores a draft, blocks stale retry and saves only explicitly reapplied edits against the newer version', async () => {
    writeDocumentDraft(
      window.localStorage,
      {
        userId: 'user',
        organisationId: 'org',
        documentId: 'scribo:doc',
        tabId: documentDraftTabId(window.sessionStorage),
      },
      {
        baseVersionId: 'v1',
        state: { ...emptyDraftState(), drafts: { [run]: 'My revision' } },
        held: [],
      },
    )
    mount()
    const save = () =>
      fireEvent.keyDown(screen.getByText('My revision', { selector: 'span' }), {
        key: 's',
        ctrlKey: true,
      })
    await screen.findByText('My revision', { selector: 'span' })
    save()
    const load = await screen.findByText('Load newer version')
    save()
    expect(saves).toHaveLength(1)
    const newer = structuredClone(model)
    const second = newer.stories[0]?.paragraphs[1]?.runs[0]
    if (!second) throw new Error('Missing second paragraph')
    second.text = 'Their revision'
    latest = { ...original, model: newer, versionNumber: 2, versionId: 'v2' }
    fireEvent.click(load)
    fireEvent.click(await screen.findByText('Open newer version to review'))
    await screen.findByText('Their revision', { selector: 'span' })
    fireEvent.click(await screen.findByRole('button', { name: 'Review draft' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Add 1 edit' }))
    await screen.findByText('My revision', { selector: 'span' })
    expect(
      screen.getByText('Their revision', { selector: 'span' }),
    ).toBeTruthy()
    expect(saves).toHaveLength(1)
    save()
    await waitFor(() => expect(saves).toHaveLength(2))
    expect(JSON.parse(saves[1] ?? '')).toEqual({
      baseVersionId: 'v2',
      operations: [
        { type: 'replace_run_text', runId: run, text: 'My revision' },
      ],
    })
  }, 20_000)
  it.each([
    [1, "1 formatting or layout change isn't shown. View the original draft."],
    [
      2,
      "2 formatting or layout changes aren't shown. View the original draft.",
    ],
  ] as const)(
    'keeps a conflicting run and %i formatting edits available for review',
    async (count, message) => {
      const newer = structuredClone(model)
      const first = newer.stories[0]?.paragraphs[0]?.runs[0]
      if (!first) throw new Error('Missing first paragraph')
      first.text = 'Their revision'
      latest = { ...original, model: newer, versionNumber: 2, versionId: 'v2' }
      const state = emptyDraftState()
      state.drafts[run] = 'My revision'
      state.format.emphasis.push({ runId: run, bold: true })
      if (count === 2) state.format.emphasis.push({ runId: run, italic: true })
      writeDocumentDraft(
        window.localStorage,
        {
          userId: 'user',
          organisationId: 'org',
          documentId: 'scribo:doc',
          tabId: documentDraftTabId(window.sessionStorage),
        },
        { baseVersionId: 'v1', state, held: [] },
      )
      mount()
      fireEvent.click(
        await screen.findByRole('button', { name: 'Review draft' }),
      )
      expect(
        await screen.findByText(
          'This paragraph has changed since your draft. Copy this edit by hand.',
        ),
      ).toBeTruthy()
      expect(
        screen.getByText('Nothing to add').closest('button')?.disabled,
      ).toBe(true)
      expect(screen.getByText(message, { exact: false })).toBeTruthy()
      fireEvent.click(screen.getByText('View original draft'))
      await screen.findByText('My revision', { selector: 'span' })
      expect(
        screen.getByText('Their revision', { selector: 'span' }),
      ).toBeTruthy()
      expect(saves).toHaveLength(0)
    },
    20_000,
  )
  it.each(['a newer version is opened', 'the page reloads'])(
    'shows only the text of the draft when %s and the earlier version is refused',
    async (route) => {
      const state = emptyDraftState()
      state.drafts[run] = 'My revision'
      state.inserts.push({
        clientId: 'new',
        afterParagraphId: '00000002',
        text: 'My new paragraph',
      })
      state.deletedParagraphIds.push(model.stories[0]?.paragraphs[1]?.id ?? '')
      writeDocumentDraft(
        window.localStorage,
        {
          userId: 'user',
          organisationId: 'org',
          documentId: 'scribo:doc',
          tabId: documentDraftTabId(window.sessionStorage),
        },
        { baseVersionId: 'v1', state, held: [] },
      )
      const newer = structuredClone(model)
      for (const paragraph of newer.stories[0]?.paragraphs ?? [])
        for (const item of paragraph.runs) item.text = 'Their revision'
      const current = {
        ...original,
        model: newer,
        versionNumber: 2,
        versionId: 'v2',
      }
      if (route === 'the page reloads') latest = current
      mount()
      if (route === 'a newer version is opened') {
        fireEvent.keyDown(
          await screen.findByText('My revision', { selector: 'span' }),
          { key: 's', ctrlKey: true },
        )
        const load = await screen.findByText('Load newer version')
        latest = current
        fireEvent.click(load)
        fireEvent.click(await screen.findByText('Open newer version to review'))
      }
      earlierRefused = true
      fireEvent.click(
        await screen.findByRole('button', { name: 'Review draft' }),
      )
      const text = await screen.findByRole('region', {
        name: 'Text from your draft',
      })
      expect(text.textContent).toBe('My revision\n\nMy new paragraph')
      expect(screen.getByRole('button', { name: 'Copy text' })).toHaveProperty(
        'disabled',
        false,
      )
      expect(screen.getByText('can’t be opened', { exact: false })).toBeTruthy()
    },
    20_000,
  )
  it('summarises appliable and manual-copy edits with an inline diff and paragraph numbers', async () => {
    const newer = structuredClone(model)
    const second = newer.stories[0]?.paragraphs[1]?.runs[0]
    if (!second) throw new Error('Missing second paragraph')
    second.text = 'Second newer'
    latest = { ...original, model: newer, versionNumber: 2, versionId: 'v2' }
    const secondRun = second.id
    const state = emptyDraftState()
    state.drafts[run] = 'Replacement'
    state.drafts[secondRun] = 'Second draft'
    writeDocumentDraft(
      window.localStorage,
      {
        userId: 'user',
        organisationId: 'org',
        documentId: 'scribo:doc',
        tabId: documentDraftTabId(window.sessionStorage),
      },
      { baseVersionId: 'v1', state, held: [] },
    )
    mount()
    expect(
      await screen.findByRole('button', { name: 'Review draft' }),
    ).toBeTruthy()
    expect(screen.queryByText(/^2 edits\./)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Review draft' }))
    expect(
      await screen.findByText(
        '2 edits. 1 can be added to the latest version; 1 needs copying by hand.',
      ),
    ).toBeTruthy()
    expect(screen.getByText('Paragraph 1')).toBeTruthy()
    expect(screen.getByText('Paragraph 2')).toBeTruthy()
    expect(screen.getByText('Original', { selector: 'del' })).toBeTruthy()
    expect(screen.getByText('Replacement', { selector: 'ins' })).toBeTruthy()
    expect(
      screen.getByText(
        'This paragraph has changed since your draft. Copy this edit by hand.',
      ),
    ).toBeTruthy()
    expect(
      screen
        .getByRole('button', { name: 'Add 1 edit' })
        .hasAttribute('disabled'),
    ).toBe(false)
  }, 20_000)
  it.each([
    ['v2', 'Original uno', false],
    ['unconfirmed', 'Original', true],
  ])(
    'never offers to add a draft that went partly with a save (%s)',
    async (id, before, unsure) => {
      latest = { ...original, versionNumber: 2, versionId: 'v2' }
      writeDocumentDraft(
        window.localStorage,
        {
          userId: 'user',
          organisationId: 'org',
          documentId: 'scribo:doc',
          tabId: documentDraftTabId(window.sessionStorage),
        },
        {
          baseVersionId: 'v1',
          state: {
            ...emptyDraftState(),
            drafts: { [run]: 'Original uno dos' },
          },
          held: [
            {
              id,
              label: 'Sent with a save',
              reason: '',
              createdAt: new Date().toISOString(),
              state: {
                ...emptyDraftState(),
                drafts: { [run]: 'Original uno' },
              },
            },
          ],
        },
      )
      mount()
      fireEvent.click(
        await screen.findByRole('button', { name: 'Review draft' }),
      )
      const added = await screen.findByText(
        'Original uno dos'.slice(before.length).trim(),
        { selector: 'ins' },
      )
      expect(added.closest('li')?.textContent).toContain('Original uno dos')
      expect(
        screen.getByText('Nothing to add').closest('button')?.disabled,
      ).toBe(true)
      expect(
        Boolean(screen.queryByText('may already be saved', { exact: false })),
      ).toBe(unsure)
    },
    20_000,
  )
  it('keeps only one parked draft review open at a time', async () => {
    const secondRun = model.stories[0]?.paragraphs[1]?.runs[0]?.id
    if (!secondRun) throw new Error('Missing second run')
    const seed = (draftId: string, runId: string, text: string) => {
      window.localStorage.setItem(
        `obiter.document-draft.1.org.user.scribo:doc.${draftId}`,
        JSON.stringify({
          schemaVersion: 1,
          organisationId: 'org',
          userId: 'user',
          documentId: 'scribo:doc',
          draftId,
          writerId: `tab-${draftId}`,
          status: 'parked',
          baseVersionId: 'v1',
          updatedAt: new Date().toISOString(),
          state: { ...emptyDraftState(), drafts: { [runId]: text } },
          held: [],
        }),
      )
    }
    seed('draft-a', run, 'First revision')
    seed('draft-b', secondRun, 'Second revision')
    mount()
    const buttons = await screen.findAllByRole('button', {
      name: 'Review draft',
    })
    expect(buttons).toHaveLength(2)
    const first = buttons[0]
    if (!first) throw new Error('Missing first review control')
    fireEvent.click(first)
    expect(await screen.findByText('Paragraph 1')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Close' })).toHaveLength(1)
    expect(
      screen.getAllByRole('button', { name: 'Review draft' }),
    ).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Review draft' }))
    expect(await screen.findByText('Paragraph 2')).toBeTruthy()
    expect(screen.queryByText('Paragraph 1')).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Close' })).toHaveLength(1)
    expect(
      screen.getAllByRole('button', { name: 'Review draft' }),
    ).toHaveLength(1)
  }, 20_000)
  it('keeps all 101 edits after a batch failure and retries the identical save before clearing storage', async () => {
    const source = await createSyntheticDocx(
      Array.from({ length: 101 }, (_, index) => ({
        text: 'Line ' + String(index),
      })),
    )
    latest = { ...original, model: (await parseDocx(source)).model }
    const edits = Object.fromEntries(
      latest.model.stories
        .flatMap((story) => story.paragraphs)
        .flatMap((p) => p.runs)
        .map((r, i) => [r.id, 'Revision ' + String(i)]),
    )
    const scope = {
      userId: 'user',
      organisationId: 'org',
      documentId: 'scribo:doc',
      tabId: documentDraftTabId(window.sessionStorage),
    }
    writeDocumentDraft(window.localStorage, scope, {
      baseVersionId: 'v1',
      state: { ...emptyDraftState(), drafts: edits },
      held: [],
    })
    mount()
    const save = () =>
      fireEvent.keyDown(screen.getByText('Revision 0', { selector: 'span' }), {
        key: 's',
        ctrlKey: true,
      })
    await screen.findByText(
      'Revision 0',
      { selector: 'span' },
      { timeout: 5000 },
    )
    save()
    await screen.findByText(
      /save could not be confirmed/i,
      {},
      { timeout: 5000 },
    )
    expect(screen.queryByText('All changes saved')).toBeNull()
    expect(readDocumentDraft(window.localStorage, scope, 'v1')).toMatchObject({
      status: 'restored',
      state: { drafts: edits },
    })
    const batches = documentEditRequestSchema
      .array()
      .parse(JSON.parse(saves[0] ?? ''))
    expect(batches.map((batch) => batch.operations.length)).toEqual([100, 1])
    save()
    await waitFor(
      () =>
        expect(readDocumentDraft(window.localStorage, scope, 'v1').status).toBe(
          'empty',
        ),
      { timeout: 5000 },
    )
    expect(saves).toEqual([saves[0], saves[0]])
  }, 20000)
  it.each([true, false])(
    'groups both sides of a tracked move in Review using moveId or a legacy pair',
    async (enabled) => {
      const shared = {
        kind: 'move' as const,
        storyPartName: 'word/document.xml',
        inlinePosition: null,
        text: 'Clause',
        ...(enabled ? { moveId: 'shared' } : {}),
      }
      latest = {
        ...original,
        model: {
          ...model,
          changes: [
            {
              ...shared,
              id: 'a',
              ...(enabled ? {} : { pairId: 'b' }),
              elementName: 'moveFrom',
              direction: 'from',
            },
            {
              ...shared,
              id: 'b',
              ...(enabled ? {} : { pairId: 'a' }),
              elementName: 'moveTo',
              direction: 'to',
            },
          ],
        },
      }
      mount()
      const panel = await screen.findByRole('complementary', {
        name: 'Changes and comments',
      })
      const row = await within(panel).findByText(/Moved text/)
      expect(within(panel).getAllByRole('listitem')).toHaveLength(1)
      expect(row.closest('li')?.textContent).toContain('Clause')
    },
  )
})
