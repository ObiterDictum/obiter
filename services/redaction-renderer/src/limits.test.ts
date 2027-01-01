import { describe, expect, it } from 'bun:test'
import { Readable } from 'node:stream'
import { RendererFailure } from './renderer'
import { readStreamBody } from './server'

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
