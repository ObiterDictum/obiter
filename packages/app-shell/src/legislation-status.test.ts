import { describe, expect, it } from 'bun:test'
import {
  legislationCheckedLabel,
  legislationStatusDisplay,
} from './legislation-status'

describe('legislationStatusDisplay', () => {
  it('labels current text and text that needs checking', () => {
    expect(legislationStatusDisplay('current').label).toBe(
      'No unapplied amendments',
    )
    expect(legislationStatusDisplay('amended_not_held')).toEqual({
      tone: 'warning',
      label: 'Check before relying on this',
    })
  })

  it('never shows green for an unrecognised status', () => {
    expect(legislationStatusDisplay('unrecognised')).toEqual({
      tone: 'warning',
      label: 'Status not recognised. Check before relying on this.',
    })
  })
})

describe('legislationCheckedLabel', () => {
  it('gives a range when an Act was checked over several days', () => {
    expect(
      legislationCheckedLabel({
        effectsCheckedAt: '2026-09-10T09:00:00Z',
        effectsCheckedUntil: '2026-11-12T09:00:00Z',
      }),
    ).toBe(
      'Checked against legislation.gov.uk between 10 Sept 2026 and 12 Nov 2026',
    )
  })

  it('falls back to the retrieval date and says changes were not checked', () => {
    expect(
      legislationCheckedLabel({ acquiredAt: '2026-09-06T14:49:54Z' }),
    ).toBe(
      'Retrieved from legislation.gov.uk on 6 Sept 2026; not yet checked for later changes',
    )
    expect(legislationCheckedLabel({})).toBe(
      'Not yet checked against legislation.gov.uk',
    )
  })
})
