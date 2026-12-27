import '@obiter/test-dom'
import { createElement, type PropsWithChildren, type ReactNode } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, mock } from 'bun:test'
import { vi } from '../../../../../scripts/test/vitest-compat'
import type {
  DocumentModelWire,
  DocumentParagraphWire,
} from '@obiter/contracts'
import { ApiError } from '../../api'
import type { DocumentVersionRecord } from '../../documents'
import { DocumentTabStatusProvider } from '../../document-tab-status'
import { TabSaveStateProbe } from '../../document-tab-status-harness'
import { DocumentDraftStatusProvider } from './document-draft-status'

const hooks = vi.hoisted(() => ({
  useDocumentModel: vi.fn(),
  useDocumentComments: vi.fn(),
  useDocumentTrackedChanges: vi.fn(),
  useDocumentCollaborationSync: vi.fn(),
  useCreateDocumentComment: vi.fn(),
  useReplyDocumentComment: vi.fn(),
  useResolveDocumentComment: vi.fn(),
  useReopenDocumentComment: vi.fn(),
  useEditDocument: vi.fn(),
  useCollaborationMerge: vi.fn(),
  useTrackedChangeDecision: vi.fn(),
  usePresenceUpdate: vi.fn(),
  useCurrentUser: vi.fn(),
  fetchDocumentExport: vi.fn(),
}))

const documentWorkspaceApiModule = {
  ...(await import('../../document-workspace-api')),
}
const documentWorkspaceApiModuleKeys = Object.fromEntries(
  Object.keys(await import('../../document-workspace-api')).map((key) => [
    key,
    undefined,
  ]),
)
mock.module('../../document-workspace-api', () =>
  Object.assign(
    { ...documentWorkspaceApiModuleKeys },
    (() => {
      const actual = documentWorkspaceApiModule
      return {
        ...actual,
        useDocumentModel: hooks.useDocumentModel,
        useDocumentComments: hooks.useDocumentComments,
        useDocumentTrackedChanges: hooks.useDocumentTrackedChanges,
        useDocumentCollaborationSync: hooks.useDocumentCollaborationSync,
        useCreateDocumentComment: hooks.useCreateDocumentComment,
        useReplyDocumentComment: hooks.useReplyDocumentComment,
        useResolveDocumentComment: hooks.useResolveDocumentComment,
        useReopenDocumentComment: hooks.useReopenDocumentComment,
        useEditDocument: hooks.useEditDocument,
        useCollaborationMerge: hooks.useCollaborationMerge,
        useTrackedChangeDecision: hooks.useTrackedChangeDecision,
        usePresenceUpdate: hooks.usePresenceUpdate,
        fetchDocumentExport: hooks.fetchDocumentExport,
      }
    })(),
  ),
)

const documentEditsModule = { ...(await import('../../document-edits')) }
const documentEditsModuleKeys = Object.fromEntries(
  Object.keys(await import('../../document-edits')).map((key) => [
    key,
    undefined,
  ]),
)
mock.module('../../document-edits', () =>
  Object.assign(
    { ...documentEditsModuleKeys },
    (() => {
      const actual = documentEditsModule
      return { ...actual, downloadBlob: vi.fn() }
    })(),
  ),
)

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
      return { ...actual, useCurrentUser: hooks.useCurrentUser }
    })(),
  ),
)

const { DocxWorkspace } = await import('./docx-workspace')
const { DocumentWorkspace } = await import('./workspace')

export const STYLE_ID = 'Heading1'

function model(text = 'Hello', styleId?: string): DocumentModelWire {
  const paragraph: DocumentParagraphWire = {
    id: 'p1',
    ...(styleId ? { styleId } : {}),
    runs: [{ id: 'r1', text, preservedXmlFragments: [] }],
    preservedXmlFragments: [],
  }
  return {
    version: 1,
    stories: [
      {
        partName: 'word/document.xml',
        kind: 'document',
        paragraphs: [paragraph],
        preservedXmlFragments: [],
        fields: [],
        unanchoredFieldParagraphIds: [],
      },
    ],
    styles: [
      {
        styleId: STYLE_ID,
        sourceFragment:
          '<w:style w:type="paragraph"><w:name w:val="Heading 1"/></w:style>',
      },
    ],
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

function modelWithParagraphs(
  texts: readonly string[],
  styleIds?: readonly (string | undefined)[],
): DocumentModelWire {
  const base = model(texts[0] ?? '')
  const story = base.stories[0]
  if (!story) return base
  return {
    ...base,
    stories: [
      {
        ...story,
        paragraphs: texts.map((text, index) => ({
          id: `p${String(index + 1)}`,
          ...(styleIds?.[index] ? { styleId: styleIds[index] } : {}),
          runs: [
            { id: `r${String(index + 1)}`, text, preservedXmlFragments: [] },
          ],
          preservedXmlFragments: [],
        })),
      },
    ],
  }
}

export const validationFailed = new ApiError(
  'validation_failed',
  'The document edit request is invalid.',
  400,
  'req_1',
)

function wrapper({ children }: PropsWithChildren) {
  return createElement(
    QueryClientProvider,
    {
      client: new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
    },
    children,
  )
}

function idleMutation(overrides: Record<string, unknown> = {}) {
  return {
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    isPending: false,
    error: null,
    ...overrides,
  }
}

type SaveWorkspaceOptions = {
  editAsync?: ReturnType<typeof vi.fn>
  mergeAsync?: ReturnType<typeof vi.fn>
  versionId?: string
  body?: string
  refusedVersionId?: string
  paragraphs?: readonly string[]
  styleIds?: readonly (string | undefined)[]
  beside?: ReactNode
}

function configureSaveWorkspaceHooks(options: SaveWorkspaceOptions) {
  let currentVersionId = options.versionId ?? 'ver_1'
  let body = options.body ?? 'Hello'
  hooks.useCurrentUser.mockReturnValue({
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
  hooks.useDocumentModel.mockImplementation(
    (id: string, query?: { versionId?: string }) => {
      if (query?.versionId && query.versionId === options.refusedVersionId)
        return {
          isLoading: false,
          isError: true,
          data: undefined,
          error: new ApiError(
            'document_not_found',
            'Document not found.',
            404,
            'req_1',
          ),
        }
      return {
        isLoading: false,
        isError: false,
        data: {
          documentId: id,
          versionId: currentVersionId,
          versionNumber: 1,
          model: options.paragraphs
            ? modelWithParagraphs(options.paragraphs, options.styleIds)
            : model(body),
        },
      }
    },
  )
  hooks.useDocumentComments.mockReturnValue({
    data: { comments: [], importedComments: [], orphanedReplies: [] },
  })
  hooks.useDocumentTrackedChanges.mockReturnValue({ data: { changes: [] } })
  hooks.useDocumentCollaborationSync.mockReturnValue({
    data: {
      changed: false,
      participants: [],
      currentVersionId: options.versionId ?? 'ver_1',
    },
  })
  hooks.useCreateDocumentComment.mockReturnValue(idleMutation())
  hooks.useReplyDocumentComment.mockReturnValue(idleMutation())
  hooks.useResolveDocumentComment.mockReturnValue(idleMutation())
  hooks.useReopenDocumentComment.mockReturnValue(idleMutation())
  hooks.useEditDocument.mockReturnValue(
    idleMutation({
      mutateAsync: async (input: unknown) => {
        const result = await (options.editAsync ?? vi.fn())(input)
        return withSyntheticLineage(result, input)
      },
    }),
  )
  hooks.useCollaborationMerge.mockReturnValue(
    idleMutation({
      mutateAsync: async (input: unknown) => {
        const result = await (options.mergeAsync ?? vi.fn())(input)
        return withSyntheticLineage(result, input)
      },
    }),
  )
  hooks.useTrackedChangeDecision.mockReturnValue(idleMutation())
  hooks.usePresenceUpdate.mockReturnValue(idleMutation())

  function withSyntheticLineage(result: unknown, input: unknown) {
    if (!result || typeof result !== 'object') return result
    // SAFETY: the guard above proves `result` is a non-null object; the cast
    const record = result as { versionId?: unknown; lineage?: unknown }
    if (typeof record.versionId !== 'string') return result
    currentVersionId = record.versionId
    if (record.lineage) return result
    // SAFETY: the harness receives the request body its caller passes; only
    const request = (input ?? {}) as {
      baseVersionId?: string
      operations?: Array<{
        type?: string
        intentId?: string
        paragraphId?: string
        runId?: string
        text?: string
      }>
    }
    const paragraphs: Array<{
      fromParagraphId: string | null
      toParagraphId: string | null
      insertedByIntent?: string
      runs: unknown[]
    }> = []
    paragraphs.push({
      fromParagraphId: 'p1',
      toParagraphId: 'p1',
      runs: [
        {
          runIndex: 0,
          segments: [{ fromRunId: 'r1', fromOffset: 0, toOffset: 0 }],
        },
      ],
    })
    for (const operation of request.operations ?? []) {
      if (operation.type === 'replace_run_text' && operation.runId === 'r1')
        body = operation.text ?? body
      if (operation.type === 'insert_paragraph_after') {
        paragraphs.push({
          fromParagraphId: null,
          toParagraphId: `para-w14-test-${String(operation.intentId ?? 'x')}`,
          ...(operation.intentId
            ? { insertedByIntent: operation.intentId }
            : {}),
          runs: [],
        })
      } else if (
        operation.type === 'delete_paragraph' &&
        operation.paragraphId
      ) {
        paragraphs.push({
          fromParagraphId: operation.paragraphId,
          toParagraphId: null,
          runs: [],
        })
      }
    }
    return {
      ...record,
      lineage: {
        version: 1,
        baseVersionId: request.baseVersionId ?? 'ver_1',
        versionId: record.versionId,
        acceptedOperations: (request.operations ?? []).map((_, index) => index),
        paragraphs,
      },
    }
  }
}

export function mountSaveWorkspace(options: SaveWorkspaceOptions) {
  configureSaveWorkspaceHooks(options)
  return render(
    <DocumentTabStatusProvider>
      <DocumentDraftStatusProvider>
        <DocxWorkspace
          documentId="doc_1"
          versionId={options.versionId ?? 'ver_1'}
          matterId="mtr_1"
          filename="brief.docx"
        />
        {options.beside}
        <TabSaveStateProbe documentId="doc_1" />
      </DocumentDraftStatusProvider>
    </DocumentTabStatusProvider>,
    { wrapper },
  )
}

export function mountSaveDocumentWorkspace(options: SaveWorkspaceOptions) {
  configureSaveWorkspaceHooks(options)
  return render(
    <DocumentTabStatusProvider>
      <DocumentWorkspace
        documentId="doc_1"
        version={versionRecord(options.versionId ?? 'ver_1')}
      />
      <TabSaveStateProbe documentId="doc_1" />
    </DocumentTabStatusProvider>,
    { wrapper },
  )
}

function versionRecord(id: string): DocumentVersionRecord {
  return {
    id,
    organisationId: 'org_1',
    matterId: 'mtr_1',
    matterDocumentId: 'doc_1',
    filename: 'brief.docx',
    fileType: 'docx',
    sizeBytes: '1024',
    objectKey: `org/org_1/matters/mtr_1/documents/doc_1/versions/${id}/source`,
    textObjectKey: null,
    documentStatus: 'ready',
    failureReason: null,
    versionNumber: 1,
    contentSha256: 'a'.repeat(64),
    syncState: 'synced',
    createdBy: 'usr_1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

export function bodyEditor(): HTMLTextAreaElement {
  const node = screen.getByLabelText('Paragraph text')
  if (!(node instanceof HTMLTextAreaElement)) {
    throw new Error('expected a paragraph editor')
  }
  return node
}

export function saveState() {
  return document
    .querySelector('[data-save-state]')
    ?.getAttribute('data-save-state')
}

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

export function openTab(
  name: 'Review' | 'Insert' | 'View' | 'Home' | 'Layout' | 'Format',
) {
  if (name === 'Home' || name === 'Layout') {
    fireEvent.click(
      screen.getByRole('button', { name: 'Font, paragraph and page' }),
    )
    return
  }
  fireEvent.click(screen.getByRole('tab', { name }))
}

export function openReviewTab() {
  openTab('Review')
}
