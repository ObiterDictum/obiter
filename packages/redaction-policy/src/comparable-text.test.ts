import { describe, expect, it } from 'bun:test'
import { comparableText } from './comparable-text'

function find(source: string, wanted: string) {
  const comparable = comparableText(source)
  const key = comparableText(wanted).text
  const index = comparable.text.indexOf(key)
  if (index < 0) return null
  return source.slice(
    comparable.starts[index],
    comparable.ends[index + key.length - 1],
  )
}

const variants: Array<[string, string, string]> = [
  ['letter case', 'Ann Griffiths', 'ANN GRIFFITHS'],
  ['a joined pair of letters', 'Ann Griffiths', 'Ann Gri\uFB03ths'],
  ['full-width letters', 'Ann Shah', '\uFF21\uFF4E\uFF4E Shah'],
  ['a separate accent', 'Zo\u00EB Shah', 'Zoe\u0308 Shah'],
  ['a combined accent', 'Zoe\u0308 Shah', 'Zo\u00EB Shah'],
  ['a soft hyphen', 'Ann Griffiths', 'Ann Grif\u00ADfiths'],
  ['a zero-width space', 'Ann Griffiths', 'Ann Grif\u200Bfiths'],
  ['a no-break space', 'Ann Shah', 'Ann\u00A0Shah'],
  ['several spaces', 'Ann Shah', 'Ann  \t Shah'],
  ['a line break', 'Ann Shah', 'Ann\nShah'],
  ['a Windows line break', 'Ann Shah', 'Ann\r\nShah'],
  ['a curly apostrophe', "Ann O'Brien", 'Ann O\u2019Brien'],
  ['a modifier apostrophe', "Ann O'Brien", 'Ann O\u02BCBrien'],
  ['a non-breaking hyphen', 'Ann Lee-Shah', 'Ann Lee\u2011Shah'],
  [
    'a final sigma',
    '\u03A3\u039F\u03A6\u039F\u03A3',
    '\u03C3\u03BF\u03C6\u03BF\u03C2',
  ],
]

describe('comparable text', () => {
  it.each(variants)('matches text written with %s', (_, wanted, written) => {
    const before = 'Zo\u00EB \uD83D\uDE00 o\uFB03ce  met '
    expect(find(`${before}${written}, then left.`, wanted)).toBe(written)
  })

  it.each([
    ['a missing accent', 'Zo\u00EB', 'Zoe'],
    ['a different letter', 'Ann Shah', 'Ann Shaw'],
    ['a missing space', 'Ann Shah', 'AnnShah'],
    ['a missing hyphen', 'Lee-Shah', 'Lee Shah'],
    ['a missing apostrophe', "O'Brien", 'OBrien'],
    ['a superscript digit', 'Flat 12', 'Flat 1\u00B2'],
    ['a blank line', 'Ann Shah', 'Ann\n\nShah'],
    ['a page break', 'Ann Shah', 'Ann\fShah'],
    ['a paragraph separator', 'Ann Shah', 'Ann\u2029Shah'],
  ])('keeps text apart across %s', (_, wanted, written) => {
    expect(find(`Met ${written} today`, wanted)).toBeNull()
  })

  it('covers the whole character when a match ends inside one', () => {
    expect(find('Gri\uFB03ths', 'grif')).toBe('Gri\uFB03')
    expect(find('Gri\uFB03ths', 'iths')).toBe('\uFB03ths')
  })

  it('gives every compared unit a position in the source', () => {
    const source =
      '\u200B\u0301 \u0130\uFB03 \uD83D\uDE00\uD800 e\u0308\n\n\uFDFA\u00AD'
    const { text, starts, ends } = comparableText(source)
    expect(starts).toHaveLength(text.length)
    expect(ends).toHaveLength(text.length)
    for (let index = 0; index < text.length; index += 1) {
      expect(starts[index]!).toBeLessThan(ends[index]!)
      expect(ends[index]!).toBeLessThanOrEqual(source.length)
      if (index > 0) {
        expect(starts[index]!).toBeGreaterThanOrEqual(starts[index - 1]!)
      }
    }
  })

  it('returns nothing for text with no visible characters', () => {
    expect(comparableText('')).toEqual({ text: '', starts: [], ends: [] })
    expect(comparableText('\u200B\u00AD').text).toBe('')
  })
})
