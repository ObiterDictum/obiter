import {
  mergeSpans as mergeReview,
  normalizePersonDetections,
  reconcileRampartSpans,
  supplementSpans,
  labelledUkIdentifiers,
  suppressCourtContextSpans,
  type RedactionSpan,
  isUkPostcode,
} from '@obiter/redaction-policy'
import { detectHeuristics } from './heuristics'
import { repeatedNames } from './mentions'
import { REDACTION_MODELS, type ResolvedOnDeviceNerConfig } from './models'
import {
  detectNer,
  type TokenClassifier,
  type InferenceControl,
} from './ner/classifier'
import { mergeSpans } from './policy'
import { premask, projectMaskedSpan } from './premask'
import type { Span } from './types'

export interface DetectionOptions extends InferenceControl {
  readonly runtime: ResolvedOnDeviceNerConfig
  readonly load: (
    runtime: ResolvedOnDeviceNerConfig,
  ) => Promise<TokenClassifier>
}

export const DETECTION_POLICY = 'uk-review-v1'

interface Audit {
  readonly policy: typeof DETECTION_POLICY
  readonly runtime: ResolvedOnDeviceNerConfig
  readonly coverage: {
    readonly sourceUnits: number
    readonly planned: number
    readonly completed: number
  }
}
export type DetectionResult = Audit &
  (
    | {
        status: 'complete'
        reviewSpans: readonly RedactionSpan[]
        spans: readonly Span[]
        evidence: readonly DetectionEvidence[]
      }
    | {
        status: 'degraded'
        failure: 'model_unavailable'
        partialReview: readonly RedactionSpan[]
      }
    | { status: 'unsupported'; failure: 'runtime' | 'token_counter' | 'input' }
    | {
        status: 'failed'
        failure: 'inference' | 'projection' | 'policy' | 'cancelled'
      }
  )
export interface DetectionEvidence {
  start: number
  end: number
  origin: 'heuristic' | 'ner' | 'uk_supplement' | 'repeat'
  score: number | null
}

function review(
  text: string,
  contributors: Span[],
  supplement: RedactionSpan[],
) {
  const mapped = reconcileRampartSpans(text, contributors)
  const result = suppressCourtContextSpans(
    text,
    mergeReview(mapped, supplement),
  )
  for (const span of result) {
    if (
      span.text !== text.slice(span.start, span.end) ||
      !span.text ||
      /\p{Cs}/u.test(span.text)
    )
      throw new Error('Invalid review span')
  }
  return result
}

function compatibilitySpans(
  text: string,
  contributors: Span[],
  supplement: RedactionSpan[],
) {
  const additions: Span[] = []
  for (const { start, end, category, text: value } of supplement) {
    if (category === 'address' && isUkPostcode(value))
      additions.push({
        start,
        end,
        text: value,
        label: 'ZIP_CODE',
        score: 1,
        source: 'heuristic',
      })
  }
  return mergeSpans([...contributors, ...additions]).map((span) => ({
    ...span,
    text: text.slice(span.start, span.end),
  }))
}

export async function detectText(
  text: string,
  options: DetectionOptions,
): Promise<DetectionResult> {
  const runtime = Object.freeze({ ...options.runtime })
  const { signal } = options
  const coverage = { sourceUnits: text.length, planned: 0, completed: 0 }
  const audit: Audit = { policy: DETECTION_POLICY, runtime, coverage }
  const spec = REDACTION_MODELS[runtime.modelId]
  if (
    !Object.hasOwn(REDACTION_MODELS, runtime.modelId) ||
    !spec ||
    spec.repoId !== runtime.model ||
    spec.revision !== runtime.revision ||
    !['cpu', 'webgpu', 'wasm'].includes(runtime.device) ||
    !['q8', 'fp16'].includes(runtime.dtype) ||
    !Number.isFinite(runtime.minScore) ||
    runtime.minScore < 0 ||
    runtime.minScore > 1
  )
    return { ...audit, status: 'unsupported', failure: 'runtime' }
  if (/\p{Cs}/u.test(text))
    return { ...audit, status: 'unsupported', failure: 'input' }
  let stage: 'policy' | 'inference' | 'projection' = 'policy'
  try {
    signal?.throwIfAborted()
    const deterministic = detectHeuristics(text)
    const supplement = [
      ...supplementSpans(text),
      ...labelledUkIdentifiers(text),
    ]
    const masked = premask(text, deterministic)
    let classifier: TokenClassifier
    try {
      classifier = await options.load(runtime)
    } catch {
      signal?.throwIfAborted()
      return {
        ...audit,
        status: 'degraded',
        failure: 'model_unavailable',
        partialReview: review(text, deterministic, supplement),
      }
    }
    signal?.throwIfAborted()
    if (
      typeof classifier !== 'function' ||
      typeof classifier.countTokens !== 'function'
    )
      return { ...audit, status: 'unsupported', failure: 'token_counter' }
    stage = 'inference'
    const ner = await detectNer(
      masked.masked,
      classifier,
      runtime.minScore,
      undefined,
      {
        signal,
        progress(completed, planned) {
          coverage.planned = planned
          coverage.completed = completed
          options.progress?.(completed, planned)
        },
      },
    )
    if (
      coverage.completed !== coverage.planned ||
      (text.length && !coverage.planned)
    )
      throw new Error('Incomplete detection')
    stage = 'projection'
    const projected = ner.map((span) => {
      const raw = projectMaskedSpan(span, text, masked)
      if (!raw || /\p{Cs}/u.test(raw.text))
        throw new Error('Invalid projection')
      return raw
    })
    stage = 'policy'
    const normalized = normalizePersonDetections(text, projected)
    const repeated = repeatedNames(text, normalized)
    const contributors = [...deterministic, ...normalized, ...repeated]
    const reviewSpans = review(text, contributors, supplement)
    const evidence: DetectionEvidence[] = [...deterministic, ...normalized].map(
      ({ start, end, source, score }) => ({
        start,
        end,
        origin: source,
        score,
      }),
    )
    for (const { start, end, score } of repeated)
      evidence.push({ start, end, origin: 'repeat', score })
    for (const { start, end } of supplement)
      evidence.push({ start, end, origin: 'uk_supplement', score: null })
    return {
      ...audit,
      status: 'complete',
      reviewSpans,
      evidence,
      spans: compatibilitySpans(text, contributors, supplement),
    }
  } catch {
    return {
      ...audit,
      status: 'failed',
      failure: signal?.aborted ? 'cancelled' : stage,
    }
  }
}
