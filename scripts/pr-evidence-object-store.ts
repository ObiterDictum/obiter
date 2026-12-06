import { S3Client } from 'bun'

function storageFailure(operation: string, status?: number): Error {
  return new Error(
    status === undefined
      ? `private evidence storage ${operation} failed before an HTTP response`
      : `private evidence storage ${operation} failed with HTTP ${status}`,
  )
}

const requestTimeoutMs = 60_000

async function storageRequest(input: {
  client: S3Client
  key: string
  method: 'GET' | 'PUT'
  operation: string
  body?: Uint8Array<ArrayBuffer>
}): Promise<Response> {
  let url: string
  try {
    url = input.client.presign(input.key, {
      method: input.method,
      expiresIn: 300,
    })
  } catch {
    throw storageFailure(input.operation)
  }
  const headers: Record<string, string> = {}
  if (input.method === 'PUT') headers['content-type'] = Bun.file(input.key).type
  let response: Response
  try {
    response = await fetch(url, {
      method: input.method,
      body: input.body,
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(requestTimeoutMs),
    })
  } catch {
    throw storageFailure(input.operation)
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined)
    throw storageFailure(input.operation, response.status)
  }
  return response
}

export async function putObject(
  client: S3Client,
  key: string,
  bytes: Uint8Array<ArrayBuffer>,
  operation: string,
): Promise<void> {
  const response = await storageRequest({
    client,
    key,
    method: 'PUT',
    operation,
    body: bytes,
  })
  await response.body?.cancel().catch(() => undefined)
}

export async function readStreamLimited(input: {
  stream: ReadableStream<Uint8Array>
  limit: number
  limitError: () => Error
  readFailure: string
}): Promise<Uint8Array<ArrayBuffer>> {
  const reader = input.stream.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  let overLimit = false
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > input.limit) {
        overLimit = true
        await reader.cancel().catch(() => undefined)
        break
      }
      chunks.push(value)
    }
  } catch {
    throw new Error(input.readFailure)
  } finally {
    reader.releaseLock()
  }
  if (overLimit) throw input.limitError()
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

export async function getObject(input: {
  client: S3Client
  key: string
  limit: number
  limitError: () => Error
  operation: string
}): Promise<Uint8Array<ArrayBuffer>> {
  const response = await storageRequest({
    client: input.client,
    key: input.key,
    method: 'GET',
    operation: input.operation,
  })
  if (!response.body) throw storageFailure(input.operation)
  return readStreamLimited({
    stream: response.body,
    limit: input.limit,
    limitError: input.limitError,
    readFailure: `private evidence storage ${input.operation} failed before a complete HTTP response`,
  })
}
