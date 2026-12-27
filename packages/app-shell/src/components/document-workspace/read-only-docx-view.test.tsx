import '@obiter/test-dom'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../../../scripts/test/vitest-compat'
import { createSyntheticDocx, parseDocx } from '@scribo/ooxml'

const api = vi.hoisted(() => ({
  fetchDocumentDownload: vi.fn(),
  useDocumentImageUrls: vi.fn(() => ({})),
  useDocumentModel: vi.fn(),
  useDocumentPdfView: vi.fn(),
  useDocumentText: vi.fn(),
}))

const apiModuleKeys = Object.fromEntries(
  Object.keys(await import('../../document-workspace-api')).map((key) => [
    key,
    undefined,
  ]),
)
mock.module('../../document-workspace-api', () =>
  Object.assign({ ...apiModuleKeys }, api),
)

const { ReadOnlyDocxView } = await import('./read-only-docx-view')

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('a read-only Word copy', () => {
  it('shows the pages with only the tools that work on them', async () => {
    const { model } = await parseDocx(
      await createSyntheticDocx(['Skeleton argument of the claimant']),
    )
    api.useDocumentModel.mockReturnValue({
      data: { model, versionId: 'ver_1', versionNumber: 1 },
      isLoading: false,
      isError: false,
      error: null,
    })
    const { container } = render(
      <ReadOnlyDocxView
        documentId="doc_2"
        versionId="ver_1"
        filename="Redacted document.docx"
      />,
    )

    const toolbar = screen.getByRole('toolbar', {
      name: 'Read-only copy tools',
    })
    expect(
      within(toolbar).getByRole('button', { name: 'Zoom out' }),
    ).toBeTruthy()
    expect(
      within(toolbar).getByRole('button', { name: 'Zoom in' }),
    ).toBeTruthy()
    expect(
      within(toolbar).getByRole('button', { name: 'Download this copy' }),
    ).toBeTruthy()
    for (const name of ['Save', 'Undo', 'Redo', 'Bold', 'Paste'])
      expect(within(toolbar).queryByRole('button', { name })).toBeNull()

    expect(await screen.findByText(/Skeleton argument/u)).toBeTruthy()
    expect(container.querySelector('[contenteditable]')).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
  })
})
