import {
  RightSlotOutlet,
  RightSlotPortalProvider,
  type DocumentPanelTab,
} from '../../right-slot-portal'
import '@obiter/test-dom'
import { createElement, useState, type PropsWithChildren } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, mock } from 'bun:test'
import { vi } from '../../../../../scripts/test/vitest-compat'
import type {
  DocumentModelWire,
  DocumentParagraphWire,
} from '@obiter/contracts'
import { ApiError } from '../../api'
import { requestCitation } from '../../pending-citation'
import { DocumentTabStatusProvider } from '../../document-tab-status'
import { TabSaveStateProbe } from '../../document-tab-status-harness'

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
  useUpdateDocumentMarkings: vi.fn(),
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
        useUpdateDocumentMarkings: hooks.useUpdateDocumentMarkings,
        fetchDocumentExport: hooks.fetchDocumentExport,
      }
    })(),
  ),
)

const edits = vi.hoisted(() => ({
  downloadBlob: vi.fn(),
}))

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
      return { ...actual, downloadBlob: edits.downloadBlob }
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

export const fetchDocumentExport = hooks.fetchDocumentExport
export const downloadBlob = edits.downloadBlob

const model: DocumentModelWire = {
  version: 1,
  stories: [
    {
      partName: 'word/document.xml',
      kind: 'document',
      paragraphs: [
        {
          id: 'p1',
          runs: [{ id: 'r1', text: 'Hello', preservedXmlFragments: [] }],
          preservedXmlFragments: [],
        },
      ],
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

export const staleConflict = new ApiError(
  'conflict_detected',
  'The document has changed since editing began.',
  409,
  'req_1',
)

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

function wrapperFor(initial: DocumentPanelTab | null) {
  return function Wrapper({ children }: PropsWithChildren) {
    return createElement(
      QueryClientProvider,
      {
        client: new QueryClient({
          defaultOptions: { queries: { retry: false } },
        }),
      },
      <RightSlotHarness initial={initial}>{children}</RightSlotHarness>,
    )
  }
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

export function paragraph(id: string, text: string): DocumentParagraphWire {
  return {
    id,
    runs: [
      {
        id: `${id}-r`,
        text,
        textRevisionEligible: true,
        preservedXmlFragments: [],
      },
    ],
    preservedXmlFragments: [],
  }
}

export function multiParagraphModel(
  paragraphs: DocumentParagraphWire[],
): DocumentModelWire {
  return {
    version: 1,
    stories: [
      {
        partName: 'word/document.xml',
        kind: 'document',
        paragraphs,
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

export function tabledBodyModel(
  before = 'Alpha',
  after = 'Delta',
): DocumentModelWire {
  return withTable(
    multiParagraphModel([
      paragraph('p1', before),
      paragraph('para-w14-CELL0001', 'Cell one'),
      paragraph('para-w14-CELL0002', 'Cell two'),
      paragraph('p4', after),
    ]),
  )
}

function withTable(model: DocumentModelWire): DocumentModelWire {
  const story = model.stories[0]
  if (!story) return model
  return {
    ...model,
    stories: [
      {
        ...story,
        preservedXmlFragments: [
          '<w:tbl><w:tr><w:tc><w:p w14:paraId="CELL0001"><w:r><w:t>Cell one</w:t></w:r></w:p></w:tc><w:tc><w:p w14:paraId="CELL0002"><w:r><w:t>Cell two</w:t></w:r></w:p></w:tc></w:tr></w:tbl>',
        ],
      },
    ],
  }
}

type WorkspaceModelSource = (id: string) => {
  versionId: string
  versionNumber: number
  model: DocumentModelWire
}

export function mountWorkspace(
  options: {
    documentId?: string
    models?: Record<string, DocumentModelWire>
    modelFor?: WorkspaceModelSource
    editAsync?: ReturnType<typeof vi.fn>
    refetched?: Promise<void>
    mergeAsync?: ReturnType<typeof vi.fn>
    participants?: import('@obiter/contracts').DocumentPresence[]
    decideAsync?: ReturnType<typeof vi.fn>
    decideError?: Error | null
    decided?: { versionId: string; undecidedIds?: string[] }
    markingsAsync?: ReturnType<typeof vi.fn>
    changes?: import('@obiter/contracts').DocumentChangeWire[]
    modelError?: () => boolean
    modelFailure?: { error?: unknown }
    modelLoading?: boolean
    modelRefetch?: ReturnType<typeof vi.fn>
    comments?: {
      comments?: import('@obiter/contracts').DocumentComment[]
      importedComments?: import('@obiter/contracts').DocumentImportedCommentThread[]
      orphanedReplies?: import('@obiter/contracts').DocumentCommentReply[]
      deletableCommentIds?: string[]
      deletedComments?: {
        id: string
        body: string
        authorName: string
        deletedAt: string
        isReply: boolean
      }[]
    }
    createComment?: ReturnType<typeof vi.fn>
    replyComment?: ReturnType<typeof vi.fn>
    resolveComment?: ReturnType<typeof vi.fn>
    reopenComment?: ReturnType<typeof vi.fn>
    user?: { id?: string; role?: 'owner' | 'admin' | 'member' }
    pendingCitation?: string
    rightSlot?: DocumentPanelTab
  } = {},
) {
  hooks.useCurrentUser.mockReturnValue({
    data: {
      user: {
        id: options.user?.id ?? 'usr_1',
        name: 'Lex',
        email: 'lex@obiter.dev',
        role: options.user?.role ?? 'owner',
      },
      organisation: { id: 'org_1', name: 'Chambers', plan: 'private_beta' },
    },
  })
  const modelRefetch = options.modelRefetch ?? vi.fn()
  hooks.useDocumentModel.mockImplementation((id: string) => {
    if (options.modelLoading) {
      return {
        isLoading: true,
        isError: false,
        data: undefined,
        refetch: modelRefetch,
      }
    }
    if (options.modelFailure) {
      return {
        isLoading: false,
        isError: true,
        error: options.modelFailure.error,
        data: undefined,
        refetch: modelRefetch,
      }
    }
    const current = options.modelFor?.(id) ?? {
      versionId: 'ver_1',
      versionNumber: 1,
      model: options.models?.[id] ?? model,
    }
    return {
      isLoading: false,
      isError: options.modelError?.() ?? false,
      data: { documentId: id, ...current },
      refetch: modelRefetch,
    }
  })
  hooks.useDocumentComments.mockReturnValue({
    data: {
      comments: options.comments?.comments ?? [],
      importedComments: options.comments?.importedComments ?? [],
      orphanedReplies: options.comments?.orphanedReplies ?? [],
      deletableCommentIds: options.comments?.deletableCommentIds ?? [],
      deletedComments: options.comments?.deletedComments ?? [],
    },
  })
  hooks.useDocumentTrackedChanges.mockReturnValue({
    data: { changes: options.changes ?? [] },
  })
  hooks.useDocumentCollaborationSync.mockReturnValue({
    data: {
      changed: false,
      participants: options.participants ?? [],
      currentVersionId:
        options.modelFor?.(options.documentId ?? 'doc_1').versionId ?? 'ver_1',
    },
  })
  hooks.useCreateDocumentComment.mockReturnValue(
    idleMutation({ mutateAsync: options.createComment ?? vi.fn() }),
  )
  hooks.useReplyDocumentComment.mockReturnValue(
    idleMutation({ mutateAsync: options.replyComment ?? vi.fn() }),
  )
  hooks.useResolveDocumentComment.mockReturnValue(
    idleMutation({ mutate: options.resolveComment ?? vi.fn() }),
  )
  hooks.useReopenDocumentComment.mockReturnValue(
    idleMutation({ mutate: options.reopenComment ?? vi.fn() }),
  )
  hooks.useEditDocument.mockImplementation(
    (
      _documentId: string,
      _matterId: string,
      onCommitted?: (input: unknown, saved: unknown) => void,
    ) =>
      idleMutation({
        mutateAsync: async (input: unknown) => {
          const result = await (options.editAsync ?? vi.fn())(input)
          onCommitted?.(input, result)
          await options.refetched
          return result
        },
      }),
  )
  hooks.useCollaborationMerge.mockImplementation(
    (
      _documentId: string,
      _matterId: string,
      onCommitted?: (input: unknown, saved: unknown) => void,
    ) =>
      idleMutation({
        mutateAsync: async (input: unknown) => {
          const result = await (options.mergeAsync ?? vi.fn())(input)
          onCommitted?.(input, result)
          return result
        },
      }),
  )
  hooks.useTrackedChangeDecision.mockReturnValue(
    idleMutation({
      error: options.decideError ?? null,
      data: options.decided,
      mutate: (input: unknown, callbacks?: unknown) =>
        options.decideAsync?.(input, callbacks),
      mutateAsync: options.decideAsync ?? vi.fn(),
    }),
  )
  hooks.usePresenceUpdate.mockReturnValue(idleMutation())
  hooks.useUpdateDocumentMarkings.mockReturnValue(
    idleMutation({
      mutate: (input: unknown, callbacks?: unknown) =>
        options.markingsAsync?.(input, callbacks),
    }),
  )

  if (options.pendingCitation !== undefined) {
    requestCitation(options.documentId ?? 'doc_1', options.pendingCitation)
  }
  return render(workspaceTree(options.documentId ?? 'doc_1'), {
    wrapper: wrapperFor(options.rightSlot ?? null),
  })
}

function workspaceTree(documentId: string) {
  return (
    <DocumentTabStatusProvider>
      <DocxWorkspace
        documentId={documentId}
        versionId="ver_1"
        matterId="mtr_1"
        filename="brief.docx"
      />
      <TabSaveStateProbe documentId={documentId} />
    </DocumentTabStatusProvider>
  )
}

export function rerenderWorkspace(
  view: ReturnType<typeof render>,
  documentId: string,
) {
  view.rerender(workspaceTree(documentId))
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
})

export { command, commandOrNull, commandPrefix } from './editor-test-commands'

export function selectBodyParagraph(text = 'Hello') {
  fireEvent.click(screen.getByText(text))
}
