import '@obiter/test-dom'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../../scripts/test/vitest-compat'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster, ToastProvider } from '@obiter/ui'
import type { ReactNode } from 'react'
import type { MatterDocumentRecord } from '../documents'

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }))
const apiModule = { ...(await import('../api')) }
mock.module('../api', () => ({ ...apiModule, apiFetch: api.apiFetch }))

const { documentsKeys } = await import('../documents')
const { DocumentTitle } =
  await import('../components/document-workspace/document-title')

function sampleDocument(): MatterDocumentRecord {
  return {
    id: 'doc_1',
    organisationId: 'org_1',
    matterId: 'mtr_1',
    currentVersionId: 'ver_1',
    logicalKey: 'logical',
    name: 'First draft',
    createdBy: 'usr_1',
    createdAt: '2026-11-18T10:00:00.000Z',
    updatedAt: '2026-11-18T10:00:00.000Z',
    deletedAt: null,
    deletedBy: null,
    currentVersion: {
      id: 'ver_1',
      organisationId: 'org_1',
      matterId: 'mtr_1',
      matterDocumentId: 'doc_1',
      filename: 'Untitled document.docx',
      fileType: 'docx',
      sizeBytes: '10',
      objectKey: 'key',
      textObjectKey: null,
      documentStatus: 'ready',
      failureReason: null,
      versionNumber: 1,
      contentSha256: 'sha',
      syncState: 'synced',
      createdBy: 'usr_1',
      createdAt: '2026-11-18T10:00:00.000Z',
      updatedAt: '2026-11-18T10:00:00.000Z',
    },
  }
}

function renamed(name: string) {
  return {
    document: { id: 'doc_1', name, updatedAt: '2026-11-18T11:00:00.000Z' },
  }
}

function renderWith(node: ReactNode) {
  const client = new QueryClient()
  client.setQueryData(documentsKeys.byMatter('mtr_1'), [sampleDocument()])
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        {node}
        <Toaster />
      </ToastProvider>
    </QueryClientProvider>,
  )
  return client
}

function TitleFromCache() {
  return <DocumentTitle document={sampleDocument()} />
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(cleanup)

describe('inline title rename', () => {
  it('edits the name without its extension on F2 and saves on Enter', async () => {
    api.apiFetch.mockResolvedValue(renamed('Skeleton argument'))
    const client = renderWith(<TitleFromCache />)

    const title = screen.getByRole('button', { name: 'First draft.docx' })
    fireEvent.keyDown(title, { key: 'F2' })
    const input = screen.getByRole('textbox', { name: 'Document name' })
    expect((input as HTMLInputElement).value).toBe('First draft')
    expect(screen.getByText('.docx')).toBeTruthy()

    fireEvent.change(input, { target: { value: ' Skeleton argument ' } })
    fireEvent.submit(input.closest('form') as HTMLFormElement)

    await waitFor(() =>
      expect(api.apiFetch).toHaveBeenCalledWith('/api/documents/doc_1', {
        method: 'PATCH',
        body: JSON.stringify({ name: 'Skeleton argument' }),
      }),
    )
    expect(await screen.findByText('Document renamed')).toBeTruthy()
    expect(
      client
        .getQueryData<MatterDocumentRecord[]>(documentsKeys.byMatter('mtr_1'))
        ?.at(0)?.name,
    ).toBe('Skeleton argument')
  })
})
