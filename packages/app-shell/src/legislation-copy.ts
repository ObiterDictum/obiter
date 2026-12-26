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
