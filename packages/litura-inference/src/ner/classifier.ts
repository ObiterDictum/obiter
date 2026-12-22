import type { Span } from '../types'
import {
  type NerDevice,
  type RampartDtype,
  type RedactionModelId,
  resolveOnDeviceNerConfig,
} from '../models'
import { assertModelLabels, finishNerWindow, prepareForNer } from './bio-decoder'
import { byteOffsets } from './byte-offsets'
import {
  createDirectBatchClassifier,
  type DirectTokenClassificationPipeline,
  type TokenClassifier,
} from './direct-pipeline'
import { completePersonSpans } from './span-repair'
import { planTokenWindows } from './windowing'

export type { TokenClassifier } from './direct-pipeline'

export interface NerOptions {
  readonly modelId?: RedactionModelId
  readonly model?: string
  readonly device?: NerDevice | 'auto'
  readonly dtype?: RampartDtype
  readonly minScore?: number
  readonly revision?: string
  readonly cacheDir?: string
  readonly intraOpNumThreads?: number
  readonly interOpNumThreads?: number
}

const DEFAULT_OPTIONS: Required<Pick<NerOptions, 'device' | 'minScore'>> = {
  device: 'wasm',
  minScore: 0.4,
}

const MODEL_MAX_TOKENS = 512
const SPECIAL_TOKENS = 2
export const NER_TOKEN_BUDGET = MODEL_MAX_TOKENS - SPECIAL_TOKENS - 10
export const NER_DEFAULT_CHUNK_TOKENS = 480
export const NER_TOKEN_OVERLAP = 64

const NER_INFERENCE_BATCH_SIZE = 8

function isDirectTokenClassificationPipeline(
  value: unknown,
): value is DirectTokenClassificationPipeline {
  return typeof value === 'function'
}

export async function loadNerClassifier(
  options: NerOptions = {},
): Promise<TokenClassifier> {
  const { pipeline, env } = await import('@huggingface/transformers')
  const resolved = await resolveOnDeviceNerConfig({
    modelId: options.modelId,
    device: options.device,
    dtype: options.dtype,
    minScore: options.minScore,
  })
  const model = options.model ?? resolved.model
  const revision =
    options.revision ?? (options.model ? undefined : resolved.revision)
  const dtype = options.dtype ?? (options.model ? 'q8' : resolved.dtype)
  const device = resolved.device
  if (options.cacheDir) env.cacheDir = options.cacheDir
  const classifier = await pipeline('token-classification', model, {
    dtype,
    device,
    ...(revision ? { revision } : {}),
    session_options: {
      graphOptimizationLevel: 'all',
      enableCpuMemArena: true,
      enableMemPattern: true,
      interOpNumThreads: options.interOpNumThreads ?? 1,
      ...(options.intraOpNumThreads !== undefined
        ? { intraOpNumThreads: options.intraOpNumThreads }
        : {}),
    },
  })
  if (!isDirectTokenClassificationPipeline(classifier)) {
    throw new Error('Token-classification pipeline is not callable')
  }
  assertModelLabels(classifier.model?.config?.id2label)
  const classifyBatch = createDirectBatchClassifier(classifier)
  const adapter: TokenClassifier = async (text) => {
    const [entities] = await classifyBatch([text])
    if (entities === undefined) {
      throw new Error('The redaction model returned no result.')
    }
    return entities
  }
  adapter.classifyBatch = classifyBatch
  const tokenizer = classifier.tokenizer
  if (tokenizer?.encode) {
    adapter.countTokens = (text) =>
      tokenizer.encode!(text, { add_special_tokens: false }).length
  }
  if (tokenizer?.tokenize) {
    adapter.tokenOffsets = (text) =>
      byteOffsets(text, tokenizer.tokenize!(text))
  }
  return adapter
}

export async function detectNer(
  raw: string,
  classifier: TokenClassifier,
  minScore: number = DEFAULT_OPTIONS.minScore,
  chunkTokens: number = NER_DEFAULT_CHUNK_TOKENS,
): Promise<Span[]> {
  const windows =
    classifier.countTokens === undefined
      ? [{ start: 0, end: raw.length }]
      : planTokenWindows(
          raw,
          classifier.countTokens,
          chunkTokens,
          NER_TOKEN_OVERLAP,
        )

  if (windows.length <= 1) {
    const spans = await detectNerWindow(raw, classifier, minScore)
    return completePersonSpans(raw, spans)
  }

  const spans: Span[] = []
  const batchClassifier = classifier.classifyBatch

  if (batchClassifier && windows.length > 1) {
    const orderedWindows = [...windows].sort(
      (left, right) => right.end - right.start - (left.end - left.start),
    )
    for (
      let offset = 0;
      offset < orderedWindows.length;
      offset += NER_INFERENCE_BATCH_SIZE
    ) {
      const batch = orderedWindows.slice(
        offset,
        offset + NER_INFERENCE_BATCH_SIZE,
      )
      const rawSlices = batch.map((window) =>
        raw.slice(window.start, window.end),
      )
      const inferTexts = rawSlices.map((slice) => prepareForNer(slice))
      const batchEntities = await batchClassifier(inferTexts, {
        aggregation_strategy: 'simple',
      })
      for (let i = 0; i < batch.length; i += 1) {
        const window = batch[i]
        const slice = rawSlices[i]
        const inferText = inferTexts[i]
        const entities = batchEntities[i]
        if (!window || slice === undefined || inferText === undefined) continue
        if (entities === undefined) {
          throw new Error('The redaction model skipped part of the text.')
        }
        const windowSpans = finishNerWindow(
          slice,
          inferText,
          entities,
          classifier,
          minScore,
        )
        for (const span of windowSpans) {
          spans.push({
            ...span,
            start: span.start + window.start,
            end: span.end + window.start,
          })
        }
      }
    }
    return completePersonSpans(raw, dedupeExactSpans(spans))
  }

  for (const window of windows) {
    const windowSpans = await detectNerWindow(
      raw.slice(window.start, window.end),
      classifier,
      minScore,
    )
    for (const span of windowSpans) {
      spans.push({
        ...span,
        start: span.start + window.start,
        end: span.end + window.start,
      })
    }
  }
  return completePersonSpans(raw, dedupeExactSpans(spans))
}

function dedupeExactSpans(spans: readonly Span[]): Span[] {
  const seen = new Set<string>()
  const unique: Span[] = []
  for (const span of spans) {
    const key = `${span.start}:${span.end}:${span.label}:${span.source}:${span.score}`
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(span)
  }
  return unique.sort(
    (left, right) => left.start - right.start || left.end - right.end,
  )
}

async function detectNerWindow(
  raw: string,
  classifier: TokenClassifier,
  minScore: number = DEFAULT_OPTIONS.minScore,
): Promise<Span[]> {
  const inferText = prepareForNer(raw)
  const entities = await classifier(inferText, {
    aggregation_strategy: 'simple',
  })
  return finishNerWindow(raw, inferText, entities, classifier, minScore)
}
