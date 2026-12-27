import '@obiter/test-dom'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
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

function phoneScreen() {
  const deskWidth = 360
  const media = window.matchMedia
  window.matchMedia = ((query: string) => ({
    ...media(query),
    matches: query.includes('767'),
  })) as typeof window.matchMedia
  const width = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'clientWidth',
  )
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get() {
      return deskWidth
    },
  })
  const ResizeObserver = globalThis.ResizeObserver
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof globalThis.ResizeObserver
  return {
    deskWidth,
    restore() {
      window.matchMedia = media
      if (width)
        Object.defineProperty(HTMLElement.prototype, 'clientWidth', width)
      globalThis.ResizeObserver = ResizeObserver
    },
  }
}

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

  it('opens fitted to a phone so no page is clipped, and zooms in from there', async () => {
    const { model } = await parseDocx(
      await createSyntheticDocx(['Skeleton argument of the claimant']),
    )
    api.useDocumentModel.mockReturnValue({
      data: { model, versionId: 'ver_1', versionNumber: 1 },
      isLoading: false,
      isError: false,
      error: null,
    })
    const phone = phoneScreen()
    try {
      const { container } = render(
        <ReadOnlyDocxView
          documentId="doc_2"
          versionId="ver_1"
          filename="Redacted document.docx"
        />,
      )

      const frame = async () =>
        (await screen.findByLabelText('Document page')).parentElement
          ?.parentElement as HTMLElement
      const sheet = container.querySelector(
        '[data-document-sheet-frame]',
      ) as HTMLElement
      expect(await frame()).toBeTruthy()
      const shown = Number.parseFloat(sheet.style.width)
      expect(shown).toBeLessThanOrEqual(phone.deskWidth)
      expect(shown).toBeGreaterThan(phone.deskWidth * 0.8)
      expect(screen.queryByText('100%')).toBeNull()

      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
      expect(Number.parseFloat(sheet.style.width)).toBeGreaterThan(shown)
    } finally {
      phone.restore()
    }
  })
})
