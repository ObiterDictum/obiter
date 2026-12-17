import {
  detectPiiOnDevice,
  type OnDeviceDetectOptions,
} from './on-device'
import type { NerDevice, RampartDtype, RedactionModelId } from './models'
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

function parseModelId(value: unknown): RedactionModelId | undefined {
  if (value === 'litura-17m') return 'litura-17m'
  if (value === 'litura-32m') return 'litura-32m'
  return undefined
}

function parseDevice(value: unknown): NerDevice | 'auto' | undefined {
  if (value === 'auto') return 'auto'
  if (value === 'wasm') return 'wasm'
  if (value === 'webgpu') return 'webgpu'
  if (value === 'cpu') return 'cpu'
  return undefined
}

function parseDtype(value: unknown): RampartDtype | undefined {
  if (value === 'q4') return 'q4'
  if (value === 'q8') return 'q8'
  if (value === 'fp16') return 'fp16'
  if (value === 'fp32') return 'fp32'
  return undefined
}

function sanitizeOptions(
  raw: OnDeviceDetectOptions | undefined,
): OnDeviceDetectOptions | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const modelId = parseModelId(raw.modelId)
  const device = parseDevice(raw.device)
  const dtype = parseDtype(raw.dtype)
  const minScore =
    typeof raw.minScore === 'number' && Number.isFinite(raw.minScore)
      ? raw.minScore
      : undefined
  return {
    ...(modelId !== undefined ? { modelId } : {}),
    ...(device !== undefined ? { device } : {}),
    ...(dtype !== undefined ? { dtype } : {}),
    ...(minScore !== undefined ? { minScore } : {}),
  }
}

async function handleRequest(
  request: OnDeviceWorkerRequest,
): Promise<OnDeviceWorkerResponse> {
  if (
    !request ||
    typeof request !== 'object' ||
    request.type !== 'detect' ||
    typeof request.id !== 'number' ||
    typeof request.text !== 'string'
  ) {
    return {
      type: 'error',
      id: typeof request?.id === 'number' ? request.id : -1,
      message: 'Invalid on-device PII detection worker request.',
    }
  }
  try {
    const result = await detectPiiOnDevice(
      request.text,
      sanitizeOptions(request.options),
    )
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
