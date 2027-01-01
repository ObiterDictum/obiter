import '@obiter/test-dom'
import { afterEach, describe, expect, it, vi } from 'bun:test'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { ToastProvider } from '@obiter/ui'
import type { DocumentVersionRecord } from '../../documents'
import type {
  DesktopBridge,
  WordRoundtripSaveEvent,
} from '../../lib/desktop-bridge'
import { setPreferredEditor } from '../../preferred-editor'
import { WordRoundtripBanner } from './word-roundtrip-banner'

const BASE_VERSION: DocumentVersionRecord = {
  id: 'ver_1',
  organisationId: 'org_1',
  matterId: 'mtr_1',
  matterDocumentId: 'doc_1',
  filename: 'Claim.docx',
  fileType: 'docx',
  sizeBytes: '12',
  objectKey: 'org_1/matters/mtr_1/documents/doc_1/versions/ver_1/source',
  textObjectKey: null,
  documentStatus: 'ready',
  failureReason: null,
  versionNumber: 1,
  contentSha256: 'sha_v1',
  syncState: 'synced',
  createdBy: 'usr_1',
  createdAt: '2026-04-01T10:00:00.000Z',
  updatedAt: '2026-04-01T10:00:00.000Z',
}

function renderBanner(onVersionIngested = vi.fn()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <WordRoundtripBanner
          matterId="mtr_1"
          documentId="doc_1"
          currentVersion={BASE_VERSION}
          onVersionIngested={onVersionIngested}
        />
      </ToastProvider>
    </QueryClientProvider>,
  )
}

function installDesktopBridge() {
  let saveListener: ((event: WordRoundtripSaveEvent) => void) | null = null
  const openInWord = vi.fn(async (_request: { bytesBase64: string }) => ({
    sessionId: 'sess_1',
    documentId: 'doc_1',
    baseVersionId: 'ver_1',
    baseSha256: 'sha_v1',
    filename: 'Claim.docx',
  }))
  const closeWordSession = vi.fn(async () => {})
  const bridge: DesktopBridge = {
    platform: 'desktop',
    osPlatform: 'darwin',
    shellVersion: 'test',
    apiOrigin: null,
    getAuthToken: async () => null,
    setAuthToken: async () => {},
    clearAuthToken: async () => {},
    getPersonalStoreKey: async () => null,
    onUpdateReady: () => () => {},
    restartToUpdate: async () => {},
    openInWord,
    closeWordSession,
    onWordDocumentSaved: (listener) => {
      saveListener = listener
      return () => {
        saveListener = null
      }
    },
  }
  ;(window as Window & { obiterDesktop?: DesktopBridge }).obiterDesktop = bridge
  return {
    openInWord,
    closeWordSession,
    emitSave: (event: WordRoundtripSaveEvent) => saveListener?.(event),
  }
}

describe('WordRoundtripBanner', () => {
  afterEach(() => {
    cleanup()
    localStorage.clear()
    delete (window as Window & { obiterDesktop?: DesktopBridge }).obiterDesktop
    vi.restoreAllMocks()
  })

  it('opens in Word and ingests a clean save as a new immutable version', async () => {
    setPreferredEditor('word')
    const { openInWord, emitSave } = installDesktopBridge()
    const onIngested = vi.fn()
    const opened = Buffer.from(
      Uint8Array.from({ length: 70_000 }, (_, index) => (index * 31) % 251),
    )
    const edited = Buffer.from(opened).reverse()
    let uploaded: Promise<ArrayBuffer> | undefined

    vi.spyOn(globalThis, 'fetch').mockImplementation((async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input)
      if (url.includes('/download')) {
        return new Response(opened, { status: 200 })
      }
      if (
        url.endsWith('/api/documents/doc_1') &&
        (!init?.method || init.method === 'GET')
      ) {
        return new Response(
          JSON.stringify({
            document: {
              id: 'doc_1',
              currentVersionId: 'ver_1',
              currentVersion: BASE_VERSION,
            },
            versions: [BASE_VERSION],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (
        url.endsWith('/api/matters/mtr_1/documents') &&
        init?.method === 'POST'
      ) {
        uploaded = ((init.body as FormData).get('file') as File).arrayBuffer()
        return new Response(
          JSON.stringify({
            document: { id: 'doc_1', currentVersionId: 'ver_2' },
            version: {
              ...BASE_VERSION,
              id: 'ver_2',
              versionNumber: 2,
              contentSha256: 'sha_v2',
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response('Not found', { status: 404 })
    }) as unknown as typeof fetch)

    renderBanner(onIngested)
    fireEvent.click(
      screen.getByRole('button', { name: 'Open in Microsoft Word' }),
    )

    await waitFor(() =>
      expect(screen.getByText(/watching for saves/i)).toBeTruthy(),
    )
    expect(openInWord).toHaveBeenCalledTimes(1)
    expect(openInWord.mock.calls[0]?.[0].bytesBase64).toBe(
      opened.toString('base64'),
    )

    emitSave({
      sessionId: 'sess_1',
      documentId: 'doc_1',
      baseVersionId: 'ver_1',
      baseSha256: 'sha_v1',
      newSha256: 'sha_v2',
      filename: 'Claim.docx',
      bytesBase64: edited.toString('base64'),
      savedAt: '2026-04-01T10:05:00.000Z',
    })

    await waitFor(() =>
      expect(screen.getByText(/last saved as v2/i)).toBeTruthy(),
    )
    expect(onIngested).toHaveBeenCalledTimes(1)
    expect(edited.equals(Buffer.from(await uploaded!))).toBe(true)
  })

  it('detects SHA-256 version conflict and refuses silent overwrite until user confirms', async () => {
    setPreferredEditor('word')
    const { emitSave } = installDesktopBridge()
    let uploadCalls = 0

    vi.spyOn(globalThis, 'fetch').mockImplementation((async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input)
      if (url.includes('/download')) {
        return new Response(new Blob(['docx-v1']), { status: 200 })
      }
      if (url.endsWith('/api/documents/doc_1')) {
        return new Response(
          JSON.stringify({
            document: {
              id: 'doc_1',
              currentVersionId: 'ver_2',
              currentVersion: {
                ...BASE_VERSION,
                id: 'ver_2',
                versionNumber: 2,
                contentSha256: 'sha_server_v2',
              },
            },
            versions: [BASE_VERSION],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (
        url.endsWith('/api/matters/mtr_1/documents') &&
        init?.method === 'POST'
      ) {
        uploadCalls += 1
        return new Response(
          JSON.stringify({
            document: { id: 'doc_1', currentVersionId: 'ver_3' },
            version: {
              ...BASE_VERSION,
              id: 'ver_3',
              versionNumber: 3,
              contentSha256: 'sha_word_v3',
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response('Not found', { status: 404 })
    }) as unknown as typeof fetch)

    renderBanner()
    fireEvent.click(
      screen.getByRole('button', { name: 'Open in Microsoft Word' }),
    )
    await waitFor(() =>
      expect(screen.getByText(/watching for saves/i)).toBeTruthy(),
    )

    emitSave({
      sessionId: 'sess_1',
      documentId: 'doc_1',
      baseVersionId: 'ver_1',
      baseSha256: 'sha_v1',
      newSha256: 'sha_word_v3',
      filename: 'Claim.docx',
      bytesBase64: btoa('docx-word-v3'),
      savedAt: '2026-04-01T10:05:00.000Z',
    })

    await waitFor(() =>
      expect(screen.getByText(/Version conflict detected: v2/i)).toBeTruthy(),
    )
    expect(uploadCalls).toBe(0)

    fireEvent.click(
      screen.getByRole('button', { name: 'Save as new version anyway' }),
    )
    await waitFor(() =>
      expect(screen.getByText(/last saved as v3/i)).toBeTruthy(),
    )
    expect(uploadCalls).toBe(1)
  })
})
