import '@obiter/test-dom'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { vi } from '../../../scripts/test/vitest-compat'
import { PrintOutput } from './print-output'
import { buildPdfPrintCss, type PrintedPdfPage } from './print-pdf'

const sampleBlob = new Blob(['%PDF-synthetic'], { type: 'application/pdf' })
const samplePages: PrintedPdfPage[] = [
  {
    blob: new Blob(['png-page-1'], { type: 'image/png' }),
    widthPt: 595.28,
    heightPt: 841.89,
  },
  {
    blob: new Blob(['png-page-2'], { type: 'image/png' }),
    widthPt: 841.89,
    heightPt: 595.28,
  },
]

function ensureObjectUrlApi() {
  const urlApi = URL as unknown as {
    createObjectURL?: (blob: Blob) => string
    revokeObjectURL?: (url: string) => void
  }
  urlApi.createObjectURL ??= () => 'blob:missing'
  urlApi.revokeObjectURL ??= () => undefined
}

function createFakeFrame(printFn: (() => void) | undefined) {
  const frameDoc = document.implementation.createHTMLDocument('PDF print')
  const originalCreateElement = frameDoc.createElement.bind(frameDoc)
  frameDoc.createElement = ((tagName: string) => {
    const element = originalCreateElement(tagName)
    if (tagName.toLowerCase() === 'img') {
      const img = element as HTMLImageElement
      Object.defineProperty(img, 'complete', {
        configurable: true,
        value: true,
      })
      Object.defineProperty(img, 'naturalWidth', {
        configurable: true,
        value: 100,
      })
    }
    return element
  }) as typeof frameDoc.createElement

  const listeners = new Map<string, Set<EventListener>>()
  const frameWindow = {
    print: printFn,
    focus: vi.fn(),
    addEventListener(type: string, listener: EventListener) {
      let set = listeners.get(type)
      if (!set) {
        set = new Set()
        listeners.set(type, set)
      }
      set.add(listener)
    },
    dispatchEvent(event: Event) {
      const set = listeners.get(event.type)
      if (set) {
        for (const listener of set) {
          set.delete(listener)
          listener(event)
        }
      }
      return true
    },
  }

  return { frameDoc, frameWindow }
}

describe('buildPdfPrintCss', () => {
  it('sets exact page dimensions for mixed-size pages with zero margin', () => {
    const css = buildPdfPrintCss(samplePages)
    expect(css).toContain('@page { size: 595.28pt 841.89pt; margin: 0; }')
    expect(css).toContain('@page p0 { size: 595.28pt 841.89pt; margin: 0; }')
    expect(css).toContain('@page p1 { size: 841.89pt 595.28pt; margin: 0; }')
    expect(css).toContain('break-after: page')
    expect(css).toContain('break-after: auto')
  })
})

describe('PrintOutput', () => {
  let originalWindowPrint: typeof window.print
  let windowPrintSpy: ReturnType<typeof vi.fn>
  let createObjectURL: ReturnType<typeof vi.spyOn>
  let revokeObjectURL: ReturnType<typeof vi.spyOn>
  let originalCreateElement: typeof document.createElement
  let urlCounter = 0

  beforeEach(() => {
    ensureObjectUrlApi()
    originalWindowPrint = window.print
    originalCreateElement = document.createElement.bind(document)
    windowPrintSpy = vi.fn()
    window.print = windowPrintSpy as unknown as typeof window.print
    urlCounter = 0
    createObjectURL = vi
      .spyOn(URL, 'createObjectURL')
      .mockImplementation(() => {
        urlCounter += 1
        return `blob:print-page-${urlCounter}`
      })
    revokeObjectURL = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => undefined)
  })

  afterEach(() => {
    document.createElement = originalCreateElement
    window.print = originalWindowPrint
    createObjectURL.mockRestore()
    revokeObjectURL.mockRestore()
    for (const frame of document.querySelectorAll('iframe')) {
      frame.remove()
    }
  })

  function installFakeIframe(printFn: (() => void) | undefined) {
    const { frameDoc, frameWindow } = createFakeFrame(printFn)
    document.createElement = ((
      tagName: string,
      options?: ElementCreationOptions,
    ) => {
      const element = originalCreateElement(tagName, options)
      if (tagName.toLowerCase() === 'iframe') {
        Object.defineProperty(element, 'contentDocument', {
          configurable: true,
          value: frameDoc,
        })
        Object.defineProperty(element, 'contentWindow', {
          configurable: true,
          value: frameWindow,
        })
      }
      return element
    }) as typeof document.createElement
    return { frameDoc, frameWindow }
  }

  it('prints the finished PDF Blob pages in a hidden iframe and never calls window.print()', async () => {
    const framePrint = vi.fn()
    const { frameDoc, frameWindow } = installFakeIframe(framePrint)
    const renderPages = vi.fn(async (blob: Blob) => {
      expect(blob).toBe(sampleBlob)
      return samplePages
    })

    render(
      <PrintOutput
        ready={true}
        getBlob={() => sampleBlob}
        printOptions={{ renderPages }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Print PDF' }))

    await waitFor(() => {
      expect(framePrint).toHaveBeenCalledTimes(1)
    })

    expect(renderPages).toHaveBeenCalledTimes(1)
    expect(windowPrintSpy).not.toHaveBeenCalled()

    const iframe = document.querySelector('iframe')
    expect(iframe).not.toBeNull()
    expect(iframe?.getAttribute('src')).toBeNull()
    expect(iframe?.getAttribute('aria-hidden')).toBe('true')

    const images = frameDoc.querySelectorAll('img')
    expect(images.length).toBe(2)
    expect(images[0]?.getAttribute('src')).toBe('blob:print-page-1')
    expect(images[0]?.style.width).toBe('595.28pt')
    expect(images[0]?.style.height).toBe('841.89pt')
    expect(images[0]?.style.page).toBe('p0')
    expect(images[1]?.getAttribute('src')).toBe('blob:print-page-2')
    expect(images[1]?.style.width).toBe('841.89pt')
    expect(images[1]?.style.height).toBe('595.28pt')
    expect(images[1]?.style.page).toBe('p1')

    expect(frameDoc.querySelector('style')?.textContent).toContain(
      '@page p1 { size: 841.89pt 595.28pt; margin: 0; }',
    )

    act(() => {
      frameWindow.dispatchEvent(new Event('afterprint'))
    })
    expect(document.querySelector('iframe')).toBeNull()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:print-page-1')
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:print-page-2')
  })

  it('revokes page Blob URLs and removes the iframe after the fallback timeout', async () => {
    vi.useFakeTimers()
    const framePrint = vi.fn()
    installFakeIframe(framePrint)

    render(
      <PrintOutput
        ready={true}
        getBlob={() => sampleBlob}
        printOptions={{
          renderPages: async () => samplePages,
          cleanupDelayMs: 5_000,
        }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Print PDF' }))

    await waitFor(() => {
      expect(framePrint).toHaveBeenCalledTimes(1)
    })
    expect(document.querySelector('iframe')).not.toBeNull()
    expect(revokeObjectURL).not.toHaveBeenCalled()

    vi.advanceTimersByTime(5_000)
    expect(document.querySelector('iframe')).toBeNull()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:print-page-1')
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:print-page-2')

    vi.useRealTimers()
  })

  it('shows an error pointing to Download and never calls window.print() when printing fails', async () => {
    render(
      <PrintOutput
        ready={true}
        getBlob={() => sampleBlob}
        printOptions={{
          renderPages: async () => {
            throw new Error('decode failed')
          },
        }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Print PDF' }))

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe(
      'The PDF could not be printed. Download the PDF to print it.',
    )
    expect(windowPrintSpy).not.toHaveBeenCalled()
    expect(document.querySelector('iframe')).toBeNull()
  })

  it('shows an error pointing to Download and never calls window.print() when iframe printing is unsupported', async () => {
    installFakeIframe(undefined)

    render(
      <PrintOutput
        ready={true}
        getBlob={() => sampleBlob}
        printOptions={{ renderPages: async () => samplePages }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Print PDF' }))

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe(
      'Printing is not supported in this browser. Download the PDF to print it.',
    )
    expect(windowPrintSpy).not.toHaveBeenCalled()
    expect(document.querySelector('iframe')).toBeNull()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:print-page-1')
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:print-page-2')
  })

  it('removes the iframe and revokes Blob URLs when unmounted after printing', async () => {
    const framePrint = vi.fn()
    installFakeIframe(framePrint)

    const { unmount } = render(
      <PrintOutput
        ready={true}
        getBlob={() => sampleBlob}
        printOptions={{ renderPages: async () => samplePages }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Print PDF' }))

    await waitFor(() => {
      expect(framePrint).toHaveBeenCalledTimes(1)
    })
    expect(document.querySelector('iframe')).not.toBeNull()

    unmount()
    expect(document.querySelector('iframe')).toBeNull()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:print-page-1')
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:print-page-2')
  })

  it('aborts an in-flight render without printing when unmounted', async () => {
    const deferred: { resolve: ((pages: PrintedPdfPage[]) => void) | null } = {
      resolve: null,
    }
    let receivedSignal: AbortSignal | undefined
    const renderPages = vi.fn(
      (_blob: Blob, signal?: AbortSignal) =>
        new Promise<PrintedPdfPage[]>((resolve) => {
          receivedSignal = signal
          deferred.resolve = resolve
        }),
    )

    const { unmount } = render(
      <PrintOutput
        ready={true}
        getBlob={() => sampleBlob}
        printOptions={{ renderPages }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Print PDF' }))
    expect(receivedSignal?.aborted).toBe(false)

    unmount()
    expect(receivedSignal?.aborted).toBe(true)

    deferred.resolve?.(samplePages)
    await Promise.resolve()
    expect(document.querySelector('iframe')).toBeNull()
    expect(windowPrintSpy).not.toHaveBeenCalled()
  })
})
