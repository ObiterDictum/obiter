import '@obiter/test-dom'
import { useState, type PropsWithChildren } from 'react'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../../../scripts/test/vitest-compat'
import {
  documentEditRequestSchema,
  type DocumentComment,
  type DocumentEditOperation,
  type DocumentModelWire,
} from '@obiter/contracts'
import {
  RightSlotOutlet,
  RightSlotPortalProvider,
  type DocumentPanelTab,
} from '../../right-slot-portal'
import { DocumentDraftStatusProvider } from './document-draft-status'

const currentUser = vi.hoisted(() => ({ useCurrentUser: vi.fn() }))
const currentUserModule = { ...(await import('../../current-user')) }
const currentUserModuleKeys = Object.fromEntries(
  Object.keys(await import('../../current-user')).map((key) => [
    key,
    undefined,
  ]),
)
mock.module('../../current-user', () =>
  Object.assign(
    { ...currentUserModuleKeys },
    (() => {
      const actual = currentUserModule
      return { ...actual, useCurrentUser: currentUser.useCurrentUser }
    })(),
  ),
)

const { documentsKeys } = await import('../../documents')
const { ScriboDocxWorkspace } = await import('./scribo-docx-workspace')

function paragraph(id: string, text: string) {
  return {
    id,
    runs: [{ id: `${id}-r`, text, preservedXmlFragments: [] }],
    preservedXmlFragments: [],
  }
}

function documentModel(...texts: string[]): DocumentModelWire {
  return {
    version: 1,
    stories: [
      {
        partName: 'word/document.xml',
        kind: 'document',
        paragraphs: texts.map((text, index) =>
          paragraph(`p${String(index + 1)}`, text),
        ),
        preservedXmlFragments: [],
        fields: [],
        unanchoredFieldParagraphIds: [],
      },
    ],
    styles: [],
    numbering: [],
    relationships: [],
    preservedXmlFragments: [],
    changes: [],
    comments: [],
    trackRevisions: false,
    markings: {
      documentKind: null,
      draft: false,
      privileged: false,
      withoutPrejudice: false,
    },
  }
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function applyOperations(
  model: DocumentModelWire,
  operations: readonly DocumentEditOperation[],
) {
  return {
    ...model,
    stories: model.stories.map((story) => ({
      ...story,
      paragraphs: story.paragraphs.map((item) => ({
        ...item,
        runs: item.runs.map((run) => {
          const replace = operations.find(
            (operation) =>
              operation.type === 'replace_run_text' &&
              operation.runId === run.id,
          )
          return replace?.type === 'replace_run_text'
            ? { ...run, text: replace.text }
            : run
        }),
      })),
    })),
  }
}

function RightSlotHarness({
  initial,
  children,
}: PropsWithChildren<{ initial: DocumentPanelTab | null }>) {
  const [tab, setTab] = useState(initial)
  return (
    <RightSlotPortalProvider onShow={setTab}>
      {children}
      {tab ? (
        <aside aria-label="Right slot" data-tab={tab}>
          <RightSlotOutlet tab={tab} />
        </aside>
      ) : null}
    </RightSlotPortalProvider>
  )
}

type MountOptions = {
  model?: DocumentModelWire
  comments?: DocumentComment[]
  rightSlot?: DocumentPanelTab
  refuseSaves?: boolean
}

function OpenDocument() {
  const { data } = useQuery<{ canEdit?: boolean }>({
    queryKey: documentsKeys.detail('doc_1'),
    enabled: false,
  })
  return (
    <ScriboDocxWorkspace
      documentId="doc_1"
      matterId="mtr_1"
      filename="brief.docx"
      readOnly={data?.canEdit === false}
    />
  )
}

function mountScribo(options: MountOptions = {}) {
  let versionNumber = 1
  let currentModel = options.model ?? documentModel('Hello')
  const editBodies: unknown[] = []
  const requests: string[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation((async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => {
    const url = typeof input === 'string' ? input : input.toString()
    const path = new URL(url, 'https://example.test').pathname
    requests.push(path)
    if (path === '/api/documents/doc_1/model') {
      return jsonResponse({
        documentId: 'doc_1',
        versionId: `ver_${String(versionNumber)}`,
        versionNumber,
        model: currentModel,
      })
    }
    if (path === '/api/documents/doc_1/comments') {
      return jsonResponse({
        comments: options.comments ?? [],
        importedComments: [],
        orphanedReplies: [],
        deletableCommentIds: [],
        deletedComments: [],
      })
    }
    if (path === '/api/documents/doc_1/edit' && init?.method === 'POST') {
      if (options.refuseSaves)
        return jsonResponse(
          {
            error: {
              code: 'document_not_found',
              message: 'Document not found.',
              requestId: 'req_1',
            },
          },
          404,
        )
      const parsed = documentEditRequestSchema.parse(
        JSON.parse(String(init.body)),
      )
      editBodies.push(parsed)
      currentModel = applyOperations(currentModel, parsed.operations)
      versionNumber += 1
      return jsonResponse(
        {
          documentId: 'doc_1',
          versionId: `ver_${String(versionNumber)}`,
          versionNumber,
        },
        201,
      )
    }
    throw new Error(`unexpected request ${path}`)
  }) as typeof fetch)
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  client.setQueryData(documentsKeys.detail('doc_1'), { canEdit: true })
  render(
    <QueryClientProvider client={client}>
      <RightSlotHarness initial={options.rightSlot ?? null}>
        <DocumentDraftStatusProvider>
          <OpenDocument />
        </DocumentDraftStatusProvider>
      </RightSlotHarness>
    </QueryClientProvider>,
  )
  return { editBodies, requests, client }
}

function paragraphEditor() {
  const field = screen.getByLabelText('Paragraph text')
  if (!(field instanceof HTMLTextAreaElement)) {
    throw new Error('expected the Scribo paragraph editor')
  }
  return field
}

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  currentUser.useCurrentUser.mockReturnValue({
    data: {
      user: {
        id: 'usr_1',
        name: 'Lex',
        email: 'lex@obiter.dev',
        role: 'owner',
      },
      organisation: { id: 'org_1', name: 'Chambers', plan: 'private_beta' },
    },
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('ScriboDocxWorkspace', () => {
  it('keeps the movable formatting panel open while typing and routes Print to the host', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    mountScribo()
    const field = await screen.findByLabelText('Paragraph text')
    fireEvent.click(screen.getByRole('tab', { name: 'Format' }))
    fireEvent.click(screen.getByLabelText('More formatting'))
    fireEvent.change(field, { target: { value: 'Amended' } })
    expect(screen.getByLabelText('Move panel')).toBeTruthy()
    fireEvent.keyDown(field, { key: 'p', ctrlKey: true })
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1))
  })

  it('saves typed text and formatting against the loaded base version', async () => {
    const { editBodies } = mountScribo()
    const field = await screen.findByLabelText('Paragraph text')
    fireEvent.change(field, { target: { value: 'Hello world' } })
    const typed = paragraphEditor()
    typed.focus()
    typed.setSelectionRange(0, 'Hello world'.length)
    fireEvent.select(typed)
    const [bold] = screen.getAllByRole('button', { name: 'Bold' })
    if (!bold) throw new Error('expected a Bold button')
    fireEvent.click(bold)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(editBodies).toHaveLength(1))
    expect(editBodies[0]).toEqual({
      baseVersionId: 'ver_1',
      operations: [
        { type: 'replace_run_text', runId: 'p1-r', text: 'Hello world' },
        {
          type: 'set_run_emphasis',
          paragraphId: 'p1',
          from: 0,
          to: 11,
          bold: true,
        },
      ],
    })

    expect(await screen.findByText('Saved · v2')).toBeTruthy()
    expect(screen.queryByText('All changes saved')).toBeNull()
    await waitFor(() => expect(paragraphEditor().value).toBe('Hello world'))
  })

  it('stops editing and keeps the typed text when the save is refused', async () => {
    const { client } = mountScribo({ refuseSaves: true })
    fireEvent.change(await screen.findByLabelText('Paragraph text'), {
      target: { value: 'Hello kept' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect((await screen.findByRole('alert')).textContent).toContain(
      'You no longer have access to edit this document.',
    )
    await waitFor(() =>
      expect(screen.queryByLabelText('Paragraph text')).toBeNull(),
    )
    expect(
      document.querySelector('[data-document-desk]')?.textContent,
    ).toContain('Hello kept')
    expect(client.getQueryState(documentsKeys.detail('doc_1'))).toMatchObject({
      data: { canEdit: false },
      isInvalidated: true,
    })
  })

  it('says why editing stopped when access is withdrawn before a save', async () => {
    const { client } = mountScribo()
    fireEvent.change(await screen.findByLabelText('Paragraph text'), {
      target: { value: 'Hello kept' },
    })
    act(() => {
      client.setQueryData(documentsKeys.detail('doc_1'), { canEdit: false })
    })
    expect((await screen.findByRole('alert')).textContent).toContain(
      'You can no longer edit this document. Your unsaved edits are still here to copy.',
    )
    expect(screen.queryByLabelText('Paragraph text')).toBeNull()
    expect(
      document.querySelector('[data-document-desk]')?.textContent,
    ).toContain('Hello kept')
  })

  it('undoes and redoes pending drafts locally without saving', async () => {
    const { editBodies } = mountScribo()
    const field = await screen.findByLabelText('Paragraph text')
    fireEvent.change(field, { target: { value: 'Hello world' } })
    await waitFor(() => expect(paragraphEditor().value).toBe('Hello world'))

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(paragraphEditor().value).toBe('Hello'))

    fireEvent.click(screen.getByRole('button', { name: 'Redo' }))
    await waitFor(() => expect(paragraphEditor().value).toBe('Hello world'))
    expect(editBodies).toHaveLength(0)
  })

  it('lists defined-term findings in the Checks tab', async () => {
    mountScribo({
      model: documentModel(
        'This lease is made today.',
        'The "Consultancy Fee" is payable monthly.',
      ),
      rightSlot: 'checks',
    })
    const rightSlot = within(
      screen.getByRole('complementary', { name: 'Right slot' }),
    )
    expect(
      await rightSlot.findByRole('button', {
        name: /"Consultancy Fee" looks like a defined term/,
      }),
    ).toBeTruthy()
  })

  it('keeps rulers off until View turns them on and keeps Ctrl+K without a toolbar button', async () => {
    mountScribo()
    const field = await screen.findByLabelText('Paragraph text')
    expect(document.querySelector('[data-document-ruler]')).toBeNull()
    expect(screen.queryByRole('button', { name: 'All commands' })).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'View' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ruler' }))
    expect(document.querySelector('[data-document-ruler]')).not.toBeNull()
    fireEvent.keyDown(field, { key: 'k', ctrlKey: true })
    expect(document.querySelector('.scribo-dialog--palette')).not.toBeNull()
  })

  it('lists document comments in the changes and comments panel', async () => {
    const comment: DocumentComment = {
      id: 'cmt_1',
      documentId: 'doc_1',
      anchorVersionId: 'ver_1',
      anchor: { paragraphId: 'p1', startOffset: 0, endOffset: 4 },
      body: 'Confirm the commencement date.',
      author: { id: 'usr_1', name: 'Lex' },
      resolvedAt: null,
      resolvedBy: null,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
      replies: [],
      anchorResolved: true,
    }
    mountScribo({ comments: [comment] })
    const panel = within(
      await screen.findByRole('complementary', {
        name: 'Changes and comments',
      }),
    )
    expect(
      await panel.findByText('Confirm the commencement date.'),
    ).toBeTruthy()
    expect(screen.queryByRole('complementary', { name: 'Comments' })).toBeNull()
  })
})
