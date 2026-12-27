import { expect, it } from 'bun:test'
import { detectNer } from './classifier'
import { byteOffsets } from './byte-offsets'

it('projects NFC byte tokens to the entire source grapheme including split UTF-8 bytes', () => {
  const text = '📄 Jose\u0301 Núñez'
  const ranges = byteOffsets(text, [
    'ðŁ',
    'ĵ',
    'Ħ',
    'ĠJos',
    'Ã©',
    'ĠN',
    'Ãº',
    'Ã±',
    'ez',
  ])
  expect(ranges.slice(1).map(([start, end]) => text.slice(start, end))).toEqual(
    ['📄', '📄', '📄', 'Jos', 'e\u0301', 'N', 'ú', 'ñ', 'ez'],
  )
})

it('rejects missing and shifted tokens instead of selecting a later identical name', () => {
  expect(() => byteOffsets('Zoë Zoë', ['Z', 'o', 'Ã«'])).toThrow()
  expect(() => byteOffsets('Zoë', ['Z', 'o', 'Ã©'])).toThrow()
})

it('aligns a name after a byte-level Windows line ending', () => {
  expect(byteOffsets('A\r\n Smith', ['A', 'čĊ', 'ĠSmith'])[3]).toEqual([4, 9])
})

it('projects model indices through CRLF and composed byte tokens during strict inference', async () => {
  const classifier = Object.assign(
    async () => [
      {
        entity: 'B-PERSON',
        word: 'ĠJos',
        index: 3,
        score: 1,
        start: 0,
        end: 0,
      },
      {
        entity: 'I-PERSON',
        word: 'Ã©',
        index: 4,
        score: 1,
        start: 0,
        end: 0,
      },
    ],
    {
      countTokens: () => 4,
      tokenOffsets: (text: string) =>
        byteOffsets(text, ['A', 'čĊ', 'ĠJos', 'Ã©']),
    },
  )
  expect(
    await detectNer('A\r\n Jose\u0301', classifier, 0.4, 480),
  ).toMatchObject([{ start: 4, end: 9, text: 'Jose\u0301' }])
})
