import type { RedactionSpan } from '@obiter/redaction-policy'
import { detectDocument, type DetectionEvidence } from './document'
import { REDACTION_MODELS, type ResolvedOnDeviceNerConfig } from './models'
import {
  detectNer,
  type TokenClassifier,
  type InferenceControl,
} from './ner/classifier'
import type { Span } from './types'

export interface DetectionOptions extends InferenceControl {
  readonly chunkTokens?: number
  readonly runtime: ResolvedOnDeviceNerConfig
  readonly load: (
    runtime: ResolvedOnDeviceNerConfig,
  ) => Promise<TokenClassifier>
}

export const DETECTION_POLICY = 'uk-review-v2'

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

  let failure: 'inference' | 'projection' | 'policy' = 'policy'
  try {
    signal?.throwIfAborted()
    const classifier = await Promise.resolve()
      .then(() => options.load(runtime))
      .catch(() => undefined)
    signal?.throwIfAborted()
    if (
      classifier !== undefined &&
      (typeof classifier !== 'function' ||
        typeof classifier.countTokens !== 'function')
    )
      return { ...audit, status: 'unsupported', failure: 'token_counter' }
    const result = await detectDocument(text, {
      signal,
      async infer(masked) {
        if (!classifier) throw new Error('Model unavailable')
        const prior = coverage.completed
        const ner = await detectNer(
          masked,
          classifier,
          runtime.minScore,
          options.chunkTokens,
          {
            signal,
            progress(completed, planned) {
              coverage.completed = prior + completed
              coverage.planned = prior + planned
              options.progress?.(coverage.completed, coverage.planned)
            },
          },
        )
        if (
          coverage.completed !== coverage.planned ||
          coverage.completed === prior
        )
          throw new Error('Incomplete detection')
        return ner
      },
      onDegraded(stage) {
        if (!classifier) return
        failure = stage
        throw new Error('Detection failed')
      },
    })
    if (!classifier)
      return {
        ...audit,
        status: 'degraded',
        failure: 'model_unavailable',
        partialReview: result.reviewSpans,
      }
    return {
      ...audit,
      status: 'complete',
      reviewSpans: result.reviewSpans,
      evidence: result.evidence,
      spans: result.spans,
    }
  } catch {
    return {
      ...audit,
      status: 'failed',
      failure: signal?.aborted ? 'cancelled' : failure,
    }
  }
}
