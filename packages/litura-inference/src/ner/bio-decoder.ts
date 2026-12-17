import type { PiiLabel, Span } from '../types'
import type { RawEntity, TokenClassifier } from './direct-pipeline'
import { EXTEND_SCORE, repairSpans } from './span-repair'

const GROUP_TO_LABEL = new Map<string, PiiLabel>([
  ['GIVEN_NAME', 'GIVEN_NAME'],
  ['GIVENNAME', 'GIVEN_NAME'],
  ['SURNAME', 'SURNAME'],
  ['LASTNAME', 'SURNAME'],
  ['EMAIL', 'EMAIL'],
  ['PHONE', 'PHONE'],
  ['URL', 'URL'],
  ['TAX_ID', 'TAX_ID'],
  ['BANK_ACCOUNT', 'BANK_ACCOUNT'],
  ['ROUTING_NUMBER', 'ROUTING_NUMBER'],
  ['GOVERNMENT_ID', 'GOVERNMENT_ID'],
  ['PASSPORT', 'PASSPORT'],
  ['DRIVERS_LICENSE', 'DRIVERS_LICENSE'],
  ['BUILDING_NUMBER', 'BUILDING_NUMBER'],
  ['STREET_NAME', 'STREET_NAME'],
  ['SECONDARY_ADDRESS', 'SECONDARY_ADDRESS'],
  ['SECADDRESS', 'SECONDARY_ADDRESS'],
  ['CITY', 'CITY'],
  ['STATE', 'STATE'],
  ['ZIP_CODE', 'ZIP_CODE'],
])

const COMBINING_MARKS_RE = /\p{M}/gu
const ALL_CAPS_WORD_RE = /\b[A-Z]{2,}\b/g

export function prepareForNer(raw: string): string {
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

export function finishNerWindow(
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
    const label = GROUP_TO_LABEL.get(entity.group.toUpperCase())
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

interface BioParts {
  readonly prefix: 'B' | 'I' | null
  readonly base: string
}

function stripBio(label: string): BioParts {
  const m = /^([BI])-(.+)$/.exec(label)
  if (!m) return { prefix: null, base: label }
  return { prefix: m[1] === 'B' ? 'B' : 'I', base: m[2] }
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

interface NormalizedTokenPiece {
  readonly piece: string
  readonly isWordPieceContinuation: boolean
  readonly hasWordBoundaryPrefix: boolean
}

function normalizeTokenPiece(token: string): NormalizedTokenPiece {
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
