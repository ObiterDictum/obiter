import { describe, expect, it } from 'bun:test'
import {
  isActOrMeasureLegislation,
  isRuleOrOrderLegislation,
  legislationEnactmentLabel,
  legislationExtent,
  legislationExtentNotice,
  legislationTypeName,
} from './legislation-copy'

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

describe('legislationTypeName', () => {
  it('names every supported type from its identity path', () => {
    expect(legislationTypeName('ukpga/2010/15')).toBe('UK Public General Act')
    expect(legislationTypeName('/ln/asp/2024/1/section/1')).toBe(
      'Act of the Scottish Parliament',
    )
    expect(legislationTypeName('asc/2024/1')).toBe('Act of Senedd Cymru')
    expect(legislationTypeName('anaw/2006/1')).toBe(
      'Act of the National Assembly for Wales',
    )
    expect(legislationTypeName('mwa/2011/1')).toBe(
      'Measure of the National Assembly for Wales',
    )
    expect(legislationTypeName('nia/2011/5')).toBe(
      'Act of the Northern Ireland Assembly',
    )
    expect(legislationTypeName('nisi/1996/1919')).toBe(
      'Northern Ireland Order in Council',
    )
    expect(legislationTypeName('uksi/1998/3132')).toBe(
      'UK Statutory Instrument',
    )
    expect(legislationTypeName('unknown/2020/1')).toBe('Legislation')
  })

  it('treats Acts and Measures as Acts but Rules and Orders as legislation', () => {
    for (const identity of [
      'ukpga/2010/15',
      'asp/2024/1',
      'asc/2024/1',
      'anaw/2006/1',
      'mwa/2011/1',
      'nia/2011/5',
    ])
      expect(isActOrMeasureLegislation(identity)).toBe(true)
    for (const identity of ['nisi/1996/1919', 'uksi/1998/3132'])
      expect(isActOrMeasureLegislation(identity)).toBe(false)
    for (const identity of ['nisi/1996/1919', 'uksi/1998/3132'])
      expect(isRuleOrOrderLegislation(identity)).toBe(true)
    expect(isRuleOrOrderLegislation('ukpga/2010/15')).toBe(false)
  })
})

describe('legislationEnactmentLabel', () => {
  it('gives Royal Assent for Acts and Measures', () => {
    expect(legislationEnactmentLabel('ukpga/2010/15', '2010-04-08')).toBe(
      'Royal Assent 8 Apr 2010',
    )
    expect(legislationEnactmentLabel('asp/2024/1')).toBe(
      'Enactment date not recorded',
    )
  })

  it('says made for statutory instruments and Northern Ireland Orders', () => {
    expect(legislationEnactmentLabel('uksi/2024/1', '2024-01-02')).toBe(
      'Made 2 Jan 2024',
    )
    expect(legislationEnactmentLabel('nisi/1996/1919')).toBe(
      'Date made not recorded',
    )
  })
})

describe('legislationExtentNotice', () => {
  it('warns when a recorded extent leaves out England and Wales', () => {
    expect(legislationExtentNotice('asp/2024/1', 'S')).toBe(
      'Extends to Scotland only. It is not the law of England and Wales.',
    )
    expect(legislationExtentNotice('nisi/1996/1919', 'N.I.')).toBe(
      'Extends to Northern Ireland only. It is not the law of England and Wales.',
    )
    expect(legislationExtentNotice('ukpga/2010/15', 'E+W')).toBeNull()
  })

  it('warns for a devolved Act or Order with no recorded extent', () => {
    for (const identity of [
      'asp/2024/1',
      'asc/2024/1',
      'anaw/2006/1',
      'mwa/2011/1',
      'nia/2011/5',
      'nisi/1996/1919',
    ])
      expect(legislationExtentNotice(identity, '')).toBe(
        'Extent not recorded. Check where this applies before relying on it.',
      )
    expect(legislationExtentNotice('ukpga/2010/15', '')).toBeNull()
  })
})
