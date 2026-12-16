import { describe, expect, it } from 'bun:test'
import {
  DEFAULT_REDACTION_MODEL_ID,
  LITURA_17M_MODEL_ID,
  LITURA_17M_MODEL_REVISION,
} from './models'
import type { OnDeviceDetectResult } from './on-device'
import {
  createOnDeviceInferenceWorker,
  type OnDeviceWorkerRequest,
  type OnDeviceWorkerResponse,
  type OnDeviceWorkerTransport,
} from './on-device-worker'

class MockWorkerTransport implements OnDeviceWorkerTransport {
  readonly posted: OnDeviceWorkerRequest[] = []
  terminated = false
  private readonly messageListeners = new Set<
    (event: MessageEvent<OnDeviceWorkerResponse>) => void
  >()
  private readonly errorListeners = new Set<(event: Event) => void>()

  postMessage(message: OnDeviceWorkerRequest): void {
    this.posted.push(message)
  }

  addEventListener(
    type: 'message' | 'error',
    listener:
      | ((event: MessageEvent<OnDeviceWorkerResponse>) => void)
      | ((event: Event) => void),
  ): void {
    if (type === 'message') {
      this.messageListeners.add(
        listener as (event: MessageEvent<OnDeviceWorkerResponse>) => void,
      )
    } else {
      this.errorListeners.add(listener as (event: Event) => void)
    }
  }

  removeEventListener(
    type: 'message' | 'error',
    listener:
      | ((event: MessageEvent<OnDeviceWorkerResponse>) => void)
      | ((event: Event) => void),
  ): void {
    if (type === 'message') {
      this.messageListeners.delete(
        listener as (event: MessageEvent<OnDeviceWorkerResponse>) => void,
      )
    } else {
      this.errorListeners.delete(listener as (event: Event) => void)
    }
  }

  terminate(): void {
    this.terminated = true
  }

  emitMessage(data: OnDeviceWorkerResponse): void {
    const event = { data } as MessageEvent<OnDeviceWorkerResponse>
    for (const listener of this.messageListeners) listener(event)
  }

  emitError(): void {
    const event = new Event('error')
    for (const listener of this.errorListeners) listener(event)
  }
}

function sampleResult(text: string): OnDeviceDetectResult {
  return {
    spans: [
      {
        start: 0,
        end: text.length,
        label: 'GIVEN_NAME',
        text,
        source: 'ner',
        score: 0.99,
      },
    ],
    runtime: {
      model: LITURA_17M_MODEL_ID,
      modelId: DEFAULT_REDACTION_MODEL_ID,
      revision: LITURA_17M_MODEL_REVISION,
      device: 'wasm',
      dtype: 'q8',
      minScore: 0.5,
    },
  }
}

describe('createOnDeviceInferenceWorker', () => {
  it('correlates out-of-order responses by request id and strips AbortSignal', async () => {
    const transport = new MockWorkerTransport()
    const client = createOnDeviceInferenceWorker(() => transport)
    const controller = new AbortController()

    const first = client.detect('Alice Smith', {
      minScore: 0.7,
      signal: controller.signal,
    })
    const second = client.detect('Bob Jones')

    expect(transport.posted).toHaveLength(2)
    expect(transport.posted[0]).toEqual({
      type: 'detect',
      id: 1,
      text: 'Alice Smith',
      options: { minScore: 0.7 },
    })
    expect(transport.posted[1]).toEqual({
      type: 'detect',
      id: 2,
      text: 'Bob Jones',
    })

    const secondResult = sampleResult('Bob Jones')
    const firstResult = sampleResult('Alice Smith')
    transport.emitMessage({ type: 'result', id: 2, result: secondResult })
    transport.emitMessage({ type: 'result', id: 1, result: firstResult })

    expect(await second).toEqual(secondResult)
    expect(await first).toEqual(firstResult)
    client.dispose()
  })

  it('propagates worker error responses and worker error events', async () => {
    const transport = new MockWorkerTransport()
    const client = createOnDeviceInferenceWorker(() => transport)

    const failed = client.detect('Text')
    transport.emitMessage({
      type: 'error',
      id: 1,
      message: 'Model download failed.',
    })
    await expect(failed).rejects.toThrow('Model download failed.')

    const crashed = client.detect('More text')
    transport.emitError()
    await expect(crashed).rejects.toThrow(
      'The on-device inference worker stopped unexpectedly.',
    )

    client.dispose()
  })

  it('rejects aborted requests and ignores late responses for them', async () => {
    const transport = new MockWorkerTransport()
    const client = createOnDeviceInferenceWorker(() => transport)

    const preAborted = new AbortController()
    preAborted.abort()
    await expect(
      client.detect('Already aborted', { signal: preAborted.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(transport.posted).toHaveLength(0)

    const inFlight = new AbortController()
    const promise = client.detect('Cancel me', { signal: inFlight.signal })
    inFlight.abort()
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' })

    transport.emitMessage({
      type: 'result',
      id: 1,
      result: sampleResult('Cancel me'),
    })
    client.dispose()
  })

  it('rejects pending and future requests on dispose and terminates the worker', async () => {
    const transport = new MockWorkerTransport()
    const client = createOnDeviceInferenceWorker(() => transport)

    const pending = client.detect('Pending text')
    client.dispose()

    expect(transport.terminated).toBe(true)
    await expect(pending).rejects.toThrow(
      'The on-device inference worker was disposed.',
    )
    await expect(client.detect('After dispose')).rejects.toThrow(
      'The on-device inference worker has been disposed.',
    )
  })
})
