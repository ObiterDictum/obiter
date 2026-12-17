export interface RendererLimits {
  maxInputBytes: number
  maxPages: number
  renderTimeoutMs: number
  queueWaitTimeoutMs: number
  requestBodyTimeoutMs: number
  maxQueuedRenders: number
  maxConcurrentRenders: number
  browserHeapMb: number
}

export const RENDERER_LIMITS: RendererLimits = {
  maxInputBytes: 25 * 1024 * 1024,
  maxPages: 500,
  renderTimeoutMs: 60_000,
  queueWaitTimeoutMs: 60_000,
  requestBodyTimeoutMs: 30_000,
  maxQueuedRenders: 8,
  maxConcurrentRenders: 2,
  browserHeapMb: 512,
}
