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
  const places: string[] = []
  for (const code of codes) {
    const place = extentPlaceName(code)
    if (!place)
      return {
        label: trimmed || 'Extent not recorded',
        recorded: trimmed.length > 0,
        hasEnglandAndWales: codes.includes('E') || codes.includes('W'),
      }
    if (!places.includes(place)) places.push(place)
  }
  const last = places.at(-1) ?? ''
  return {
    label:
      places.length === 0
        ? 'Extent not recorded'
        : places.length === 1
          ? last
          : `${places.slice(0, -1).join(', ')} and ${last}`,
    recorded: places.length > 0,
    hasEnglandAndWales: codes.includes('E') || codes.includes('W'),
  }
}

function legislationType(identityOrPath: string) {
  return (
    identityOrPath
      .replace(/^\/?ln\/?/, '')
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

export function isActOrMeasureLegislation(identityOrPath: string) {
  switch (legislationType(identityOrPath)) {
    case 'ukpga':
    case 'asp':
    case 'asc':
    case 'anaw':
    case 'mwa':
    case 'nia':
      return true
    default:
      return false
  }
}

export function isRuleOrOrderLegislation(identityOrPath: string) {
  const type = legislationType(identityOrPath)
  return type === 'uksi' || type === 'nisi'
}

export function legislationEnactmentLabel(
  identityOrPath: string,
  date?: string,
) {
  const made = isRuleOrOrderLegislation(identityOrPath)
  if (!date)
    return made ? 'Date made not recorded' : 'Enactment date not recorded'
  return `${made ? 'Made' : 'Royal Assent'} ${formatDate(date)}`
}

export function legislationExtentNotice(
  identityOrPath: string,
  extent: string | undefined,
) {
  const parsed = legislationExtent(extent)
  if (!parsed.recorded) {
    switch (legislationType(identityOrPath)) {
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
  if (!parsed.hasEnglandAndWales)
    return `Extends to ${parsed.label} only. It is not the law of England and Wales.`
  return null
}
