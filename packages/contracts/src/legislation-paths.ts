export function createCanonicalProvisionPath(
  documentIdentity: string,
  labelPath: string,
) {
  if (!labelPath) return `/ln/${documentIdentity}`
  return `/ln/${documentIdentity}/${labelPath}`
}

export function createCanonicalActPath(documentIdentity: string) {
  return `/ln/${documentIdentity}`
}

export function encodeLegislationPath(path: string) {
  return path
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/')
}

const supportedLegislationActTypes = [
  'ukpga',
  'asp',
  'asc',
  'anaw',
  'mwa',
  'nia',
  'nisi',
  'uksi',
]

export function isSupportedLegislationActType(actType: string): boolean {
  return supportedLegislationActTypes.includes(actType)
}

export const firstUkpgaYear = 1801

export function isCanonicalActYear(year: string): boolean {
  return /^[0-9]{4}$/.test(year) && Number(year) >= firstUkpgaYear
}

const regnalReign = /^[A-Z][a-z]+[0-9]*(?:and[0-9]+[A-Z][a-z]+[0-9]*)*$/
const regnalSession = /^[0-9]+(?:-[0-9]+)*$/

function splitDocumentIdentity(
  parts: string[],
): { documentIdentity: string; rest: string[] } | null {
  const [actType, first, second, third] = parts
  if (!actType || !isSupportedLegislationActType(actType) || !first || !second)
    return null
  if (actType === 'ukpga') {
    if (isCanonicalActYear(first)) {
      if (!/^\d+$/.test(second)) return null
      return {
        documentIdentity: `${actType}/${first}/${second}`,
        rest: parts.slice(3),
      }
    }
    if (!regnalReign.test(first) || !regnalSession.test(second)) return null
    if (!third || !/^\d+$/.test(third)) return null
    return {
      documentIdentity: `${actType}/${first}/${second}/${third}`,
      rest: parts.slice(4),
    }
  }
  if (!isCanonicalActYear(first) || !/^\d+$/.test(second)) return null
  return {
    documentIdentity: `${actType}/${first}/${second}`,
    rest: parts.slice(3),
  }
}

function pathParts(path: string) {
  const raw = path.replace(/^\/?ln\/?/, '').replace(/^\/+/, '')
  const parts: string[] = []
  for (const segment of raw.split('/')) {
    if (!segment) continue
    let decoded: string
    try {
      decoded = decodeURIComponent(segment)
    } catch {
      return null
    }
    if (
      decoded === '.' ||
      decoded === '..' ||
      decoded.includes('/') ||
      decoded.includes('\\') ||
      decoded.includes('?') ||
      decoded.includes('#') ||
      [...decoded].some((char) => {
        const code = char.charCodeAt(0)
        return code < 0x20 || code === 0x7f
      })
    )
      return null
    parts.push(decoded)
  }
  return parts
}

export function parseLegislationActPath(path: string): {
  documentIdentity: string
} | null {
  const parts = pathParts(path)
  if (!parts) return null
  const split = splitDocumentIdentity(parts)
  if (!split || split.rest.length > 0) return null
  return { documentIdentity: split.documentIdentity }
}

export function parseLegislationProvisionPath(path: string): {
  documentIdentity: string
  labelPath: string
  provisionId: string
} | null {
  const parts = pathParts(path)
  if (!parts) return null
  const split = splitDocumentIdentity(parts)
  if (!split || split.rest.length === 0) return null
  const labelPath = split.rest.join('/')
  return {
    documentIdentity: split.documentIdentity,
    labelPath,
    provisionId: `${split.documentIdentity}/${labelPath}`,
  }
}
