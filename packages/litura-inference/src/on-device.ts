import {
  detectText,
  type DetectionOptions,
  type DetectionResult,
} from './engine'
import {
  type NerDevice,
  type RampartDtype,
  type RedactionModelId,
  type ResolvedOnDeviceNerConfig,
  resolveOnDeviceNerConfig,
} from './models'
import { loadNerClassifier, type TokenClassifier } from './ner/classifier'
import type { Span } from './types'

export interface OnDeviceDetectOptions extends Partial<
  Omit<DetectionOptions, 'runtime'>
> {
  readonly modelId?: RedactionModelId
  readonly device?: NerDevice | 'auto'
  readonly dtype?: RampartDtype
  readonly minScore?: number
}

export interface OnDeviceDetectResult {
  readonly spans: readonly Span[]
  readonly runtime: ResolvedOnDeviceNerConfig
}

type CompleteResult = Extract<DetectionResult, { status: 'complete' }>

const classifierCache = new Map<string, Promise<TokenClassifier>>()

function cacheKey(config: ResolvedOnDeviceNerConfig): string {
  return `${config.modelId}:${config.device}:${config.dtype}`
}

async function getCachedClassifier(
  config: ResolvedOnDeviceNerConfig,
): Promise<TokenClassifier> {
  const key = cacheKey(config)
  const existing = classifierCache.get(key)
  if (existing) return existing
  const pending = loadNerClassifier({
    modelId: config.modelId,
    device: config.device,
    dtype: config.dtype,
    minScore: config.minScore,
  }).catch((err) => {
    classifierCache.delete(key)
    throw err
  })
  classifierCache.set(key, pending)
  return pending
}

export async function detectPiiOnDevice(
  text: string,
  options: OnDeviceDetectOptions = {},
): Promise<CompleteResult> {
  const runtime = await resolveOnDeviceNerConfig(options)
  const result = await detectText(text, {
    runtime,
    load: options.load ?? getCachedClassifier,
    signal: options.signal,
    chunkTokens: options.chunkTokens,
    progress: options.progress,
  })
  if (result.status !== 'complete')
    throw new Error(`Detection ${result.status}: ${result.failure}`)
  return result
}
