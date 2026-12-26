import { describe, expect, it } from 'bun:test'
import { legislationExtent } from './legislation-copy'

describe('legislationExtent', () => {
  it('names each extent code in words', () => {
    expect(legislationExtent('E+W+S')).toEqual({
      label: 'England, Wales and Scotland',
      recorded: true,
      hasEnglandAndWales: true,
    })
    expect(legislationExtent('E+W')).toEqual({
      label: 'England and Wales',
      recorded: true,
      hasEnglandAndWales: true,
    })
    expect(legislationExtent('S')).toEqual({
      label: 'Scotland',
      recorded: true,
      hasEnglandAndWales: false,
    })
    expect(legislationExtent('N.I.')).toEqual({
      label: 'Northern Ireland',
      recorded: true,
      hasEnglandAndWales: false,
    })
    expect(legislationExtent('NI')).toEqual({
      label: 'Northern Ireland',
      recorded: true,
      hasEnglandAndWales: false,
    })
  })

  it('keeps extent not recorded when no extent is supplied', () => {
    expect(legislationExtent(undefined).label).toBe('Extent not recorded')
    expect(legislationExtent('').label).toBe('Extent not recorded')
  })

  it('keeps an unknown extent as sent rather than guessing', () => {
    expect(legislationExtent('E+unknown').label).toBe('E+unknown')
  })
})
