import { replaceRunRange } from './document-run-range'
import { describe, expect, it } from 'bun:test'
import { textDiff } from './document-model-text'

describe('paragraph text edits', () => {
  it('places a typed letter at the caret when it repeats the next letter', () => {
    expect(textDiff('aed', 'aeed', 2)).toEqual({ from: 1, to: 1, insert: 'e' })
    expect(textDiff('aed', 'aeed')).toEqual({ from: 2, to: 2, insert: 'e' })
  })
})

it('normalises inserted draft text at the range-write boundary', () => {
  const runs = replaceRunRange(
    [{ id: 'r', text: 'before after', preservedXmlFragments: [] }],
    7,
    7,
    'one\r\ntwo\r',
  )
  expect(runs.map((run) => run.text).join('')).toBe('before one\ntwo\nafter')
  const source = [{ id: 'r', text: 'a\r\nb', preservedXmlFragments: [] }]
  expect(replaceRunRange(source, 4, 4, '!')[0]?.text).toBe('a\nb!')
})
