import type { JudgmentParagraph } from '@obiter/contracts'
import {
  parseLegislationActPath,
  parseLegislationProvisionPath,
} from '@obiter/contracts/legislation-paths'

export function judgmentImageUrl(sourceUrl: string | undefined, src: string) {
  if (!sourceUrl || !/^[\w-]+(?:\.[\w-]+)*$/.test(src)) return undefined
  const url = URL.parse(sourceUrl)
  if (
    url?.hostname !== 'caselaw.nationalarchives.gov.uk' ||
    url.protocol !== 'https:'
  )
    return undefined
  return `https://assets.caselaw.nationalarchives.gov.uk/${url.pathname.replace(/^\/+|\/+$/g, '')}/${src}`
}

export function judgmentCitationTarget(
  citation: NonNullable<JudgmentParagraph['citations']>[number],
  heldLegislation?: ReadonlySet<string>,
) {
  const hrefTarget = citationHrefTarget(citation, heldLegislation)
  if (hrefTarget) return hrefTarget
  if (citation.type !== 'legislation' || !citation.canonical) return undefined
  const canonicalPath = legislationCanonicalPath(citation.canonical)
  if (!canonicalPath) return undefined
  const internal = heldLegislationTarget(canonicalPath, '', heldLegislation)
  return internal ?? `https://www.legislation.gov.uk/${canonicalPath}`
}

function citationHrefTarget(
  citation: NonNullable<JudgmentParagraph['citations']>[number],
  heldLegislation?: ReadonlySet<string>,
) {
  if (!citation.href) return undefined
  const url = URL.parse(citation.href)
  if (!url || url.protocol !== 'https:') return undefined
  if (
    citation.type === 'case' &&
    url.hostname === 'caselaw.nationalarchives.gov.uk'
  ) {
    const path = url.pathname.replace(/^\/+|\/+$/g, '')
    return /^[\w-]+(?:\/[\w-]+)+$/.test(path)
      ? `/cases/${path.replaceAll('/', '-')}`
      : undefined
  }
  if (
    citation.type === 'legislation' &&
    ['legislation.gov.uk', 'www.legislation.gov.uk'].includes(url.hostname)
  ) {
    const path = url.pathname.replace(/^\/+|\/+$/g, '').replace(/^id\//, '')
    const internal = heldLegislationTarget(path, url.hash, heldLegislation)
    if (internal) return internal
  }
  return [
    'legislation.gov.uk',
    'www.legislation.gov.uk',
    'caselaw.nationalarchives.gov.uk',
  ].includes(url.hostname)
    ? url.href
    : undefined
}

function heldLegislationTarget(
  path: string,
  hash: string,
  heldLegislation?: ReadonlySet<string>,
) {
  const parsed =
    parseLegislationActPath(path) ?? parseLegislationProvisionPath(path)
  if (
    parsed &&
    (heldLegislation === undefined ||
      heldLegislation.has(parsed.documentIdentity))
  )
    return `/ln/${path}${hash}`
  return undefined
}

function legislationCanonicalPath(canonical: string) {
  const trimmed = canonical.trim()
  const northernIrelandAct = trimmed.match(
    /^(\d{4})\s+c\.\s*(\d+)\s+\(N\.I\.\)(?:\s+s\.\s*(\d+[A-Za-z]?)(?:\([^)]*\))?)?\s*$/,
  )
  if (northernIrelandAct) {
    const [, year, number, section] = northernIrelandAct
    if (Number(year) < 2000) return undefined
    return `nia/${year}/${number}${section ? `/section/${section}` : ''}`
  }
  const act = trimmed.match(
    /^(\d{4})\s+(c\.|asp|asc|anaw|nawm)\s*(\d+)(?:\s+s\.\s*(\d+[A-Za-z]?)(?:\([^)]*\))?)?\s*$/,
  )
  if (act) {
    const [, year, marker, number, section] = act
    const type = marker === 'c.' ? 'ukpga' : marker === 'nawm' ? 'mwa' : marker
    return `${type}/${year}/${number}${section ? `/section/${section}` : ''}`
  }
  const instrument = trimmed.match(/^SI\s+(\d{4})\/(\d+)(\s+\(N\.I\.\))?\s*$/)
  if (!instrument) return undefined
  const [, year, number, northernIreland] = instrument
  return `${northernIreland ? 'nisi' : 'uksi'}/${year}/${number}`
}

export function judgmentAnnotations(
  text: string,
  paragraph?: JudgmentParagraph,
) {
  const valid = (offset: number) =>
    Number.isInteger(offset) && offset >= 0 && offset <= text.length
  let end = 0
  const citations = (paragraph?.citations ?? [])
    .filter(
      (c) =>
        valid(c.offset) &&
        Number.isInteger(c.length) &&
        c.length > 0 &&
        c.offset + c.length <= text.length,
    )
    .sort((a, b) => a.offset - b.offset || b.length - a.length)
    .filter((c) => {
      if (c.offset < end) return false
      end = c.offset + c.length
      return true
    })
  return {
    citations,
    footnotes: paragraph?.footnotes?.filter((f) => valid(f.offset)) ?? [],
    images: paragraph?.images?.filter((i) => valid(i.offset)) ?? [],
  }
}
