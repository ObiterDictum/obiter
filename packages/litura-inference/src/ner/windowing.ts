import type { TokenCounter } from './direct-pipeline'

export interface CharWindow {
  readonly start: number
  readonly end: number
}

interface Segment {
  readonly start: number
  readonly end: number
  readonly tokens: number
}

const SEGMENT_WORDS_PER_GROUP = 16

export function planTokenWindows(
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
