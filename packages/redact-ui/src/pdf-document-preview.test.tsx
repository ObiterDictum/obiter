import '@obiter/test-dom'
import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../scripts/test/vitest-compat'

const pdfjs = vi.hoisted(() => ({
  destroy: vi.fn(async () => undefined),
  render: vi.fn(() => ({
    promise: Promise.resolve(),
    cancel: vi.fn(),
  })),
  getPageCount: vi.fn(),
  getDocumentError: null as Error | null,
}))

mock.module('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: () => ({
    promise: pdfjs.getDocumentError
      ? Promise.reject(pdfjs.getDocumentError)
      : Promise.resolve({
          numPages: 3,
          destroy: pdfjs.destroy,
          getPage: async (pageNumber: number) => {
            pdfjs.getPageCount()
            return {
              getViewport: () => ({ width: 100, height: 120 }),
              render: pdfjs.render,
              pageNumber,
            }
          },
        }),
  }),
}))

const { PdfDocumentPreview } = await import('./pdf-document-preview')

HTMLCanvasElement.prototype.getContext = (() => ({})) as never

beforeEach(() => {
  pdfjs.render.mockClear()
  pdfjs.getPageCount.mockClear()
  pdfjs.destroy.mockClear()
  pdfjs.getDocumentError = null
})

const file = new Blob(['%PDF-preview'], { type: 'application/pdf' })

describe('PdfDocumentPreview', () => {
  it('reports an error and does not claim preview readiness', async () => {
    pdfjs.getDocumentError = new Error('corrupt pdf')
    const onStatusChange = vi.fn()
    render(<PdfDocumentPreview file={file} onStatusChange={onStatusChange} />)

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy()
    })
    expect(screen.getByRole('alert').textContent).toContain('corrupt pdf')
    expect(onStatusChange).toHaveBeenCalledWith({
      kind: 'error',
      message: 'corrupt pdf',
    })
    expect(screen.queryByText(/Preview ready/)).toBeNull()
  })
})
