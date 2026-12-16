import { detectPiiOnDevice } from './on-device'
import type {
  OnDeviceWorkerRequest,
  OnDeviceWorkerResponse,
} from './on-device-worker'

interface InferenceWorkerScope {
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<OnDeviceWorkerRequest>) => void,
  ): void
  postMessage(message: OnDeviceWorkerResponse): void
}

declare const self: InferenceWorkerScope

async function handleRequest(
  request: OnDeviceWorkerRequest,
): Promise<OnDeviceWorkerResponse> {
  try {
    const result = await detectPiiOnDevice(request.text, request.options)
    return { type: 'result', id: request.id, result }
  } catch (error: unknown) {
    return {
      type: 'error',
      id: request.id,
      message:
        error instanceof Error
          ? error.message
          : 'On-device PII detection failed.',
    }
  }
}

let queue: Promise<void> = Promise.resolve()

self.addEventListener('message', (event) => {
  const request = event.data
  queue = queue
    .then(() => handleRequest(request))
    .then((response) => self.postMessage(response))
})
