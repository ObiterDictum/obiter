type TokenCounter = (text: string) => number

interface CharWindow {
  readonly start: number
  readonly end: number
}

export function planTokenWindows(
  raw: string,
  counter: TokenCounter,
  budget: number,
  overlap: number,
): CharWindow[] {
  function countTokens(value: string) {
    const n = counter(value)
    if (!Number.isSafeInteger(n) || n < 0)
      throw new Error('Invalid token count')
    return n
  }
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
    const start = segments[i].start
    while (
      j > i + 1 &&
      countTokens(raw.slice(start, segments[j - 1].end)) > budget
    )
      j--
    windows.push({ start, end: segments[j - 1].end })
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
  const counts = new Map<string, number>()
  function segmentSize(value: string) {
    const known = counts.get(value)
    if (known !== undefined) return known
    const size = countTokens(value)
    if (value.length <= 256 && counts.size < 2048) counts.set(value, size)
    return size
  }
  function appendGroup(first: number, after: number) {
    const start = words[first][0]
    const end = words[after - 1][1]
    const tokens = segmentSize(raw.slice(start, end))
    if (tokens <= maxGroupTokens || (after === first + 1 && tokens <= budget)) {
      segments.push({ start, end, tokens })
      return
    }
    if (after > first + 1) {
      for (let word = first; word < after; word++) appendGroup(word, word + 1)
      return
    }
    let from = start
    while (from < end) {
      const probe = boundary(raw, Math.min(end, from + budget * 6))
      const cut =
        countTokens(raw.slice(from, probe)) <= budget
          ? probe
          : fitCharsToBudget(raw, from, probe, budget, countTokens)
      if (cut <= from) throw new Error('Cannot fit code point')
      const size = countTokens(raw.slice(from, cut))
      if (size > budget)
        throw new Error('Cannot fit input within the token budget')
      segments.push({ start: from, end: cut, tokens: size })
      if (cut === end) break
      from = overlapStart(
        raw,
        from,
        cut,
        Math.min(overlap, Math.floor(budget / 2)),
        countTokens,
      )
    }
  }
  for (let first = 0; first < words.length; first += SEGMENT_WORDS_PER_GROUP) {
    appendGroup(first, Math.min(first + SEGMENT_WORDS_PER_GROUP, words.length))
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
    return nextPoint(raw, from)
  }
  let lo = from
  let hi = cut
  let best = from
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const at = boundary(raw, mid)
    if (countTokens(raw.slice(at, cut)) >= overlap) {
      best = at
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return best === from ? nextPoint(raw, from) : best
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
  let best = from
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const at = boundary(raw, mid)
    if (countTokens(raw.slice(from, at)) <= budget) {
      best = at
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return best
}

function boundary(raw: string, index: number) {
  return /[\uDC00-\uDFFF]/u.test(raw[index] ?? '') &&
    /[\uD800-\uDBFF]/u.test(raw[index - 1] ?? '')
    ? index - 1
    : index
}
function nextPoint(raw: string, from: number) {
  return from + ((raw.codePointAt(from) ?? 0) > 0xffff ? 2 : 1)
}
