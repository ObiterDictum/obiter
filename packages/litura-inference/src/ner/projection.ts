import type { RawEntity } from './batch'
const COMBINING_MARKS_RE = /\p{M}/gu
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

export function foldForModel(raw: string): FoldedProjection {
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
    if (!folded && rawEnd.length) rawEnd[rawEnd.length - 1] = i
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

export function buildTokenIndexOffsets(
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
    if (piece.length === 0 || at < 0 || !folded.text.startsWith(piece, at)) {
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

export function mergeBioTokens(
  entities: RawEntity[],
  folded: FoldedProjection,
  indexOffsets?: ReadonlyArray<readonly [number, number]>,
  strict = false,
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

  let previousIndex = 0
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
    if (rawLabel === undefined) {
      if (strict) throw new Error('Missing entity label')
      continue
    }
    const { prefix, base } = stripBio(rawLabel)

    const normalized = normalizeTokenPiece(entity.word ?? '')
    const indexed = offsetFromTokenIndex(indexOffsets, entity.index)
    let start: number
    let end: number
    if (strict) {
      if (
        !indexed ||
        entity.index === undefined ||
        entity.index <= previousIndex ||
        !Number.isSafeInteger(entity.index)
      )
        throw new Error('Invalid token order or offset')
      previousIndex = entity.index
    }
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
