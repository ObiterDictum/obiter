import type {
  RedactionSpan,
  SpanCategory,
  SpanSource,
  SpanSuggestion,
} from './types'
import { suggestedAction } from './merge'

export interface RampartSpanInput {
  start: number
  end: number
  text?: string
  label?: string
  entity?: string
  score?: number
}

export interface RampartOutput {
  text: string
  spans: RampartSpanInput[]
}

interface LabelMapping {
  category: SpanCategory
  source: SpanSource
  suggestion?: SpanSuggestion
}

interface LabelMap {
  readonly [label: string]: LabelMapping
}

function model(
  category: SpanCategory,
  suggestion?: SpanSuggestion,
): LabelMapping {
  return { category, source: 'rampart_model', suggestion }
}

function pattern(category: SpanCategory): LabelMapping {
  return { category, source: 'rampart_deterministic' }
}

const labelMap: LabelMap = {
  PERSON: model('person_name'),
  HONORIFIC: model('person_name'),
  POST_NOMINAL: model('person_name'),
  ORGANISATION: model('organisation_name'),
  ADDRESS: model('address'),
  EMAIL: pattern('email'),
  PHONE: model('phone'),
  URL: pattern('url'),
  IP_ADDRESS: pattern('ip_address'),
  DEVICE_ID: model('ip_address'),
  USERNAME: model('account_number'),
  DATE_OF_BIRTH: model('date', 'redact'),
  PRIVATE_DATE: model('date'),
  PASSPORT: model('passport'),
  DRIVERS_LICENSE: model('drivers_license'),
  NATIONAL_INSURANCE: model('national_insurance'),
  TAX_ID: model('government_id'),
  GOVERNMENT_ID: model('government_id'),
  NHS_NUMBER: model('government_id'),
  CHI_NUMBER: model('government_id'),
  PATIENT_ID: model('government_id'),
  MEDICAL_RECORD_NUMBER: model('government_id'),
  BANK_ACCOUNT: model('account_number'),
  SORT_CODE: model('account_number'),
  ROUTING_NUMBER: model('account_number'),
  PAYMENT_CARD: model('account_number'),
  CREDIT_CARD: pattern('account_number'),
  SSN: pattern('government_id'),
  CASE_REFERENCE: model('case_reference'),
  CLIENT_REFERENCE: model('case_reference'),
  SERVICE_REFERENCE: model('case_reference'),
  SECRET: model('secret'),
}

function confidence(score: number | undefined): RedactionSpan['confidence'] {
  if (score === undefined || score >= 0.85) return 'high'
  if (score >= 0.6) return 'medium'
  return 'low'
}

const PERSON_NAME_DENYLIST = new Set([
  'kimi',
  'gpt',
  'chatgpt',
  'claude',
  'gemini',
  'grok',
  'qwen',
  'deepseek',
  'openai',
  'anthropic',
  'mistral',
  'llama',
  'copilot',
])

const PERSON_NAME_TITLES = new Set([
  'dear',
  'mr',
  'mrs',
  'ms',
  'miss',
  'mx',
  'dr',
  'prof',
  'professor',
  'sir',
  'madam',
  'lord',
  'lady',
  'dame',
  'rev',
  'hon',
  'judge',
  'justice',
  'lj',
  'ljj',
  'jj',
  'hhj',
  'dj',
  'ddj',
  'cjj',
  'djj',
  'jsc',
  'recorder',
  'chancellor',
])

const LEADING_WORD_RE = /^(\p{L}[\p{L}\p{M}]*)(\.?)([ \t'’.-]+)/u
const SOLE_WORD_RE = /^(\p{L}[\p{L}\p{M}]*)[.,]?$/u
const JUDICIAL_SUFFIX = /[ \t]+(?:LJJ?|HHJ|DD?J|JJ|JSC)[.,]?$/u
const UPPERCASE_HEADING =
  /^(?=[^\r\n]*\p{Lu})[\p{Lu}\p{M}\p{N}\p{P}\p{Zs}\t]+$/u
const PURE_UPPERCASE_FULL_NAME =
  /^\p{Lu}[\p{Lu}\p{M}'’-]+(?:[ \t]+\p{Lu}[\p{Lu}\p{M}'’.-]*)+$/u
const NAME_WORD =
  "(?:[\\p{Lu}\\p{Lo}][\\p{L}\\p{M}]{0,2}\\.|(?:\\p{Lu}\\.)+|(?:(?:al|el|ul)-|d['’])?[\\p{Lu}\\p{Lo}][\\p{L}\\p{M}'’-]*)"
const NAME_PARTICLE =
  '(?:da|de|del|della|den|der|di|dos|du|la|le|ten|ter|van|von|al|ap|bin|bint|el|ibn|y)'
const NAME_BREAK = '[ \\t]*\\r?\\n[ \\t]*'
const NAME_RUN = new RegExp(
  `(?<![\\p{L}\\p{M}\\p{N}])(?:(?:${NAME_WORD}|${NAME_PARTICLE})(?:[ \\t]+|${NAME_BREAK}))*${NAME_WORD}(?![\\p{L}\\p{M}\\p{N}])`,
  'gu',
)
const FULL_NAME = new RegExp(
  `^${NAME_WORD}[ \\t]+(?:(?:${NAME_WORD}|${NAME_PARTICLE})[ \\t]+)*${NAME_WORD}$`,
  'u',
)
const JUDICIAL_PREFIX =
  /^(?:the[ \t]+)?(?:(?:his|her)[ \t]+honour|(?:deputy[ \t]+)?(?:district|circuit|high[ \t]+court)[ \t]+judge|chief[ \t]+justice)(?=$|[ \t.,])[ \t.,]*/iu

function trimLeadingTitles(text: string, start: number, end: number): number {
  let offset =
    start + (JUDICIAL_PREFIX.exec(text.slice(start, end))?.[0].length ?? 0)
  while (offset < end) {
    const remainder = text.slice(offset, end)
    const match = LEADING_WORD_RE.exec(remainder)
    if (match) {
      if (!PERSON_NAME_TITLES.has(match[1].toLowerCase())) break
      offset += match[0].length
      continue
    }
    const sole = SOLE_WORD_RE.exec(remainder)
    if (sole && PERSON_NAME_TITLES.has(sole[1].toLowerCase())) offset = end
    break
  }
  return offset
}

function isDeniedPersonName(text: string) {
  const normalized = text.trim().toLowerCase()
  if (normalized.length === 0) return true
  if (PERSON_NAME_DENYLIST.has(normalized)) return true
  return false
}

interface TextRange {
  start: number
  end: number
}

function namesAcrossLines(text: string): TextRange[] {
  if (!text.includes('\n')) return [{ start: 0, end: text.length }]
  const onlyNames = !/[\p{L}\p{N}]/u.test(text.replace(NAME_RUN, ''))
  return [...text.matchAll(NAME_RUN)]
    .filter(({ 0: run, index }) => onlyNames || index === 0 || /\s/u.test(run))
    .flatMap(({ 0: run, index }) => {
      const lines = [...run.matchAll(/\S(?:[^\r\n]*\S)?/gu)].map((line) => ({
        start: index + line.index,
        end: index + line.index + line[0].length,
      }))
      const separate =
        lines.length > 2 ||
        lines.every(({ start, end }) => FULL_NAME.test(text.slice(start, end)))
      return separate ? lines : [{ start: index, end: index + run.length }]
    })
}

export function normalizePersonDetections<T extends RampartSpanInput>(
  text: string,
  spans: readonly T[],
): T[] {
  return spans.flatMap((span) => {
    if ((span.label ?? span.entity) !== 'PERSON') return [span]
    const { start, end } = withoutTitles(text, span)
    return namesAcrossLines(text.slice(start, end))
      .map((name) =>
        withoutTitles(text, {
          start: start + name.start,
          end: start + name.end,
        }),
      )
      .filter((name) => isPersonName(text, name, span.score ?? 0))
      .map((name) => ({
        ...span,
        ...name,
        text: text.slice(name.start, name.end),
      }))
  })
}

function withoutTitles(text: string, range: TextRange): TextRange {
  const start = trimLeadingTitles(text, range.start, range.end)
  const suffix = JUDICIAL_SUFFIX.exec(text.slice(start, range.end))?.[0] ?? ''
  return { start, end: range.end - suffix.length }
}

function isPersonName(text: string, { start, end }: TextRange, score: number) {
  const name = text.slice(start, end)
  if (isDeniedPersonName(name)) return false
  const onOneLine = name.replace(/\s*\n\s*/u, ' ')
  if (score >= 0.98 || !UPPERCASE_HEADING.test(onOneLine)) return true
  const lineStart = text.lastIndexOf('\n', start - 1) + 1
  const nextBreak = text.indexOf('\n', end)
  const line = text
    .slice(lineStart, nextBreak === -1 ? text.length : nextBreak)
    .replace(/\s*\n\s*/u, ' ')
  const looksLikeSignatureName =
    score >= 0.8 &&
    PURE_UPPERCASE_FULL_NAME.test(onOneLine) &&
    PURE_UPPERCASE_FULL_NAME.test(line.trim())
  return looksLikeSignatureName || !UPPERCASE_HEADING.test(line)
}

export function mapRampartSpans(output: RampartOutput): RedactionSpan[] {
  return output.spans
    .filter((span) => span.start < span.end)
    .map((span, index) =>
      mapRampartSpan(output.text, span, `span_rampart_${span.start}_${index}`),
    )
    .sort((left, right) => left.start - right.start || left.end - right.end)
}

const POST_NOMINALS =
  /^(?:[KQ]C|LJJ?|JJ?|JSC|P|MR|C[BHV]E|CB|CH|[OMDK]BE|GBE|TD|DL|JP|MP|QPM|BA|MA|LL[BM]|BSc|MSc|MBA|PhD|DPhil|MD|MB|MBBS|MBChB|BM|BS|FRC[A-Z]+|MRC[A-Z]+|FCA|ACA|FRICS|MRICS|CEng|RN|FRS)$/u

function isTitleOrPostNominal(label: string, text: string): boolean {
  if (label === 'HONORIFIC')
    return trimLeadingTitles(text, 0, text.length) === text.length
  if (label === 'POST_NOMINAL')
    return text
      .split(/[\s,()]+/u)
      .filter(Boolean)
      .every((part) => POST_NOMINALS.test(part.replaceAll('.', '')))
  return false
}

const PLAUSIBLE_YEAR = /(?<!\d)(?:18|19|20)\d{2}(?!\d)/u

function isBareNumber(text: string): boolean {
  return (
    /\d{6}/u.test(text) ||
    (/^[\d\s-]+$/u.test(text) && !PLAUSIBLE_YEAR.test(text))
  )
}

function mappingFor(label: string, text: string): LabelMapping {
  if (!Object.hasOwn(labelMap, label)) {
    throw new Error(`Unrecognised Rampart label: ${label}`)
  }
  if (label === 'PRIVATE_DATE' && isBareNumber(text)) {
    return labelMap.BANK_ACCOUNT
  }
  return labelMap[label]
}

function mapRampartSpan(
  text: string,
  span: RampartSpanInput,
  id: string,
): RedactionSpan {
  const label = span.label ?? span.entity
  if (!label) throw new Error('Unrecognised Rampart label: <missing>')
  const sliced = text.slice(span.start, span.end)
  const mapping = mappingFor(label, sliced)
  return {
    id,
    start: span.start,
    end: span.end,
    text: sliced,
    category: mapping.category,
    source: mapping.source,
    confidence: confidence(span.score),
    suggestion: isTitleOrPostNominal(label, sliced)
      ? 'keep'
      : (mapping.suggestion ?? suggestedAction(mapping.category)),
  }
}

export function reconcileRampartSpans(
  text: string,
  spans: readonly RampartSpanInput[],
): RedactionSpan[] {
  const contributors = spans
    .filter((span) => span.start < span.end)
    .map((span, index) => ({
      span,
      mapped: mapRampartSpan(text, span, `span_rampart_${span.start}_${index}`),
    }))
    .sort(
      (left, right) =>
        left.mapped.start - right.mapped.start ||
        left.mapped.end - right.mapped.end,
    )

  const clusters: Contributor[][] = []
  let coveredTo = -1
  for (const contributor of contributors) {
    const current = clusters[clusters.length - 1]
    if (current !== undefined && contributor.mapped.start < coveredTo) {
      current.push(contributor)
      coveredTo = Math.max(coveredTo, contributor.mapped.end)
      continue
    }
    clusters.push([contributor])
    coveredTo = contributor.mapped.end
  }

  return clusters
    .map((cluster, index) => {
      const winner = cluster.reduce((best, candidate) =>
        comparesAbove(candidate, best) > 0 ? candidate : best,
      )
      const start = Math.min(...cluster.map((c) => c.mapped.start))
      const end = Math.max(...cluster.map((c) => c.mapped.end))
      const redacts = cluster.some((c) => c.mapped.suggestion === 'redact')
      return {
        ...winner.mapped,
        id: `span_rampart_${start}_${index}`,
        start,
        end,
        text: text.slice(start, end),
        suggestion: redacts ? ('redact' as const) : winner.mapped.suggestion,
      }
    })
    .sort((left, right) => left.start - right.start || left.end - right.end)
}

interface Contributor {
  readonly span: RampartSpanInput
  readonly mapped: RedactionSpan
}

function comparesAbove(candidate: Contributor, incumbent: Contributor): number {
  const candidateScore = normalizedScore(candidate.span.score)
  const incumbentScore = normalizedScore(incumbent.span.score)
  if (candidateScore !== incumbentScore) return candidateScore - incumbentScore
  const left = candidate.mapped
  const right = incumbent.mapped
  const leftLength = left.end - left.start
  const rightLength = right.end - right.start
  if (leftLength !== rightLength) return leftLength - rightLength
  if (left.source !== right.source)
    return left.source === 'rampart_deterministic' ? 1 : -1
  return left.category < right.category
    ? -1
    : left.category > right.category
      ? 1
      : 0
}

function normalizedScore(score: number | undefined): number {
  return typeof score === 'number' && Number.isFinite(score) ? score : 0
}
