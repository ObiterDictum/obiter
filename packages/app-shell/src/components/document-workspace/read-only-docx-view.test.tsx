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
  const offset = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'offsetWidth',
  )
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get() {
      return deskWidth
    },
  })
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get() {
      return deskWidth
    },
  })
  const ResizeObserver = globalThis.ResizeObserver
  globalThis.ResizeObserver = class {
    private readonly callback: (entries: unknown[]) => void
    constructor(callback: (entries: unknown[]) => void) {
      this.callback = callback
    }
    observe(target: Element) {
      this.callback([{ target, contentRect: { width: deskWidth } }])
    }
    unobserve() {}
    disconnect() {}
  } as unknown as typeof globalThis.ResizeObserver
  return {
    deskWidth,
    restore() {
      window.matchMedia = media
      if (width)
        Object.defineProperty(HTMLElement.prototype, 'clientWidth', width)
      if (offset)
        Object.defineProperty(HTMLElement.prototype, 'offsetWidth', offset)
      globalThis.ResizeObserver = ResizeObserver
    },
  }
}

async function loadedModel() {
  const { model } = await parseDocx(
    await createSyntheticDocx(['Skeleton argument of the claimant']),
  )
  api.useDocumentModel.mockReturnValue({
    data: { model, versionId: 'ver_1', versionNumber: 1 },
    isLoading: false,
    isError: false,
    error: null,
  })
}

describe('a read-only Word copy', () => {
  it('opens in Scribo with only the tools that work on a copy', async () => {
    await loadedModel()
    const { container } = render(
      <ReadOnlyDocxView
        documentId="doc_2"
        versionId="ver_1"
        filename="Redacted document.docx"
      />,
    )

    expect(await screen.findByText(/Skeleton argument/u)).toBeTruthy()
    expect(container.querySelector('[data-scribo-editor]')).toBeTruthy()
    expect(container.querySelectorAll('[role=tab]').length).toBe(0)

    const toolbar = screen.getByRole('toolbar', { name: 'Document toolbar' })
    for (const name of [
      'Zoom out',
      'Zoom in',
      'Fit width',
      'Find',
      'Download .docx',
    ])
      expect(within(toolbar).getByRole('button', { name })).toBeTruthy()
    for (const name of ['Save', 'Undo', 'Redo', 'Bold', 'Italic', 'Paste'])
      expect(within(toolbar).queryByRole('button', { name })).toBeNull()

    expect(container.querySelector('[contenteditable]')).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('fits the page to a phone, and zooms in from there', async () => {
    await loadedModel()
    const phone = phoneScreen()
    try {
      const { container } = render(
        <ReadOnlyDocxView
          documentId="doc_2"
          versionId="ver_1"
          filename="Redacted document.docx"
        />,
      )

      const frame = (): HTMLElement => {
        const element = container.querySelector('[data-document-sheet-frame]')
        if (!element) throw new Error('missing page')
        return element as HTMLElement
      }
      expect(await screen.findByText(/Skeleton argument/u)).toBeTruthy()
      const shown = Number.parseFloat(frame().style.width)
      expect(shown).toBeLessThanOrEqual(phone.deskWidth)
      expect(shown).toBeGreaterThan(phone.deskWidth * 0.8)
      const reset = screen.getByRole('button', { name: /%$/u })
      expect(Number.parseInt(reset.textContent ?? '', 10)).toBeLessThan(50)

      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
      expect(Number.parseFloat(frame().style.width)).toBeGreaterThan(shown)
    } finally {
      phone.restore()
    }
  })
})
