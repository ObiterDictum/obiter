import { describe, expect, it } from 'bun:test'
import {
  legislationEnactmentLabel,
  legislationExtent,
  legislationExtentNotice,
  legislationKind,
  legislationNotices,
  legislationTypeName,
} from './legislation-copy'

describe('legislationExtent', () => {
  it('names each extent code in words', () => {
    expect(legislationExtent('E+W+S')).toMatchObject({
      label: 'England, Wales and Scotland',
      recorded: true,
      unknownCode: false,
      hasEngland: true,
      hasWales: true,
      hasEnglandOrWales: true,
    })
    expect(legislationExtent('E+W')).toMatchObject({
      label: 'England and Wales',
      hasEngland: true,
      hasWales: true,
      hasEnglandOrWales: true,
    })
    expect(legislationExtent('S')).toMatchObject({
      label: 'Scotland',
      hasEngland: false,
      hasWales: false,
      hasEnglandOrWales: false,
    })
    expect(legislationExtent('W')).toMatchObject({
      label: 'Wales',
      hasEngland: false,
      hasWales: true,
    })
    expect(legislationExtent('N.I.')).toMatchObject({
      label: 'Northern Ireland',
      hasEngland: false,
      hasEnglandOrWales: false,
    })
    expect(legislationExtent('NI')).toMatchObject({
      label: 'Northern Ireland',
      hasEnglandOrWales: false,
    })
  })

  it('keeps extent not recorded when no extent is supplied', () => {
    expect(legislationExtent(undefined)).toMatchObject({
      label: 'Extent not recorded',
      recorded: false,
    })
    expect(legislationExtent('').label).toBe('Extent not recorded')
  })

  it('refuses to guess or print an unknown extent code', () => {
    expect(legislationExtent('E+unknown')).toMatchObject({
      label: 'Extent not recognised',
      unknownCode: true,
      hasEngland: false,
      hasEnglandOrWales: false,
    })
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

  it('classifies Acts, Measures and instruments with one helper', () => {
    for (const identity of [
      'ukpga/2010/15',
      'asp/2024/1',
      'asc/2024/1',
      'anaw/2006/1',
      'nia/2011/5',
    ])
      expect(legislationKind(identity)).toBe('act')
    expect(legislationKind('mwa/2011/1')).toBe('measure')
    for (const identity of ['nisi/1996/1919', 'uksi/1998/3132'])
      expect(legislationKind(identity)).toBe('instrument')
    expect(legislationKind('unknown/2020/1')).toBe('unknown')
  })
})

describe('legislationEnactmentLabel', () => {
  it('gives Royal Assent for Acts', () => {
    expect(legislationEnactmentLabel('ukpga/2010/15', '2010-04-08')).toBe(
      'Royal Assent 8 Apr 2010',
    )
    expect(legislationEnactmentLabel('asp/2024/1')).toBe(
      'Enactment date not recorded',
    )
  })

  it('says approved for Measures', () => {
    expect(legislationEnactmentLabel('mwa/2011/1', '2011-05-10')).toBe(
      'Approved 10 May 2011',
    )
    expect(legislationEnactmentLabel('mwa/2011/1')).toBe(
      'Date approved not recorded',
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

  it('warns that a Wales-only or Wales-and-Scotland extent is not the law of England', () => {
    expect(legislationExtentNotice('ukpga/2010/15', 'W')).toBe(
      'Extends to Wales only. It is not the law of England.',
    )
    expect(legislationExtentNotice('asc/2024/1', 'W+S')).toBe(
      'Extends to Wales and Scotland only. It is not the law of England.',
    )
  })

  it('warns Welsh legislature types that include England to check Wales only', () => {
    for (const identity of ['asc/2024/1', 'anaw/2006/1', 'mwa/2011/1']) {
      expect(legislationExtentNotice(identity, 'E')).toBe(
        'Check whether this applies only in relation to Wales.',
      )
      expect(legislationExtentNotice(identity, 'E+W')).toBe(
        'Check whether this applies only in relation to Wales.',
      )
    }
  })

  it('warns without guessing for an unknown extent code', () => {
    expect(legislationExtentNotice('ukpga/2010/15', 'E+unknown')).toBe(
      'Extent not recognised. Check where this applies before relying on it.',
    )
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

describe('legislationNotices', () => {
  it('adds the shared extent notice when the response carries none', () => {
    expect(legislationNotices('asp/2024/1', 'S')).toEqual([
      'Extends to Scotland only. It is not the law of England and Wales.',
    ])
    expect(legislationNotices('mwa/2011/1', 'E')).toEqual([
      'Check whether this applies only in relation to Wales.',
    ])
  })

  it('puts the extent notice before a different response notice', () => {
    expect(
      legislationNotices(
        'asp/2024/1',
        'S',
        'This provision is not yet in force.',
      ),
    ).toEqual([
      'Extends to Scotland only. It is not the law of England and Wales.',
      'This provision is not yet in force.',
    ])
  })

  it('shows the extent notice once when the response notice already says it', () => {
    const extentNotice =
      'Extends to Scotland only. It is not the law of England and Wales.'
    expect(legislationNotices('asp/2024/1', 'S', extentNotice)).toEqual([
      extentNotice,
    ])
    expect(
      legislationNotices(
        'asp/2024/1',
        'S',
        `${extentNotice} Check the official version.`,
      ),
    ).toEqual([`${extentNotice} Check the official version.`])
  })

  it('keeps a response notice when there is no extent notice', () => {
    expect(
      legislationNotices('ukpga/2010/15', 'E+W', 'Check the official version.'),
    ).toEqual(['Check the official version.'])
  })
})
