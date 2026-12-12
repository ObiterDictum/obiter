import {
  foldForModel,
  buildTokenIndexOffsets,
  mergeBioTokens,
} from './projection'
import { byteOffsets } from './byte-offsets'
import { planTokenWindows } from './token-windows'
import {
  createDirectBatchClassifier,
  type RawEntity,
  type DirectTokenClassificationPipeline,
} from './batch'
import type { PiiLabel, Span } from '../types'
import {
  REDACTION_MODEL_LIST,
  type NerDevice,
  type RampartDtype,
  type RedactionModelId,
  resolveOnDeviceNerConfig,
} from '../models'
import { completePersonSpans, EXTEND_SCORE, repairSpans } from './span-repair'

type TokenCounter = (text: string) => number

export interface TokenClassifier {
  (
    text: string,
    options?: { aggregation_strategy?: 'simple' | 'first' | 'max' },
  ): Promise<RawEntity[]>
  classifyBatch?: (
    texts: string[],
    opts?: Record<string, unknown>,
  ) => Promise<RawEntity[][]>
  countTokens?: TokenCounter
  byteLevelNfc?: boolean
  tokenize?: (text: string) => readonly string[]
}

const GROUP_TO_LABEL: Readonly<Record<string, PiiLabel>> = {
  GIVEN_NAME: 'GIVEN_NAME',
  GIVENNAME: 'GIVEN_NAME',
  SURNAME: 'SURNAME',
  LASTNAME: 'SURNAME',
  EMAIL: 'EMAIL',
  PHONE: 'PHONE',
  URL: 'URL',
  TAX_ID: 'TAX_ID',
  BANK_ACCOUNT: 'BANK_ACCOUNT',
  ROUTING_NUMBER: 'ROUTING_NUMBER',
  GOVERNMENT_ID: 'GOVERNMENT_ID',
  PASSPORT: 'PASSPORT',
  DRIVERS_LICENSE: 'DRIVERS_LICENSE',
  BUILDING_NUMBER: 'BUILDING_NUMBER',
  STREET_NAME: 'STREET_NAME',
  SECONDARY_ADDRESS: 'SECONDARY_ADDRESS',
  SECADDRESS: 'SECONDARY_ADDRESS',
  CITY: 'CITY',
  STATE: 'STATE',
  ZIP_CODE: 'ZIP_CODE',
}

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
  // SAFETY: transformers.js token-classification pipeline exposes callable invocation, tokenizer, and model.
  const typedPipeline =
    classifier as unknown as DirectTokenClassificationPipeline
  const adapter: TokenClassifier = (text, opts) => typedPipeline(text, opts)
  adapter.byteLevelNfc = REDACTION_MODEL_LIST.some(
    (spec) => spec.repoId === model && spec.revision === revision,
  )
  const directBatch = createDirectBatchClassifier(typedPipeline)
  adapter.classifyBatch = directBatch
    ? (texts) => directBatch(texts)
    : (texts, opts) => typedPipeline(texts, opts)
  const tokenizer = typedPipeline.tokenizer
  if (tokenizer?.encode) {
    adapter.countTokens = (text) =>
      tokenizer.encode!(text, { add_special_tokens: false }).length
  }
  if (tokenizer?.tokenize) {
    adapter.tokenize = (text) => tokenizer.tokenize!(text)
  }
  return adapter
}

export interface InferenceControl {
  readonly signal?: AbortSignal
  readonly progress?: (completed: number, planned: number) => void
}

export async function detectNer(
  raw: string,
  classifier: TokenClassifier,
  minScore: number = DEFAULT_OPTIONS.minScore,
  chunkTokens: number = NER_DEFAULT_CHUNK_TOKENS,
  control?: InferenceControl,
): Promise<Span[]> {
  if (
    !Number.isInteger(chunkTokens) ||
    chunkTokens <= 0 ||
    chunkTokens > NER_TOKEN_BUDGET
  )
    throw new RangeError('Invalid token window budget')
  control?.signal?.throwIfAborted()
  if (!Number.isFinite(minScore) || minScore < 0 || minScore > 1)
    throw new RangeError('Invalid score threshold')
  const prepared = prepareForNer(raw)
  const counter = classifier.countTokens
  function checkedCount(value: string) {
    if (!counter) throw new Error('Missing token counter')
    const count = counter(value)
    if (control && count === 0 && value.trim())
      throw new Error('Missing input tokens')
    return count
  }
  const windows =
    classifier.countTokens === undefined
      ? [{ start: 0, end: raw.length }]
      : planTokenWindows(prepared, checkedCount, chunkTokens, NER_TOKEN_OVERLAP)

  let completed = 0
  function advance(count: number) {
    completed += count
    control?.progress?.(completed, windows.length)
    control?.signal?.throwIfAborted()
  }
  if (control && !raw.length) return []
  advance(0)
  if (windows.length <= 1 && !control) {
    const spans = await detectNerWindow(raw, prepared, classifier, minScore)
    return completePersonSpans(raw, spans)
  }

  const spans: Span[] = []
  const batchClassifier = classifier.classifyBatch
  if (batchClassifier) {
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
      const inferTexts = batch.map(({ start, end }) =>
        prepared.slice(start, end),
      )
      const batchEntities = await batchClassifier(inferTexts, {
        aggregation_strategy: 'simple',
      })
      if (batchEntities.length !== batch.length)
        throw new Error('Incomplete detection batch')
      for (let i = 0; i < batch.length; i += 1) {
        const window = batch[i]
        const slice = rawSlices[i]
        const inferText = inferTexts[i]
        const entities = batchEntities[i]
        if (!Array.isArray(entities))
          throw new Error('Missing detection window')
        const windowSpans = finishNerWindow(
          slice,
          inferText,
          entities,
          classifier,
          minScore,
          Boolean(control),
        )
        for (const span of windowSpans) {
          spans.push({
            ...span,
            start: span.start + window.start,
            end: span.end + window.start,
          })
        }
      }
      advance(batch.length)
    }
    return completePersonSpans(raw, dedupeExactSpans(spans))
  }

  for (const window of windows) {
    const windowSpans = await detectNerWindow(
      raw.slice(window.start, window.end),
      prepared.slice(window.start, window.end),
      classifier,
      minScore,
      Boolean(control),
    )
    advance(1)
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

const ALL_CAPS_WORD_RE = /\b[A-Z]{2,}\b/g

function prepareForNer(raw: string): string {
  const unfolded = raw.replaceAll('-', ' ')
  return unfolded
    .split('\n')
    .map((line) => {
      if (/[a-z]/.test(line) || !/[A-Z]{2}/.test(line)) return line
      return line.replace(
        ALL_CAPS_WORD_RE,
        (word) => word[0]! + word.slice(1).toLowerCase(),
      )
    })
    .join('\n')
}

async function detectNerWindow(
  raw: string,
  inferText: string,
  classifier: TokenClassifier,
  minScore: number = DEFAULT_OPTIONS.minScore,
  strict = false,
): Promise<Span[]> {
  const entities = await classifier(inferText, {
    aggregation_strategy: 'simple',
  })
  return finishNerWindow(raw, inferText, entities, classifier, minScore, strict)
}

function finishNerWindow(
  raw: string,
  inferText: string,
  entities: RawEntity[],
  classifier: TokenClassifier,
  minScore: number,
  strict = false,
): Span[] {
  if (
    strict &&
    (!Array.isArray(entities) ||
      entities.some(
        (e) => !Number.isFinite(e.score) || e.score < 0 || e.score > 1,
      ))
  )
    throw new Error('Invalid entity output')
  const folded = foldForModel(inferText)
  const indexOffsets =
    classifier.tokenize === undefined
      ? undefined
      : classifier.byteLevelNfc
        ? byteOffsets(inferText, classifier.tokenize(inferText))
        : buildTokenIndexOffsets(folded, classifier.tokenize(inferText))
  const candidates: Span[] = []
  for (const entity of mergeBioTokens(entities, folded, indexOffsets, strict)) {
    const label = GROUP_TO_LABEL[entity.group.toUpperCase()]
    if (
      strict &&
      (label === undefined ||
        !Number.isSafeInteger(entity.start) ||
        !Number.isSafeInteger(entity.end) ||
        entity.start < 0 ||
        entity.end > raw.length ||
        entity.end <= entity.start ||
        /\p{Cs}/u.test(raw.slice(entity.start, entity.end)))
    )
      throw new Error('Invalid entity bounds or label')
    if (label === undefined) continue
    if (entity.score < EXTEND_SCORE || entity.end <= entity.start) continue
    let start = entity.start
    let end = entity.end
    while (start < end && (raw[start] === ' ' || raw[start] === '\t')) {
      start += 1
    }
    while (end > start && (raw[end - 1] === ' ' || raw[end - 1] === '\t')) {
      end -= 1
    }
    if (strict && end <= start) throw new Error('Empty entity')
    if (end <= start) continue
    candidates.push({
      start,
      end,
      label,
      score: entity.score,
      source: 'ner',
      text: raw.slice(start, end),
    })
  }
  return repairSpans(raw, candidates, minScore)
}
