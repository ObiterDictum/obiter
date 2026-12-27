import type { Decisions, RedactionSpan } from './types'

export class RedactionSpanIntegrityError extends Error {
  readonly spanId: string

  constructor(spanId: string) {
    super(`The stored text for span ${spanId} no longer matches the document.`)
    this.name = 'RedactionSpanIntegrityError'
    this.spanId = spanId
  }
}

export class RedactionCoverageError extends RedactionSpanIntegrityError {
  constructor(spanId: string) {
    super(spanId)
    this.message = `The replacements do not match span ${spanId}.`
    this.name = 'RedactionCoverageError'
  }
}

export interface TokenMap {
  [token: string]: string
}

export interface RedactionRegion {
  start: number
  end: number
  spanIds: string[]
}

export interface RedactionRange {
  start: number
  end: number
  spanId: string
}

export interface PseudonymisedRegion extends RedactionRegion {
  text: string
  token: string
}

const REGION_GAP = /^[ \t]*$/

export function affectsOutput(decision: Decisions[string] | undefined) {
  return (
    decision?.decision === 'accept' ||
    decision?.decision === 'override_redact' ||
    decision?.decision === 'pseudonymise'
  )
}

export function coalesceRanges(
  text: string,
  ranges: readonly RedactionRange[],
): RedactionRegion[] {
  const ordered = [...ranges].sort(
    (left, right) => left.start - right.start || right.end - left.end,
  )
  const regions: RedactionRegion[] = []
  for (const range of ordered) {
    const current = regions.at(-1)
    const joins =
      current !== undefined &&
      (range.start <= current.end ||
        REGION_GAP.test(text.slice(current.end, range.start)))
    if (!current || !joins) {
      regions.push({
        start: range.start,
        end: range.end,
        spanIds: [range.spanId],
      })
      continue
    }
    current.end = Math.max(current.end, range.end)
    if (!current.spanIds.includes(range.spanId))
      current.spanIds.push(range.spanId)
  }
  return regions
}

export function assertSpansCovered(
  spans: readonly RedactionSpan[],
  decisions: Decisions,
  ranges: readonly { start: number; end: number }[],
) {
  const covered: { start: number; end: number }[] = []
  for (const { start, end } of [...ranges].sort(
    (left, right) => left.start - right.start,
  )) {
    const last = covered.at(-1)
    if (last && start <= last.end) last.end = Math.max(last.end, end)
    else covered.push({ start, end })
  }
  let index = 0
  for (const span of affectedSpans(spans, decisions)) {
    while ((covered[index]?.end ?? Infinity) < span.end) index += 1
    const range = covered[index]
    if (!range || range.start > span.start)
      throw new RedactionCoverageError(span.id)
  }
}

function affectedSpans(spans: readonly RedactionSpan[], decisions: Decisions) {
  return spans
    .filter((span) => affectsOutput(decisions[span.id]))
    .sort(
      (left, right) =>
        left.start - right.start ||
        right.end - left.end ||
        left.category.localeCompare(right.category),
    )
}

function matchingSpans(
  text: string,
  spans: readonly RedactionSpan[],
  decisions: Decisions,
) {
  const affected = affectedSpans(spans, decisions)
  for (const span of affected) {
    if (text.slice(span.start, span.end) !== span.text) {
      throw new RedactionSpanIntegrityError(span.id)
    }
  }
  return affected
}

export function coalesceRedactionRegions(
  text: string,
  spans: RedactionSpan[],
  decisions: Decisions,
): RedactionRegion[] {
  const regions = coalesceRanges(
    text,
    matchingSpans(text, spans, decisions).map((span) => ({
      start: span.start,
      end: span.end,
      spanId: span.id,
    })),
  )
  assertSpansCovered(spans, decisions, regions)
  return regions
}

export function pseudonymisedRegions(
  text: string,
  spans: RedactionSpan[],
  decisions: Decisions,
): PseudonymisedRegion[] {
  const merged: {
    end: number
    longest: RedactionSpan
    spans: RedactionSpan[]
  }[] = []
  for (const span of matchingSpans(text, spans, decisions)) {
    const current = merged.at(-1)
    if (!current || span.start >= current.end) {
      merged.push({ end: span.end, longest: span, spans: [span] })
      continue
    }
    current.end = Math.max(current.end, span.end)
    current.spans.push(span)
    if (span.text.length > current.longest.text.length) current.longest = span
  }

  const tokens = new Map<string, string>()
  const nextByCategory = new Map<string, number>()
  const regions = merged.map(({ end, longest, spans: members }) => {
    const start = members[0]?.start ?? end
    const value = text.slice(start, end)
    const key = `${longest.category}:${value}`
    let token = tokens.get(key)
    if (!token) {
      const category = longest.category.toUpperCase()
      const next = (nextByCategory.get(category) ?? 0) + 1
      nextByCategory.set(category, next)
      token = `${category}_${next}`
      tokens.set(key, token)
    }
    return {
      start,
      end,
      spanIds: members.map((span) => span.id),
      text: value,
      token,
    }
  })
  assertSpansCovered(spans, decisions, regions)
  return regions
}

interface Replacement {
  start: number
  end: number
  replacement: string
}

function replace(text: string, replacements: Replacement[]) {
  return replacements
    .sort((left, right) => right.start - left.start || right.end - left.end)
    .reduce(
      (result, replacement) =>
        `${result.slice(0, replacement.start)}${replacement.replacement}${result.slice(replacement.end)}`,
      text,
    )
}

export function applyRedacted(
  text: string,
  spans: RedactionSpan[],
  decisions: Decisions,
): string {
  return replace(
    text,
    coalesceRedactionRegions(text, spans, decisions).map((region) => ({
      start: region.start,
      end: region.end,
      replacement: '[REDACTED]',
    })),
  )
}

export function createTokenMap(
  text: string,
  spans: RedactionSpan[],
  decisions: Decisions,
): TokenMap {
  return Object.fromEntries(
    pseudonymisedRegions(text, spans, decisions).map((region) => [
      region.token,
      region.text,
    ]),
  )
}

export function applyPseudonymised(
  text: string,
  spans: RedactionSpan[],
  decisions: Decisions,
): string {
  return replace(
    text,
    pseudonymisedRegions(text, spans, decisions).map((region) => ({
      start: region.start,
      end: region.end,
      replacement: `[${region.token}]`,
    })),
  )
}
