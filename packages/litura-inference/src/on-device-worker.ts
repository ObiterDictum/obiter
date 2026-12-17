import type { OnDeviceDetectOptions, OnDeviceDetectResult } from './on-device'

export type OnDeviceWorkerRequest = {
  readonly type: 'detect'
  readonly id: number
  readonly text: string
  readonly options?: OnDeviceDetectOptions
}

export type OnDeviceWorkerResponse =
  | {
      readonly type: 'result'
      readonly id: number
      readonly result: OnDeviceDetectResult
    }
  | {
      readonly type: 'error'
      readonly id: number
      readonly message: string
    }

export interface OnDeviceWorkerTransport {
  postMessage(message: OnDeviceWorkerRequest): void
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<OnDeviceWorkerResponse>) => void,
  ): void
  addEventListener(type: 'error', listener: (event: Event) => void): void
  removeEventListener(
    type: 'message',
    listener: (event: MessageEvent<OnDeviceWorkerResponse>) => void,
  ): void
  removeEventListener(type: 'error', listener: (event: Event) => void): void
  terminate(): void
}

export interface OnDeviceDetectCallOptions extends OnDeviceDetectOptions {
  readonly signal?: AbortSignal
}

export interface OnDeviceInferenceWorkerClient {
  detect(
    text: string,
    options?: OnDeviceDetectCallOptions,
  ): Promise<OnDeviceDetectResult>
  dispose(): void
}

function createAbortError(): Error {
  const error = new Error('On-device PII detection was aborted.')
  error.name = 'AbortError'
  return error
}

function createDefaultWorkerTransport(): OnDeviceWorkerTransport {
  if (typeof Worker === 'undefined') {
    throw new Error(
      'On-device inference worker requires a browser Worker environment.',
    )
  }
  return new Worker(new URL('./on-device.worker.ts', import.meta.url), {
    type: 'module',
  })
}

export function createOnDeviceInferenceWorker(
  createTransport: () => OnDeviceWorkerTransport = createDefaultWorkerTransport,
): OnDeviceInferenceWorkerClient {
  const worker = createTransport()
  const pending = new Map<
    number,
    {
      resolve: (result: OnDeviceDetectResult) => void
      reject: (error: Error) => void
      cleanup: () => void
    }
  >()
  let nextId = 1
  let disposed = false

  const failAll = (message: string) => {
    for (const entry of pending.values()) {
      entry.cleanup()
      entry.reject(new Error(message))
    }
    pending.clear()
  }

  const onMessage = (event: MessageEvent<OnDeviceWorkerResponse>) => {
    const response = event.data
    const entry = pending.get(response.id)
    if (!entry) return
    pending.delete(response.id)
    entry.cleanup()
    if (response.type === 'error') {
      entry.reject(new Error(response.message))
    } else {
      entry.resolve(response.result)
    }
  }

  const onError = () => {
    failAll('The on-device inference worker stopped unexpectedly.')
  }

  worker.addEventListener('message', onMessage)
  worker.addEventListener('error', onError)

  return {
    detect(text, options = {}) {
      if (disposed) {
        return Promise.reject(
          new Error('The on-device inference worker has been disposed.'),
        )
      }
      const { signal, ...detectOptions } = options
      if (signal?.aborted) {
        return Promise.reject(createAbortError())
      }
      return new Promise<OnDeviceDetectResult>((resolve, reject) => {
        const id = nextId
        nextId += 1
        const onAbort = () => {
          const entry = pending.get(id)
          if (!entry) return
          pending.delete(id)
          entry.cleanup()
          reject(createAbortError())
        }
        const cleanup = () => {
          signal?.removeEventListener('abort', onAbort)
        }
        if (signal) {
          signal.addEventListener('abort', onAbort, { once: true })
        }
        pending.set(id, { resolve, reject, cleanup })
        const request: OnDeviceWorkerRequest = {
          type: 'detect',
          id,
          text,
          ...(Object.keys(detectOptions).length > 0
            ? { options: detectOptions }
            : {}),
        }
        worker.postMessage(request)
      })
    },
    dispose() {
      if (disposed) return
      disposed = true
      worker.removeEventListener('message', onMessage)
      worker.removeEventListener('error', onError)
      failAll('The on-device inference worker was disposed.')
      worker.terminate()
    },
  }
}
