import '@obiter/test-dom'
import { afterEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../scripts/test/vitest-compat'

const api = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  apiFetchBlob: vi.fn(),
  apiFetchBlobResult: vi.fn(),
}))

const apiModule = { ...(await import('./api')) }
mock.module('./api', () => ({
  ...apiModule,
  apiFetch: api.apiFetch,
  apiFetchBlob: api.apiFetchBlob,
  apiFetchBlobResult: api.apiFetchBlobResult,
}))

const { fetchDocumentExport } = await import('./document-workspace-api')

afterEach(() => {
  vi.clearAllMocks()
})

describe('document workspace query options', () => {
  it('downloads the DOCX export and surfaces the skipped comment count', async () => {
    api.apiFetchBlobResult.mockResolvedValue({
      blob: new Blob(),
      headers: new Headers({ 'x-obiter-comments-skipped': '2' }),
    })

    await fetchDocumentExport('doc_1')
    await fetchDocumentExport('doc_1', { versionId: 'ver_2' })
    await fetchDocumentExport('doc_1', { shareSafe: true })

    expect(api.apiFetchBlobResult.mock.calls.map((call) => call[0])).toEqual([
      '/api/documents/doc_1/export',
      '/api/documents/doc_1/export?versionId=ver_2',
      '/api/documents/doc_1/export?mode=share-safe',
    ])
    await expect(fetchDocumentExport('doc_1')).resolves.toMatchObject({
      skippedCommentCount: 2,
    })
  })
})
