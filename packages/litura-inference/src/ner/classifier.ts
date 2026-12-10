import type { PiiLabel, Span } from '../types'
import {
  type NerDevice,
  type RampartDtype,
  type RedactionModelId,
  resolveOnDeviceNerConfig,
} from '../models'
import { completePersonSpans, EXTEND_SCORE, repairSpans } from './span-repair'

interface RawEntity {
  readonly entity_group?: string
  readonly entity?: string
  readonly score: number
  readonly start: number
  readonly end: number
  readonly word: string
  readonly index?: number
}

type TokenCounter = (text: string) => number

export interface TokenClassifier {
  (
    text: string,
    options?: { aggregation_strategy?: 'simple' | 'first' | 'max' },
  ): Promise<RawEntity[]>
  countTokens?: TokenCounter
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

interface DirectTensor {
  readonly dims: readonly number[]
  readonly data: ArrayLike<number | bigint>
  readonly dispose?: () => void
}

interface DirectTokenClassificationPipeline {
  (input: string, options?: unknown): Promise<RawEntity[]>
  (input: string[], options?: unknown): Promise<RawEntity[][]>
  readonly tokenizer?: {
    (
      texts: string[],
      options: { padding: true; truncation: true; return_tensors: 'pt' },
    ): {
      readonly input_ids: DirectTensor
      readonly attention_mask: DirectTensor
    }
    readonly all_special_ids?: readonly number[]
    readonly model?: { readonly vocab?: readonly string[] }
    encode?: (t: string, o?: { add_special_tokens?: boolean }) => number[]
    tokenize?: (t: string) => string[]
  }
  readonly model?: {
    (inputs: unknown): Promise<{ readonly logits: DirectTensor }>
    readonly config?: { readonly id2label?: Readonly<Record<number, string>> }
  }
}

function createDirectBatchClassifier(
  classifier: DirectTokenClassificationPipeline,
): ((texts: string[]) => Promise<RawEntity[][]>) | undefined {
  const tokenizer = classifier.tokenizer
  const model = classifier.model
  const id2label = model?.config?.id2label
  const vocab = tokenizer?.model?.vocab
  if (
    typeof tokenizer !== 'function' ||
    typeof model !== 'function' ||
    !id2label ||
    !vocab
  ) {
    return undefined
  }
  const specialIds = new Set(tokenizer.all_special_ids ?? [])
  return async (texts: string[]): Promise<RawEntity[][]> => {
    const inputs = tokenizer(texts, {
      padding: true,
      truncation: true,
      return_tensors: 'pt',
    })
    let logits: DirectTensor | undefined
    try {
      const result = await model(inputs)
      logits = result.logits
      const batchSize = logits.dims[0] ?? 0
      const seqLen = logits.dims[1] ?? 0
      const numLabels = logits.dims[2] ?? 0
      const data = logits.data
      const inputIds = inputs.input_ids.data
      const attn = inputs.attention_mask.data
      const out: RawEntity[][] = []
      for (let b = 0; b < batchSize; b += 1) {
        const entities: RawEntity[] = []
        for (let s = 0; s < seqLen; s += 1) {
          const flatIdx = b * seqLen + s
          if (Number(attn[flatIdx]) === 0) continue
          const tokenId = Number(inputIds[flatIdx])
          if (specialIds.has(tokenId)) continue
          const base = flatIdx * numLabels
          let maxVal = -Infinity
          let maxIdx = 0
          for (let l = 0; l < numLabels; l += 1) {
            const v = Number(data[base + l])
            if (v > maxVal) {
              maxVal = v
              maxIdx = l
            }
          }
          const label = id2label[maxIdx]
          if (!label || label === 'O') continue
          let sumExp = 0
          for (let l = 0; l < numLabels; l += 1) {
            sumExp += Math.exp(Number(data[base + l]) - maxVal)
          }
          entities.push({
            entity: label,
            score: 1 / sumExp,
            index: s,
            word: vocab[tokenId] ?? '',
            start: 0,
            end: 0,
          })
        }
        out.push(entities)
      }
      return out
    } finally {
      logits?.dispose?.()
      inputs.input_ids.dispose?.()
      inputs.attention_mask.dispose?.()
    }
  }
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

const COMBINING_MARKS_RE = /\p{M}/gu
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
  const revision = options.revision ?? (options.model ? undefined : resolved.revision)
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
  const typedPipeline = classifier as unknown as DirectTokenClassificationPipeline
  const adapter: TokenClassifier = (text, opts) => typedPipeline(text, opts)
  const directBatch = createDirectBatchClassifier(typedPipeline)
  // SAFETY: attach optional internal batch helper onto the returned TokenClassifier function.
  const batchAdapter = adapter as TokenClassifier & {
    classifyBatch?: (
      texts: string[],
      opts?: Record<string, unknown>,
    ) => Promise<RawEntity[][]>
  }
  batchAdapter.classifyBatch = directBatch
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
  const batchClassifier = (
    classifier as TokenClassifier & {
      classifyBatch?: (
        texts: string[],
        opts?: Record<string, unknown>,
      ) => Promise<RawEntity[][]>
    }
  ).classifyBatch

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
        const entities = batchEntities[i] ?? []
        if (!window || slice === undefined || inferText === undefined) continue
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

interface CharWindow {
  readonly start: number
  readonly end: number
}

function planTokenWindows(
  raw: string,
  countTokens: TokenCounter,
  budget: number,
  overlap: number,
): CharWindow[] {
  if (raw.length === 0) return []
  if (raw.length <= budget * 6 && countTokens(raw) <= budget) {
    return [{ start: 0, end: raw.length }]
  }
  const segments = toSegments(raw, countTokens, budget, overlap)
  if (segments.length === 0) return []

  const windows: CharWindow[] = []
  let i = 0
  while (i < segments.length) {
    let tokens = 0
    let j = i
    while (
      j < segments.length &&
      (j === i || tokens + segments[j].tokens <= budget)
    ) {
      tokens += segments[j].tokens
      j++
    }
    windows.push({ start: segments[i].start, end: segments[j - 1].end })
    if (j === segments.length) break

    let shared = 0
    let next = j
    while (next > i + 1 && shared < overlap) {
      next--
      shared += segments[next].tokens
    }
    i = next
  }
  return windows
}

interface Segment {
  readonly start: number
  readonly end: number
  readonly tokens: number
}

const SEGMENT_WORDS_PER_GROUP = 16

function toSegments(
  raw: string,
  countTokens: TokenCounter,
  budget: number,
  overlap: number,
): Segment[] {
  const words = [...wordSpans(raw)]
  const segments: Segment[] = []
  const maxGroupTokens = Math.max(1, Math.min(budget, Math.floor(overlap / 2)))
  let index = 0
  while (index < words.length) {
    const groupEndIndex = Math.min(
      words.length,
      index + SEGMENT_WORDS_PER_GROUP,
    )
    const groupStart = words[index]![0]
    const groupEnd = words[groupEndIndex - 1]![1]
    const groupTokens = countTokens(raw.slice(groupStart, groupEnd))
    if (groupTokens <= maxGroupTokens) {
      segments.push({ start: groupStart, end: groupEnd, tokens: groupTokens })
      index = groupEndIndex
      continue
    }
    for (let w = index; w < groupEndIndex; w += 1) {
      const [start, end] = words[w]!
      let from = start
      while (from < end) {
        const tokens = countTokens(raw.slice(from, end))
        if (tokens <= budget) {
          segments.push({ start: from, end, tokens })
          break
        }
        const cut = fitCharsToBudget(raw, from, end, budget, countTokens)
        segments.push({
          start: from,
          end: cut,
          tokens: countTokens(raw.slice(from, cut)),
        })
        from = overlapStart(raw, from, cut, overlap, countTokens)
      }
    }
    index = groupEndIndex
  }
  return segments
}

function overlapStart(
  raw: string,
  from: number,
  cut: number,
  overlap: number,
  countTokens: TokenCounter,
): number {
  if (countTokens(raw.slice(from, cut)) < overlap) {
    return Math.min(cut, from + 1)
  }
  let lo = from
  let hi = cut
  let best = from
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (countTokens(raw.slice(mid, cut)) >= overlap) {
      best = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return best === from ? Math.min(cut, from + 1) : best
}

function* wordSpans(raw: string): Generator<[number, number]> {
  const n = raw.length
  let i = 0
  while (i < n) {
    let j = i
    while (j < n && !/\s/.test(raw[j])) j++
    while (j < n && /\s/.test(raw[j])) j++
    yield [i, j]
    i = j
  }
}

function fitCharsToBudget(
  raw: string,
  from: number,
  end: number,
  budget: number,
  countTokens: TokenCounter,
): number {
  let lo = from + 1
  let hi = end
  let best = from + 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (countTokens(raw.slice(from, mid)) <= budget) {
      best = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return best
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
  classifier: TokenClassifier,
  minScore: number = DEFAULT_OPTIONS.minScore,
): Promise<Span[]> {
  const inferText = prepareForNer(raw)
  const entities = await classifier(inferText, {
    aggregation_strategy: 'simple',
  })
  return finishNerWindow(raw, inferText, entities, classifier, minScore)
}

function finishNerWindow(
  raw: string,
  inferText: string,
  entities: RawEntity[],
  classifier: TokenClassifier,
  minScore: number,
): Span[] {
  const folded = foldForModel(inferText)
  const indexOffsets =
    classifier.tokenize === undefined
      ? undefined
      : buildTokenIndexOffsets(folded, classifier.tokenize(inferText))
  const candidates: Span[] = []
  for (const entity of mergeBioTokens(entities, folded, indexOffsets)) {
    const label = GROUP_TO_LABEL[entity.group.toUpperCase()]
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

interface AggregatedEntity {
  group: string
  score: number
  start: number
  end: number
}

function stripBio(label: string): { prefix: 'B' | 'I' | null; base: string } {
  const m = /^([BI])-(.+)$/.exec(label)
  return m
    ? { prefix: m[1] as 'B' | 'I', base: m[2] }
    : { prefix: null, base: label }
}

interface FoldedProjection {
  readonly text: string
  readonly rawStart: number[]
  readonly rawEnd: number[]
}

function foldForModel(raw: string): FoldedProjection {
  const parts: string[] = []
  const rawStart: number[] = []
  const rawEnd: number[] = []
  let i = 0
  while (i < raw.length) {
    const code = raw.charCodeAt(i)
    if (code < 128) {
      parts.push(
        code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : raw[i]!,
      )
      rawStart.push(i)
      rawEnd.push(i + 1)
      i += 1
      continue
    }
    const cp = raw.codePointAt(i)!
    const unitLen = cp > 0xffff ? 2 : 1
    const folded = raw
      .slice(i, i + unitLen)
      .toLowerCase()
      .normalize('NFKD')
      .replace(COMBINING_MARKS_RE, '')
    const start = i
    i += unitLen
    for (let unit = 0; unit < folded.length; unit++) {
      rawStart.push(start)
      rawEnd.push(i)
    }
    parts.push(folded)
  }
  return { text: parts.join(''), rawStart, rawEnd }
}

function normalizeTokenPiece(token: string): {
  readonly piece: string
  readonly isWordPieceContinuation: boolean
  readonly hasWordBoundaryPrefix: boolean
} {
  if (token.startsWith('##')) {
    return {
      piece: foldForModel(token.slice(2)).text,
      isWordPieceContinuation: true,
      hasWordBoundaryPrefix: false,
    }
  }
  const hasWordBoundaryPrefix =
    token.startsWith('\u0120') || token.startsWith('\u2581')
  const stripped = hasWordBoundaryPrefix ? token.slice(1) : token
  const decoded = stripped.replaceAll('\u010a', '\n').replaceAll('\u0109', '\t')
  return {
    piece: foldForModel(decoded).text,
    isWordPieceContinuation: false,
    hasWordBoundaryPrefix,
  }
}

function buildTokenIndexOffsets(
  folded: FoldedProjection,
  contentTokens: readonly string[],
): ReadonlyArray<readonly [number, number]> {
  const offsets: [number, number][] = [[0, 0]]
  let cursor = 0
  for (const token of contentTokens) {
    const { piece, isWordPieceContinuation } = normalizeTokenPiece(token)
    const at = isWordPieceContinuation
      ? cursor
      : folded.text.indexOf(piece, cursor)
    if (
      piece.length === 0 ||
      at < 0 ||
      at + piece.length > folded.text.length
    ) {
      offsets.push([0, 0])
      continue
    }
    offsets.push([folded.rawStart[at], folded.rawEnd[at + piece.length - 1]])
    cursor = at + piece.length
  }
  offsets.push([0, 0])
  return offsets
}

function offsetFromTokenIndex(
  indexOffsets: ReadonlyArray<readonly [number, number]> | undefined,
  index: number | undefined,
): readonly [number, number] | null {
  if (indexOffsets === undefined || index === undefined) return null
  const pair = indexOffsets[index]
  if (pair === undefined || pair[0] === pair[1]) return null
  return pair
}

function mergeBioTokens(
  entities: RawEntity[],
  folded: FoldedProjection,
  indexOffsets?: ReadonlyArray<readonly [number, number]>,
): AggregatedEntity[] {
  const out: AggregatedEntity[] = []
  let cursor = 0
  let current: (AggregatedEntity & { count: number }) | null = null

  const flush = (): void => {
    if (current !== null) {
      out.push({
        group: current.group,
        score: current.score / current.count,
        start: current.start,
        end: current.end,
      })
      current = null
    }
  }

  for (const entity of entities) {
    if (
      entity.entity_group !== undefined &&
      typeof entity.start === 'number' &&
      typeof entity.end === 'number'
    ) {
      flush()
      out.push({
        group: entity.entity_group,
        score: entity.score,
        start: entity.start,
        end: entity.end,
      })
      continue
    }
    const rawLabel = entity.entity ?? entity.entity_group
    if (rawLabel === undefined) continue
    const { prefix, base } = stripBio(rawLabel)

    const normalized = normalizeTokenPiece(entity.word ?? '')
    const indexed = offsetFromTokenIndex(indexOffsets, entity.index)
    let start: number
    let end: number
    if (indexed !== null) {
      ;[start, end] = indexed
    } else {
      const word = normalized.piece
      if (!word) continue
      const at = folded.text.indexOf(word, cursor)
      if (at < 0) continue
      start = folded.rawStart[at]
      end = folded.rawEnd[at + word.length - 1]
      cursor = at + word.length
    }

    const isSubword =
      normalized.isWordPieceContinuation ||
      (current !== null &&
        current.end === start &&
        !normalized.hasWordBoundaryPrefix)
    const continues =
      current !== null &&
      current.group === base &&
      (prefix !== 'B' || isSubword)
    if (continues && current !== null) {
      current.end = end
      current.score += entity.score
      current.count += 1
    } else {
      flush()
      current = { group: base, score: entity.score, start, end, count: 1 }
    }
  }
  flush()
  return out
}
