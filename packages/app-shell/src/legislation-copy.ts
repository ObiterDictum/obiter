import { formatDate } from './format'

function extentPlaceName(code: string) {
  switch (code) {
    case 'E':
      return 'England'
    case 'W':
      return 'Wales'
    case 'S':
      return 'Scotland'
    case 'N.I.':
    case 'NI':
      return 'Northern Ireland'
    default:
      return undefined
  }
}

export function legislationExtent(extent: string | undefined) {
  const trimmed = extent?.trim() ?? ''
  const codes = trimmed
    ? trimmed
        .split('+')
        .map((code) => code.trim())
        .filter(Boolean)
    : []
  if (codes.length === 0)
    return {
      label: 'Extent not recorded',
      recorded: false,
      unknownCode: false,
      hasEngland: false,
      hasWales: false,
      hasEnglandOrWales: false,
    }
  const places: string[] = []
  for (const code of codes) {
    const place = extentPlaceName(code)
    if (!place)
      return {
        label: 'Extent not recognised',
        recorded: true,
        unknownCode: true,
        hasEngland: false,
        hasWales: false,
        hasEnglandOrWales: false,
      }
    if (!places.includes(place)) places.push(place)
  }
  const last = places.at(-1) ?? ''
  const hasEngland = codes.includes('E')
  const hasWales = codes.includes('W')
  return {
    label:
      places.length === 1
        ? last
        : `${places.slice(0, -1).join(', ')} and ${last}`,
    recorded: true,
    unknownCode: false,
    hasEngland,
    hasWales,
    hasEnglandOrWales: hasEngland || hasWales,
  }
}

function legislationType(identityOrPath: string) {
  return (
    identityOrPath
      .replace(/^\/?ln\//, '')
      .replace(/^\/+/, '')
      .split('/')[0] ?? ''
  )
}

export function legislationTypeName(identityOrPath: string) {
  switch (legislationType(identityOrPath)) {
    case 'ukpga':
      return 'UK Public General Act'
    case 'asp':
      return 'Act of the Scottish Parliament'
    case 'asc':
      return 'Act of Senedd Cymru'
    case 'anaw':
      return 'Act of the National Assembly for Wales'
    case 'mwa':
      return 'Measure of the National Assembly for Wales'
    case 'nia':
      return 'Act of the Northern Ireland Assembly'
    case 'nisi':
      return 'Northern Ireland Order in Council'
    case 'uksi':
      return 'UK Statutory Instrument'
    default:
      return 'Legislation'
  }
}

export type LegislationKind = 'act' | 'measure' | 'instrument' | 'unknown'

export function legislationKind(identityOrPath: string): LegislationKind {
  switch (legislationType(identityOrPath)) {
    case 'ukpga':
    case 'asp':
    case 'asc':
    case 'anaw':
    case 'nia':
      return 'act'
    case 'mwa':
      return 'measure'
    case 'nisi':
    case 'uksi':
      return 'instrument'
    default:
      return 'unknown'
  }
}

export function legislationEnactmentLabel(
  identityOrPath: string,
  date?: string,
) {
  const kind = legislationKind(identityOrPath)
  if (!date)
    return kind === 'instrument'
      ? 'Date made not recorded'
      : kind === 'measure'
        ? 'Date approved not recorded'
        : 'Enactment date not recorded'
  const label =
    kind === 'instrument'
      ? 'Made'
      : kind === 'measure'
        ? 'Approved'
        : 'Royal Assent'
  return `${label} ${formatDate(date)}`
}

export function legislationExtentNotice(
  identityOrPath: string,
  extent: string | undefined,
) {
  const parsed = legislationExtent(extent)
  if (parsed.unknownCode)
    return 'Extent not recognised. Check where this applies before relying on it.'
  const type = legislationType(identityOrPath)
  if (!parsed.recorded) {
    switch (type) {
      case 'asp':
      case 'asc':
      case 'anaw':
      case 'mwa':
      case 'nia':
      case 'nisi':
        return 'Extent not recorded. Check where this applies before relying on it.'
      default:
        return null
    }
  }
  if (['asc', 'anaw', 'mwa'].includes(type) && parsed.hasEngland)
    return 'Check whether this applies only in relation to Wales.'
  if (!parsed.hasEngland && parsed.hasWales)
    return `Extends to ${parsed.label} only. It is not the law of England.`
  if (!parsed.hasEnglandOrWales)
    return `Extends to ${parsed.label} only. It is not the law of England and Wales.`
  return null
}

export function legislationNotices(
  identityOrPath: string,
  extent: string | undefined,
  notice?: string,
) {
  const extentNotice = legislationExtentNotice(identityOrPath, extent)
  if (!extentNotice) return notice ? [notice] : []
  if (!notice) return [extentNotice]
  if (notice === extentNotice || notice.includes(extentNotice)) return [notice]
  return [extentNotice, notice]
}
