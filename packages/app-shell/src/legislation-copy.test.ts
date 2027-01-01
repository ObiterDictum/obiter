import { describe, expect, it } from 'bun:test'
import {
  legislationExtent,
  legislationExtentNotice,
  legislationNotices,
} from './legislation-copy'

describe('legislationExtent', () => {
  it('refuses to guess or print an unknown extent code', () => {
    expect(legislationExtent('E+unknown')).toMatchObject({
      label: 'Extent not recognised',
      unknownCode: true,
      hasEngland: false,
      hasEnglandOrWales: false,
    })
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

  it('keeps a response notice when there is no extent notice', () => {
    expect(
      legislationNotices('ukpga/2010/15', 'E+W', 'Check the official version.'),
    ).toEqual(['Check the official version.'])
  })
})
