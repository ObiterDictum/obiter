import { describe, expect, it } from 'bun:test'
import { MODEL_LABELS } from '../types'
import { assertModelLabels, prepareForNer } from './bio-decoder'

describe('assertModelLabels', () => {
  const known = Object.fromEntries(
    ['O', ...MODEL_LABELS.flatMap((label) => [`B-${label}`, `I-${label}`])].map(
      (label, index) => [index, label],
    ),
  )

  it('accepts the full label set', () => {
    expect(() => assertModelLabels(known)).not.toThrow()
  })

  it('names the labels a model has that are not mapped', () => {
    expect(() => assertModelLabels({ ...known, 61: 'B-GIVEN_NAME' })).toThrow(
      'B-GIVEN_NAME',
    )
  })

  it('rejects a model that lists no labels', () => {
    expect(() => assertModelLabels(undefined)).toThrow('lists no labels')
    expect(() => assertModelLabels({})).toThrow('lists no labels')
  })
})

describe('prepareForNer', () => {
  it('title-cases an all-capitals line without moving offsets', () => {
    expect(prepareForNer('ZOË ÖZDEMIR\nBBC News')).toBe(
      'Zoë Özdemir\nBBC News',
    )
  })

  it('leaves a word alone when lowercasing would change its length', () => {
    expect(prepareForNer('İİ SMITH')).toBe('İİ Smith')
  })
})
