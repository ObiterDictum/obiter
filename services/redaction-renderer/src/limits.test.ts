import { describe, expect, it } from 'bun:test'
import { Readable } from 'node:stream'
import {
  REDACTION_RENDERER_ERROR_CODES,
  REDACTION_RENDERER_WORST_CASE_MS,
} from './contract'
import { RENDERER_LIMITS } from './limits'
import {
  createRenderQueue,
  raceRender,
  remainingBudgetMs,
  RendererFailure,
} from './renderer'
import {
  messageForErrorCode,
  readStreamBody,
  statusForErrorCode,
} from './server'

describe('renderer body limits', () => {
  it('reads a body under the ceiling', async () => {
    const body = await readStreamBody(
      Readable.from([new Uint8Array([1, 2]), new Uint8Array([3])]),
      8,
    )
    expect([...body]).toEqual([1, 2, 3])
  })

  it('refuses a body that crosses the ceiling', async () => {
    let code: string | undefined
    try {
      await readStreamBody(Readable.from([new Uint8Array(9)]), 8)
    } catch (error) {
      if (error instanceof RendererFailure) code = error.code
    }
    expect(code).toBe('input_too_large')
  })
})

describe('renderer failure mapping', () => {
  it('maps every error code to a client status and a safe message', () => {
    for (const code of REDACTION_RENDERER_ERROR_CODES) {
      const status = statusForErrorCode(code)
      expect(status).toBeGreaterThanOrEqual(400)
      expect(status).toBeLessThan(600)
      expect(messageForErrorCode(code).length).toBeGreaterThan(0)
    }
  })
})

describe('render queue', () => {
  it('grants a waiter when the active render releases the slot', async () => {
    const queue = createRenderQueue(4, 1_000)
    await queue.acquire()
    const waiter = queue.acquire()
    queue.release()
    await waiter
  })

  it('rejects a waiter that cannot start within the wait bound', async () => {
    const queue = createRenderQueue(4, 20)
    await queue.acquire()
    let code: string | undefined
    try {
      await queue.acquire()
    } catch (error) {
      if (error instanceof RendererFailure) code = error.code
    }
    expect(code).toBe('at_capacity')
  })

  it('refuses a waiter once the bounded queue is full', async () => {
    const queue = createRenderQueue(1, 1_000)
    await queue.acquire()
    const first = queue.acquire()
    let code: string | undefined
    try {
      await queue.acquire()
    } catch (error) {
      if (error instanceof RendererFailure) code = error.code
    }
    expect(code).toBe('at_capacity')
    queue.release()
    await first
  })

  it('runs up to maxConcurrentRenders in parallel before queuing waiters', async () => {
    const queue = createRenderQueue(1, 1_000, 2)
    await queue.acquire()
    await queue.acquire()
    let thirdGranted = false
    const third = queue.acquire().then(() => {
      thirdGranted = true
    })
    await Promise.resolve()
    expect(thirdGranted).toBe(false)
    let overflowCode: string | undefined
    try {
      await queue.acquire()
    } catch (error) {
      if (error instanceof RendererFailure) overflowCode = error.code
    }
    expect(overflowCode).toBe('at_capacity')
    queue.release()
    await third
    expect(thirdGranted).toBe(true)
    queue.release()
    queue.release()
    await queue.acquire()
    await queue.acquire()
    queue.release()
    queue.release()
  })
})

describe('render deadline', () => {
  it('enforces one end-to-end deadline across stages instead of doubling the timeout', async () => {
    const budgetMs = 60
    const deadline = Date.now() + budgetMs
    let bounded = false
    await raceRender(
      new Promise<void>((resolve) => {
        setTimeout(resolve, 35)
      }),
      remainingBudgetMs(deadline),
      undefined,
      () => {
        bounded = true
      },
    )
    expect(bounded).toBe(false)
    let code: string | undefined
    try {
      const stageTwoBudgetMs = remainingBudgetMs(deadline)
      await raceRender(
        new Promise<void>((resolve) => {
          setTimeout(resolve, 50)
        }),
        stageTwoBudgetMs,
        undefined,
        () => {
          bounded = true
        },
      )
    } catch (error) {
      if (error instanceof RendererFailure) code = error.code
    }
    expect(code).toBe('render_timeout')
    expect(bounded).toBe(true)
  })

  it('rejects immediately when the deadline has already elapsed', () => {
    let code: string | undefined
    try {
      remainingBudgetMs(100, () => 100)
    } catch (error) {
      if (error instanceof RendererFailure) code = error.code
    }
    expect(code).toBe('render_timeout')
  })

  it('aligns REDACTION_RENDERER_WORST_CASE_MS with queue wait plus one render timeout', () => {
    expect(REDACTION_RENDERER_WORST_CASE_MS).toBe(
      RENDERER_LIMITS.queueWaitTimeoutMs + RENDERER_LIMITS.renderTimeoutMs,
    )
  })
})
