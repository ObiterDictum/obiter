import type { RedactionSpan, SpanCategory } from './types'

// Legal: A court reference belongs under its own category. A court's location is not a person's address.
const claimNumber =
  /(?<=\b(?:Claim|Case)[ \t]+No[.:]?[ \t]*)[A-Z0-9][A-Z0-9/-]*/g

const courtType = String.raw`(?:County|Crown|High|Family|Magistrates'?)`
const place = String.raw`[A-Z][\p{L}'-]*(?:[ \t]+[A-Z][\p{L}'-]*)*`

const placeAfterCourt = new RegExp(
  String.raw`(?<=\b${courtType}[ \t]+Court[ \t]+at[ \t]+)${place}`,
  'gu',
)

const placeBeforeCourt = new RegExp(
  String.raw`${place}[ \t]+${courtType}[ \t]+Court\b`,
  'gu',
)

const courtWord = String.raw`[\p{L}'’-]+`
const courtName = new RegExp(
  String.raw`^(?:in[ \t]+)?(?:the[ \t]+)?(?:(?:${courtWord}[ \t]+)?(?:county|crown|family|magistrates['’]?)[ \t]+court|high[ \t]+court(?:[ \t]+of[ \t]+justice)?|supreme[ \t]+court|court[ \t]+of[ \t]+(?:appeal|protection|session)|employment[ \t]+(?:appeal[ \t]+)?tribunal|(?:first-tier|upper)[ \t]+tribunal|house[ \t]+of[ \t]+lords|privy[ \t]+council)(?:[ \t]+at[ \t]+${courtWord}(?:[ \t]+${courtWord}){0,2})?$`,
  'iu',
)

const personalIdentifiers = new Set<SpanCategory>([
  'drivers_license',
  'government_id',
  'account_number',
  'passport',
  'national_insurance',
])

export function isPersonalIdentifier(category: SpanCategory) {
  return personalIdentifiers.has(category)
}

function ranges(text: string, pattern: RegExp): Array<[number, number]> {
  return [...text.matchAll(pattern)].map((match) => [
    match.index,
    match.index + match[0].length,
  ])
}

function within(span: RedactionSpan, bounds: Array<[number, number]>) {
  return bounds.some(([start, end]) => span.start >= start && span.end <= end)
}

export function suppressCourtContextSpans(
  text: string,
  spans: RedactionSpan[],
): RedactionSpan[] {
  const claimNumbers = ranges(text, claimNumber)
  const courtPlaces = [
    ...ranges(text, placeAfterCourt),
    ...ranges(text, placeBeforeCourt),
  ]
  return spans
    .filter((span) => {
      if (span.category === 'address') return !within(span, courtPlaces)
      if (isPersonalIdentifier(span.category))
        return !within(span, claimNumbers)
      return true
    })
    .map((span) =>
      span.category === 'organisation_name' && courtName.test(span.text)
        ? { ...span, suggestion: 'keep' as const }
        : span,
    )
}
