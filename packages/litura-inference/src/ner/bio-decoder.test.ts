import { describe, expect, it } from 'bun:test'
import { assertModelLabels, prepareForNer } from './bio-decoder'

describe('assertModelLabels', () => {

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
