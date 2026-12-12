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
import { mergeSpans } from './policy'
import { premask, projectMaskedSpan } from './premask'
import type { Span } from './types'

import { completeDetectionCoverage } from './redaction-detection-coverage'
import {
  mergeWindowDetections,
  planDetectionWindows,
  type WindowDetection,
} from './redaction-detection-windows'

export interface DocumentOptions {
  infer: (masked: string) => Promise<Span[]>
  signal?: AbortSignal
  progress?: (completed: number, total: number) => Promise<void>
  onDegraded: (failure: 'inference' | 'projection') => void
}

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

async function detectWindow(text: string, options: DocumentOptions) {
  const deterministic = detectHeuristics(text)
  const supplement = [...supplementSpans(text), ...labelledUkIdentifiers(text)]
  const masked = premask(text, deterministic)

  let projected: Span[] = []
  let failure: 'inference' | 'projection' = 'inference'
  let degraded = false
  try {
    const ner = text ? await options.infer(masked.masked) : []
    options.signal?.throwIfAborted()
    failure = 'projection'
    projected = ner.map((span) => {
      const raw = projectMaskedSpan(span, text, masked)
      if (!raw || /\p{Cs}/u.test(raw.text))
        throw new Error('Invalid projection')
      return raw
    })
  } catch {
    options.signal?.throwIfAborted()
    options.onDegraded(failure)
    degraded = true
  }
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
    degraded,
    reviewSpans,
    evidence,
    spans: compatibilitySpans(text, contributors, supplement),
  }
}

export async function detectDocument(text: string, options: DocumentOptions) {
  const { signal, progress } = options
  signal?.throwIfAborted()
  if (/\p{Cs}/u.test(text)) throw new Error('Invalid source encoding')
  const windows = planDetectionWindows(text)
  const detections: WindowDetection[] = []
  const evidence: DetectionEvidence[] = []
  const spans: Span[] = []
  let degraded = false
  if (progress) await progress(0, windows.length)
  for (const window of windows) {
    signal?.throwIfAborted()
    const { start, end } = window
    const result = await detectWindow(text.slice(start, end), options)
    degraded ||= result.degraded
    detections.push({ window, spans: result.reviewSpans })
    for (const item of result.evidence)
      evidence.push({
        ...item,
        start: item.start + start,
        end: item.end + start,
      })
    for (const span of result.spans)
      spans.push({ ...span, start: span.start + start, end: span.end + start })
    if (progress) await progress(detections.length, windows.length)
  }
  signal?.throwIfAborted()
  const merged =
    detections.length === 1
      ? detections[0].spans
      : mergeWindowDetections(detections, text)
  const reviewSpans = completeDetectionCoverage(text, merged)
  const candidates =
    windows.length === 1
      ? spans
      : mergeSpans(spans).map((span) => ({
          ...span,
          text: text.slice(span.start, span.end),
        }))
  return { degraded, reviewSpans, evidence, spans: candidates }
}
