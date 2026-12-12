import {
  suppressCourtContextSpans,
  type RedactionSpan,
} from '@obiter/redaction-policy'

const TOKEN = /[\p{L}\p{M}\p{N}]+/gu
const START_INSIDE_TOKEN = /(?=[\p{L}\p{M}\p{N}])(?<=([\p{L}\p{M}\p{N}]+))/uy
const END_INSIDE_TOKEN = /(?<=[\p{L}\p{M}\p{N}])[\p{L}\p{M}\p{N}]+/uy
const TITLE_NUMBER =
  /(?<=\btitle[ \t]+number[ \t]*[:.]?[ \t]*)[a-z]{1,3}\d+(?![\p{L}\p{M}\p{N}])/giu
const DVLA_NUMBER =
  /^[A-Z0-9]{5}\d(?:0[1-9]|1[0-2]|5[1-9]|6[0-2])(?:0[1-9]|[12]\d|3[01])\d[A-Z0-9]{3}[A-Z]{2}$/i

function completeToken(text: string, span: RedactionSpan): RedactionSpan {
  START_INSIDE_TOKEN.lastIndex = span.start
  END_INSIDE_TOKEN.lastIndex = span.end
  const start = span.start - (START_INSIDE_TOKEN.exec(text)?.[1].length ?? 0)
  const end = span.end + (END_INSIDE_TOKEN.exec(text)?.[0].length ?? 0)
  return { ...span, start, end, text: text.slice(start, end) }
}

export function completeDetectionCoverage(
  text: string,
  detected: RedactionSpan[],
): RedactionSpan[] {
  const titles = new Map<string, RedactionSpan>()
  for (const { 0: value, index } of text.matchAll(TITLE_NUMBER)) {
    titles.set(value.toLowerCase(), {
      id: `span_title_${index}`,
      start: index,
      end: index + value.length,
      text: value,
      category: 'government_id',
      source: 'uk_supplement',
      confidence: 'high',
      suggestion: 'redact',
    })
  }

  const spans = detected
    .map((detection) => {
      const span = completeToken(text, detection)
      if (titles.has(span.text.toLowerCase())) return undefined
      if (span.category === 'drivers_license' && !DVLA_NUMBER.test(span.text))
        return { ...span, category: 'government_id' as const }
      return span
    })
    .filter((span) => span !== undefined)
  spans.push(...titles.values())

  const covered = new Set(spans.map((span) => `${span.start}:${span.end}`))
  const byFirstToken = new Map<
    string,
    Map<string, { span: RedactionSpan; firstTokenOffset: number }>
  >()
  for (const span of spans) {
    const key = span.text.toLowerCase()
    const first = span.text.matchAll(TOKEN).next().value
    if (!first) continue
    const token = first[0].toLowerCase()
    const values = byFirstToken.get(token) ?? new Map()
    const previous = values.get(key)
    if (!previous || span.suggestion === 'redact')
      values.set(key, { span, firstTokenOffset: first.index })
    byFirstToken.set(token, values)
  }

  for (const token of text.matchAll(TOKEN)) {
    const values = byFirstToken.get(token[0].toLowerCase())
    if (!values) continue
    for (const [key, { span: seed, firstTokenOffset }] of values) {
      const start = token.index - firstTokenOffset
      const end = start + seed.text.length
      const value = text.slice(start, end)
      const range = `${start}:${end}`
      if (start < 0 || covered.has(range) || value.toLowerCase() !== key)
        continue
      const span = {
        ...seed,
        id: `span_repeat_${range}`,
        start,
        end,
        text: value,
      }
      const complete = completeToken(text, span)
      if (complete.start !== start || complete.end !== end) continue
      covered.add(range)
      spans.push(span)
    }
  }

  const byCategory = new Map<RedactionSpan['category'], RedactionSpan>()
  const merged: RedactionSpan[] = []
  for (const span of suppressCourtContextSpans(text, spans).sort(
    (left, right) => left.start - right.start || left.end - right.end,
  )) {
    const previous = byCategory.get(span.category)
    if (previous && span.start <= previous.end) {
      previous.end = Math.max(previous.end, span.end)
      previous.text = text.slice(previous.start, previous.end)
      if (span.suggestion === 'redact') previous.suggestion = 'redact'
    } else {
      byCategory.set(span.category, span)
      merged.push(span)
    }
  }
  return merged
}
