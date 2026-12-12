import {
  normalizePersonDetections,
  sameTextKey,
} from '@obiter/redaction-policy'
import type { Span } from './types'

const nameWord = /[\p{L}\p{M}\p{N}_'’-]+/gu

export function repeatedNames(
  text: string,
  detections: readonly Span[],
): Span[] {
  const seeds = new Map<string, Map<string, Span>>()
  const existing = new Map<number, number>()
  for (const span of detections) {
    if (span.label !== 'GIVEN_NAME' && span.label !== 'SURNAME') continue
    existing.set(span.start, Math.max(span.end, existing.get(span.start) ?? 0))
    const key = sameTextKey(span.text)
    if (
      span.score < 0.8 ||
      !/^\p{L}[\p{L}\p{M}'’-]+(?: \p{L}[\p{L}\p{M}'’-]+){1,4}$/u.test(key)
    )
      continue
    const first = key.split(' ')[0]
    const choices = seeds.get(first) ?? new Map<string, Span>()
    if ((choices.get(key)?.score ?? -1) < span.score) choices.set(key, span)
    seeds.set(first, choices)
  }
  if (!seeds.size) return []
  const found: Span[] = []
  const words = [...text.matchAll(nameWord)]
  for (const [i, word] of words.entries()) {
    const start = word.index
    const choices = seeds.get(sameTextKey(word[0]))
    if (!choices) continue
    let match: Span | undefined
    for (let j = i + 1; j < words.length && j < i + 5; j++) {
      const prev = words[j - 1]
      const next = words[j]
      if (
        !/^[ \t]+$/u.test(text.slice(prev.index + prev[0].length, next.index))
      )
        break
      const end = next.index + next[0].length
      const value = text.slice(start, end)
      const seed = choices.get(sameTextKey(value))
      if (seed) match = { ...seed, start, end, text: value }
    }
    if (match && match.end > (existing.get(start) ?? 0)) found.push(match)
  }
  return normalizePersonDetections(text, found).map((span) => ({
    ...span,
    score: 0.6,
  }))
}
