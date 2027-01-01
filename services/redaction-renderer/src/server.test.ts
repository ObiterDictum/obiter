import { afterEach, describe, expect, it } from 'bun:test'
import { request as httpRequest, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import {
  createRedactionRendererClient,
  REDACTION_RENDER_DOCX_CONTENT_TYPE,
} from './contract'
import { RENDERER_LIMITS, type RendererLimits } from './limits'
import { type DocxRenderer } from './renderer'
import { createRendererServer, type RendererLogEvent } from './server'

const PDF_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31])

function stubRenderer(overrides: Partial<DocxRenderer> = {}): DocxRenderer {
  return {
    ready: true,
    render: async () => PDF_BYTES,
    close: async () => undefined,
    ...overrides,
  }
}

const servers: Server[] = []

async function startServer(
  getRenderer: () => DocxRenderer | null,
  limits: RendererLimits = RENDERER_LIMITS,
  log?: (event: RendererLogEvent) => void,
  authToken?: string,
) {
  const server = createRendererServer({ getRenderer, limits, log, authToken })
  servers.push(server)
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  )
  const address = server.address() as AddressInfo
  return `http://127.0.0.1:${address.port}`
}

afterEach(async () => {
  await Promise.all(
    servers
      .splice(0)
      .map(
        (server) =>
          new Promise<void>((resolve) => server.close(() => resolve())),
      ),
  )
})

function postDocx(baseUrl: string, body: Uint8Array, contentType?: string) {
  return fetch(`${baseUrl}/render`, {
    method: 'POST',
    headers: {
      'content-type': contentType ?? REDACTION_RENDER_DOCX_CONTENT_TYPE,
    },
    body: new Uint8Array(body),
  })
}

describe('redaction renderer HTTP surface', () => {
  it('returns PDF bytes for a DOCX body', async () => {
    const baseUrl = await startServer(() => stubRenderer())
    const response = await postDocx(baseUrl, new Uint8Array([1, 2, 3]))
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/pdf')
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PDF_BYTES)
  })

  it('refuses a body above the byte ceiling', async () => {
    const baseUrl = await startServer(() => stubRenderer(), {
      ...RENDERER_LIMITS,
      maxInputBytes: 4,
    })
    const response = await postDocx(baseUrl, new Uint8Array(32))
    expect(response.status).toBe(413)
    const body = (await response.json()) as { error: { code: string } }
    expect(body.error.code).toBe('input_too_large')
  })

  it('requires a matching Bearer token on POST /render when authToken is configured', async () => {
    const token = 'test-renderer-secret-token'
    const baseUrl = await startServer(
      () => stubRenderer(),
      RENDERER_LIMITS,
      undefined,
      token,
    )

    const valid = await fetch(`${baseUrl}/render`, {
      method: 'POST',
      headers: {
        'content-type': REDACTION_RENDER_DOCX_CONTENT_TYPE,
        authorization: `Bearer ${token}`,
      },
      body: new Uint8Array([1, 2, 3]),
    })
    expect(valid.status).toBe(200)
    expect(new Uint8Array(await valid.arrayBuffer())).toEqual(PDF_BYTES)

    const client = createRedactionRendererClient({ baseUrl, authToken: token })
    expect(await client.renderSanitizedDocx(new Uint8Array([1]))).toEqual(
      PDF_BYTES,
    )

    for (const authHeader of [
      undefined,
      '',
      `Basic ${token}`,
      'Bearer wrong-token',
      `Bearer ${token}x`,
    ]) {
      const headers: Record<string, string> = {
        'content-type': REDACTION_RENDER_DOCX_CONTENT_TYPE,
      }
      if (authHeader !== undefined) headers.authorization = authHeader
      const rejected = await fetch(`${baseUrl}/render`, {
        method: 'POST',
        headers,
        body: new Uint8Array([1, 2, 3]),
      })
      expect(rejected.status).toBe(401)
      const body = (await rejected.json()) as { error: { code: string } }
      expect(body.error.code).toBe('unauthorized')
    }

    const health = await fetch(`${baseUrl}/health`)
    expect(health.status).toBe(200)
    const ready = await fetch(`${baseUrl}/ready`)
    expect(ready.status).toBe(200)
  })

  it('times out a stalled request body with 408 request_timeout', async () => {
    const baseUrl = await startServer(() => stubRenderer(), {
      ...RENDERER_LIMITS,
      requestBodyTimeoutMs: 50,
    })
    const url = new URL('/render', baseUrl)
    const result = await new Promise<{ status: number; body: string }>(
      (resolve, reject) => {
        const req = httpRequest(
          {
            hostname: url.hostname,
            port: Number(url.port),
            path: url.pathname,
            method: 'POST',
            headers: {
              'content-type': REDACTION_RENDER_DOCX_CONTENT_TYPE,
              'content-length': '1024',
            },
          },
          (res) => {
            const chunks: Buffer[] = []
            res.on('data', (chunk: Buffer) => chunks.push(chunk))
            res.on('end', () => {
              resolve({
                status: res.statusCode ?? 0,
                body: Buffer.concat(chunks).toString('utf8'),
              })
            })
          },
        )
        req.on('error', reject)
        req.write(new Uint8Array([1, 2]))
      },
    )
    expect(result.status).toBe(408)
    const parsed = JSON.parse(result.body) as { error: { code: string } }
    expect(parsed.error.code).toBe('request_timeout')
  })
})
