export interface PrintedPdfPage {
  blob: Blob
  widthPt: number
  heightPt: number
}

export type PrintPdfOutcome =
  | { status: 'printed'; cleanup: () => void }
  | { status: 'unsupported' }
  | { status: 'failed'; message: string }
  | { status: 'aborted' }

export interface PrintPdfOptions {
  signal?: AbortSignal
  renderPages?: (blob: Blob, signal?: AbortSignal) => Promise<PrintedPdfPage[]>
  cleanupDelayMs?: number
}

const DEFAULT_PRINT_CLEANUP_DELAY_MS = 60_000
const MAX_PRINT_CANVAS_SIDE = 3200
const TARGET_PRINT_SCALE = 3

function printScale(widthPt: number, heightPt: number): number {
  const longestSide = Math.max(widthPt, heightPt, 1)
  return Math.min(
    TARGET_PRINT_SCALE,
    Math.max(1, MAX_PRINT_CANVAS_SIDE / longestSide),
  )
}

function formatPt(value: number): string {
  return `${Number(value.toFixed(2))}pt`
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob)
        return
      }
      reject(new Error('Could not render PDF page for printing.'))
    }, 'image/png')
  })
}

async function renderPdfPages(
  blob: Blob,
  signal?: AbortSignal,
): Promise<PrintedPdfPage[]> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString()

  const buffer = await blob.arrayBuffer()
  if (signal?.aborted) return []

  const pdf = await pdfjs.getDocument({
    data: Uint8Array.from(new Uint8Array(buffer)),
  }).promise

  const pages: PrintedPdfPage[] = []
  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      if (signal?.aborted) return []
      const page = await pdf.getPage(pageNumber)
      const baseViewport = page.getViewport({ scale: 1 })
      const scale = printScale(baseViewport.width, baseViewport.height)
      const viewport = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const context = canvas.getContext('2d')
      if (!context) {
        canvas.width = 0
        canvas.height = 0
        throw new Error('Canvas context unavailable for printing.')
      }
      try {
        await page.render({ canvasContext: context, viewport, canvas }).promise
        if (signal?.aborted) return []
        const pageBlob = await canvasToPngBlob(canvas)
        pages.push({
          blob: pageBlob,
          widthPt: baseViewport.width,
          heightPt: baseViewport.height,
        })
      } finally {
        canvas.width = 0
        canvas.height = 0
      }
    }
    return pages
  } finally {
    void pdf.destroy()
  }
}

export function buildPdfPrintCss(pages: readonly PrintedPdfPage[]): string {
  const first = pages[0]
  const defaultPageRule = first
    ? `@page { size: ${formatPt(first.widthPt)} ${formatPt(first.heightPt)}; margin: 0; }`
    : '@page { margin: 0; }'
  const pageRules = pages.map(
    (page, index) =>
      `@page p${index} { size: ${formatPt(page.widthPt)} ${formatPt(page.heightPt)}; margin: 0; }`,
  )
  return [
    defaultPageRule,
    ...pageRules,
    'html, body { margin: 0; padding: 0; background: #fff; }',
    'img { display: block; break-after: page; page-break-after: always; }',
    'img:last-child { break-after: auto; page-break-after: auto; }',
  ].join('\n')
}

function waitForImage(img: HTMLImageElement): Promise<void> {
  if (img.complete && img.naturalWidth > 0) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const onLoad = () => {
      img.removeEventListener('load', onLoad)
      img.removeEventListener('error', onError)
      resolve()
    }
    const onError = () => {
      img.removeEventListener('load', onLoad)
      img.removeEventListener('error', onError)
      reject(new Error('Could not load rendered PDF page for printing.'))
    }
    img.addEventListener('load', onLoad)
    img.addEventListener('error', onError)
  })
}

export async function printPdfBlob(
  blob: Blob,
  options: PrintPdfOptions = {},
): Promise<PrintPdfOutcome> {
  if (typeof document === 'undefined') return { status: 'unsupported' }
  const {
    signal,
    renderPages = renderPdfPages,
    cleanupDelayMs = DEFAULT_PRINT_CLEANUP_DELAY_MS,
  } = options

  let iframe: HTMLIFrameElement | null = null
  let timerId: ReturnType<typeof setTimeout> | null = null
  let cleaned = false
  const blobUrls: string[] = []

  const cleanup = () => {
    if (cleaned) return
    cleaned = true
    if (timerId !== null) {
      clearTimeout(timerId)
      timerId = null
    }
    signal?.removeEventListener('abort', cleanup)
    for (const url of blobUrls) {
      URL.revokeObjectURL(url)
    }
    blobUrls.length = 0
    if (iframe) {
      iframe.remove()
      iframe = null
    }
  }

  signal?.addEventListener('abort', cleanup, { once: true })

  try {
    const pages = await renderPages(blob, signal)
    if (signal?.aborted) {
      cleanup()
      return { status: 'aborted' }
    }
    if (pages.length === 0) {
      cleanup()
      return { status: 'failed', message: 'The PDF contains no pages.' }
    }

    iframe = document.createElement('iframe')
    iframe.setAttribute('aria-hidden', 'true')
    iframe.setAttribute('tabindex', '-1')
    iframe.setAttribute('title', 'PDF print frame')
    iframe.style.position = 'fixed'
    iframe.style.right = '0'
    iframe.style.bottom = '0'
    iframe.style.width = '0'
    iframe.style.height = '0'
    iframe.style.border = '0'
    iframe.style.visibility = 'hidden'
    document.body.appendChild(iframe)

    const frameWindow = iframe.contentWindow
    const frameDoc = iframe.contentDocument
    if (!frameWindow || !frameDoc || !frameDoc.head || !frameDoc.body) {
      cleanup()
      return { status: 'unsupported' }
    }

    frameDoc.title = 'PDF print'

    const style = frameDoc.createElement('style')
    style.textContent = buildPdfPrintCss(pages)
    frameDoc.head.appendChild(style)

    const loadPromises: Promise<void>[] = []
    for (const [index, page] of pages.entries()) {
      const url = URL.createObjectURL(page.blob)
      blobUrls.push(url)
      const img = frameDoc.createElement('img')
      img.alt = ''
      img.src = url
      img.style.page = `p${index}`
      img.style.width = formatPt(page.widthPt)
      img.style.height = formatPt(page.heightPt)
      loadPromises.push(waitForImage(img))
      frameDoc.body.appendChild(img)
    }

    await Promise.all(loadPromises)
    if (signal?.aborted) {
      cleanup()
      return { status: 'aborted' }
    }

    if (typeof frameWindow.print !== 'function') {
      cleanup()
      return { status: 'unsupported' }
    }

    frameWindow.addEventListener('afterprint', cleanup, { once: true })
    timerId = setTimeout(cleanup, cleanupDelayMs)
    frameWindow.focus?.()
    frameWindow.print()
    return { status: 'printed', cleanup }
  } catch (error) {
    cleanup()
    if (signal?.aborted) return { status: 'aborted' }
    return {
      status: 'failed',
      message:
        error instanceof Error && error.message.length > 0
          ? error.message
          : 'The PDF could not be printed.',
    }
  }
}
