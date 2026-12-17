import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type BrowserContext, type Page } from 'playwright'
import {
  parseDocx,
  readPackageImageParts,
  serialiseModelJson,
} from '@obiter/ooxml'
import type { RedactionRendererErrorCode } from './contract'
import type { DocumentRenderResult } from './browser-entry'
import { RENDERER_LIMITS, type RendererLimits } from './limits'
import type { RendererAssets } from './assets'

export class RendererFailure extends Error {
  constructor(readonly code: RedactionRendererErrorCode) {
    super(code)
    this.name = 'RendererFailure'
  }
}

export interface DocxRenderer {
  readonly ready: boolean
  render(docx: Uint8Array, signal?: AbortSignal): Promise<Uint8Array>
  close(): Promise<void>
}

export interface DocxRendererConfig {
  assets: RendererAssets
  limits?: RendererLimits
  baseTempDir?: string
}

interface RenderImageEntry {
  contentType: string
  bytes: Uint8Array
}

interface RenderSlot {
  page: Page
  stuck: boolean
  images: Map<string, RenderImageEntry>
}

const RENDER_SHELL_HTML =
  '<!doctype html><html><head><meta charset="utf-8"><title>Obiter document renderer</title></head><body></body></html>'

const RENDER_IMAGE_URL_PREFIX = 'http://obiter-render.local/images/'

const CHROMIUM_ARGS = [
  '--disable-dev-shm-usage',
  '--disable-background-networking',
  '--disable-component-update',
  '--host-resolver-rules=MAP * ~NOTFOUND',
  '--proxy-server=127.0.0.1:9',
]

const RENDERABLE_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/bmp',
  'image/webp',
  'image/svg+xml',
])

async function runBrowserRender(input: {
  modelJson: string
  imageUrls: Record<string, string>
}): Promise<DocumentRenderResult> {
  const render = window.__obiterRenderDocument
  if (!render) throw new Error('The renderer page is not warmed.')
  return await render(JSON.parse(input.modelJson), input.imageUrls)
}

export async function createDocxRenderer(
  config: DocxRendererConfig,
): Promise<DocxRenderer> {
  const limits = config.limits ?? RENDERER_LIMITS
  const poolSize = Math.max(1, limits.maxConcurrentRenders)
  const baseDir = config.baseTempDir
    ? await prepareFixedDir(config.baseTempDir)
    : await mkdtemp(join(tmpdir(), 'obiter-render-'))
  const context = await chromium.launchPersistentContext(
    join(baseDir, 'chromium-profile'),
    {
      headless: true,
      args: [
        ...CHROMIUM_ARGS,
        `--js-flags=--max-old-space-size=${limits.browserHeapMb}`,
      ],
    },
  )
  let allSlots: RenderSlot[]
  try {
    allSlots = await Promise.all(
      Array.from({ length: poolSize }, () =>
        createWarmSlot(context, config.assets),
      ),
    )
  } catch (error) {
    await context.close().catch(() => undefined)
    await rm(baseDir, { recursive: true, force: true })
    throw error
  }
  const availableSlots = [...allSlots]
  const queue = createRenderQueue(
    limits.maxQueuedRenders,
    limits.queueWaitTimeoutMs,
    poolSize,
  )
  let ready = true

  async function discardSlot(slot: RenderSlot): Promise<void> {
    slot.images.clear()
    await slot.page.close().catch(() => undefined)
    slot.page = await createWarmPage(context, config.assets, slot.images)
    slot.stuck = false
  }

  async function resetSlot(slot: RenderSlot): Promise<void> {
    if (slot.stuck || slot.page.isClosed()) {
      await discardSlot(slot)
      return
    }
    try {
      await slot.page.evaluate(() => {
        window.__obiterResetDocument?.()
        document.body.replaceChildren()
      })
    } catch {
      await discardSlot(slot)
    }
  }

  async function ensureSlot(slot: RenderSlot): Promise<void> {
    if (slot.stuck || slot.page.isClosed()) await discardSlot(slot)
  }

  return {
    get ready() {
      return ready
    },

    async render(docx, signal) {
      if (!ready) throw new RendererFailure('not_ready')
      if (signal?.aborted) throw new RendererFailure('render_cancelled')
      if (docx.byteLength > limits.maxInputBytes) {
        throw new RendererFailure('input_too_large')
      }
      await queue.acquire()
      const slot = availableSlots.pop()
      if (!slot) {
        queue.release()
        throw new RendererFailure('not_ready')
      }
      try {
        if (!ready) throw new RendererFailure('not_ready')
        const deadline = Date.now() + limits.renderTimeoutMs
        await ensureSlot(slot)
        if (signal?.aborted) throw new RendererFailure('render_cancelled')
        const stored = Buffer.from(
          docx.buffer,
          docx.byteOffset,
          docx.byteLength,
        )
        const modelJson = serialiseModelJson(await parseDocxInput(stored))
        const imageUrls = await stageImages(stored, randomUUID(), slot.images)
        if (signal?.aborted) throw new RendererFailure('render_cancelled')
        const evaluateBudgetMs = remainingBudgetMs(deadline)
        const result = await raceRender(
          slot.page.evaluate(runBrowserRender, { modelJson, imageUrls }),
          evaluateBudgetMs,
          signal,
          () => {
            slot.stuck = true
          },
        )
        assertRenderable(result, limits)
        if (signal?.aborted) throw new RendererFailure('render_cancelled')
        const pdfBudgetMs = remainingBudgetMs(deadline)
        const pdf = await raceRender(
          slot.page.pdf({ printBackground: true, preferCSSPageSize: true }),
          pdfBudgetMs,
          signal,
          () => {
            slot.stuck = true
          },
        )
        if (pdf.subarray(0, 5).toString('latin1') !== '%PDF-') {
          throw new RendererFailure('render_failed')
        }
        return new Uint8Array(pdf)
      } finally {
        slot.images.clear()
        if (ready) {
          try {
            await resetSlot(slot)
          } catch {
            slot.stuck = true
          }
        }
        availableSlots.push(slot)
        queue.release()
      }
    },

    async close() {
      ready = false
      await Promise.all(
        allSlots.map((slot) => slot.page.close().catch(() => undefined)),
      )
      await context.close().catch(() => undefined)
      await rm(baseDir, { recursive: true, force: true })
    },
  }
}

async function prepareFixedDir(directory: string) {
  await mkdir(directory, { recursive: true, mode: 0o700 })
  return directory
}

async function createWarmSlot(
  context: BrowserContext,
  assets: RendererAssets,
): Promise<RenderSlot> {
  const images = new Map<string, RenderImageEntry>()
  const page = await createWarmPage(context, assets, images)
  return { page, stuck: false, images }
}

async function createWarmPage(
  context: BrowserContext,
  assets: RendererAssets,
  images: Map<string, RenderImageEntry>,
): Promise<Page> {
  const page = await context.newPage()
  await page.route('**/*', async (route) => {
    const url = route.request().url()
    if (url.startsWith(RENDER_IMAGE_URL_PREFIX)) {
      const entry = images.get(url)
      if (entry) {
        await route
          .fulfill({
            status: 200,
            contentType: entry.contentType,
            headers: { 'cache-control': 'no-store' },
            body: Buffer.from(
              entry.bytes.buffer,
              entry.bytes.byteOffset,
              entry.bytes.byteLength,
            ),
          })
          .catch(() => undefined)
        return
      }
    }
    await route.abort('blockedbyclient').catch(() => undefined)
  })
  await page.setContent(RENDER_SHELL_HTML, { waitUntil: 'load' })
  await page.addStyleTag({ content: assets.css })
  await page.addScriptTag({ content: assets.script })
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  return page
}

async function parseDocxInput(bytes: Uint8Array) {
  try {
    return await parseDocx(bytes)
  } catch {
    throw new RendererFailure('invalid_docx')
  }
}

async function stageImages(
  bytes: Uint8Array,
  renderId: string,
  target: Map<string, RenderImageEntry>,
): Promise<Record<string, string>> {
  target.clear()
  const parts = await readPackageImageParts(bytes)
  const urls: Record<string, string> = {}
  for (const [name, part] of parts) {
    if (!RENDERABLE_IMAGE_TYPES.has(part.contentType)) continue
    const url = `${RENDER_IMAGE_URL_PREFIX}${renderId}/${encodeURIComponent(name)}`
    target.set(url, { contentType: part.contentType, bytes: part.bytes })
    urls[name] = url
  }
  return urls
}

function assertRenderable(
  result: DocumentRenderResult,
  limits: RendererLimits,
) {
  if (
    result.pageCount < 1 ||
    !Number.isFinite(result.widthPx) ||
    result.widthPx <= 0 ||
    !Number.isFinite(result.heightPx) ||
    result.heightPx <= 0
  ) {
    throw new RendererFailure('unsupported_document')
  }
  if (result.pageCount > limits.maxPages) {
    throw new RendererFailure('too_many_pages')
  }
}

export function remainingBudgetMs(
  deadline: number,
  now: () => number = Date.now,
): number {
  const remaining = deadline - now()
  if (remaining <= 0) throw new RendererFailure('render_timeout')
  return remaining
}

export function raceRender<T>(
  work: Promise<T>,
  timeoutMs: number,
  signal: AbortSignal | undefined,
  onBound: () => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const onAbort = () => {
      onBound()
      settle(() => reject(new RendererFailure('render_cancelled')))
    }
    const settle = (finish: () => void) => {
      if (timer === undefined) return
      clearTimeout(timer)
      timer = undefined
      signal?.removeEventListener('abort', onAbort)
      finish()
    }
    if (signal?.aborted) {
      onBound()
      work.then(
        () => undefined,
        () => undefined,
      )
      reject(new RendererFailure('render_cancelled'))
      return
    }
    if (timeoutMs <= 0) {
      onBound()
      work.then(
        () => undefined,
        () => undefined,
      )
      reject(new RendererFailure('render_timeout'))
      return
    }
    timer = setTimeout(() => {
      onBound()
      settle(() => reject(new RendererFailure('render_timeout')))
    }, timeoutMs)
    signal?.addEventListener('abort', onAbort, { once: true })
    work.then(
      (value) => settle(() => resolve(value)),
      (error: unknown) => settle(() => reject(error)),
    )
  })
}

export function createRenderQueue(
  maxWaiting: number,
  waitTimeoutMs: number,
  maxConcurrency = 1,
) {
  const capacity = Math.max(1, maxConcurrency)
  let activeCount = 0
  const waiters: Array<() => void> = []
  return {
    acquire(): Promise<void> {
      if (activeCount < capacity) {
        activeCount += 1
        return Promise.resolve()
      }
      if (waiters.length >= maxWaiting) {
        return Promise.reject(new RendererFailure('at_capacity'))
      }
      return new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          const index = waiters.indexOf(grant)
          if (index !== -1) waiters.splice(index, 1)
          reject(new RendererFailure('at_capacity'))
        }, waitTimeoutMs)
        const grant = () => {
          clearTimeout(timer)
          resolve()
        }
        waiters.push(grant)
      })
    },
    release() {
      const next = waiters.shift()
      if (next) next()
      else activeCount = Math.max(0, activeCount - 1)
    },
  }
}
