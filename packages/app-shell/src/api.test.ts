import { afterEach, describe, expect, it } from 'bun:test'
import { z } from 'zod'
import { vi } from '../../../scripts/test/vitest-compat'
import { apiFetch, apiFetchValidated } from './api'

function mockResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => body,
  } as Response
}

describe('apiFetch', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('does not override multipart content type with JSON', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(mockResponse({ document: {} }))
    const form = new FormData()
    form.set('file', new File(['text'], 'source.txt', { type: 'text/plain' }))

    await apiFetch('/api/redaction-runs', { method: 'POST', body: form })

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined
    expect(new Headers(init?.headers).get('content-type')).toBeNull()
  })

  it('apiFetchValidated fails loudly when the response violates the schema', async () => {
    const schema = z.object({ id: z.string(), count: z.number() })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      mockResponse({ id: 'item_1', count: 'not-a-number' }),
    )

    await expect(
      apiFetchValidated('/api/items/item_1', schema),
    ).rejects.toThrow(
      'API response for /api/items/item_1 failed schema validation:',
    )
  })
})
