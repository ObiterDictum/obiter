import { detectHeuristics } from './heuristics'
import {
  type NerDevice,
  type RampartDtype,
  type RedactionModelId,
  type ResolvedOnDeviceNerConfig,
  resolveOnDeviceNerConfig,
} from './models'
import {
  detectNer,
  loadNerClassifier,
  type TokenClassifier,
} from './ner/classifier'
import { mergeSpans } from './policy'
import { premask, projectMaskedSpan } from './premask'
import type { Span } from './types'

export interface OnDeviceDetectOptions {
  readonly modelId?: RedactionModelId
  readonly device?: NerDevice | 'auto'
  readonly dtype?: RampartDtype
  readonly minScore?: number
}

export interface OnDeviceDetectResult {
  readonly spans: readonly Span[]
  readonly runtime: ResolvedOnDeviceNerConfig
}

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
): Promise<OnDeviceDetectResult> {
  const runtime = await resolveOnDeviceNerConfig(options)
  const classifier = await getCachedClassifier(runtime)
  const heuristicSpans = detectHeuristics(text)
  const masked = premask(text, heuristicSpans)
  const maskedNerSpans = await detectNer(
    masked.masked,
    classifier,
    runtime.minScore,
  )
  const projectedNerSpans: Span[] = []
  for (const span of maskedNerSpans) {
    const projected = projectMaskedSpan(span, text, masked)
    if (projected) projectedNerSpans.push(projected)
  }
  const spans = mergeSpans([...heuristicSpans, ...projectedNerSpans])
  return { spans, runtime }
}
