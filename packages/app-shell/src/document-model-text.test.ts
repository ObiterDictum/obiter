import { effectiveParagraph } from './document-model-text'
import { replaceRunRange } from './document-run-range'
import { describe, expect, it } from 'bun:test'
import {
  deleteCharBeforeOffset,
  paragraphRunStart,
  runChangeKinds,
  sliceContainsOffset,
  textDiff,
} from './document-model-text'

describe('paragraph text edits', () => {
  const paragraph = {
    id: 'p1',
    runs: [
      { id: 'r1', text: 'with ', preservedXmlFragments: [] },
      { id: 'r2', text: 'Acme', preservedXmlFragments: [] },
    ],
    preservedXmlFragments: [],
  }

  it('reports the start offset of each run', () => {
    expect(paragraphRunStart(paragraph, 'r1')).toBe(0)
    expect(paragraphRunStart(paragraph, 'r2')).toBe(5)
  })

  it('deletes the character before a caret at a run boundary', () => {
    expect(deleteCharBeforeOffset(paragraph, undefined, 5)).toEqual({
      runId: 'r1',
      text: 'with',
    })
  })

  it('diffs typed text as a single replace range', () => {
    expect(textDiff('with Acme', 'withAcme')).toEqual({
      from: 4,
      to: 5,
      insert: '',
    })
  })

  it('treats the end of the last slice as inside that slice', () => {
    expect(sliceContainsOffset(5, 0, 5, 5)).toBe(true)
    expect(sliceContainsOffset(5, 0, 5, 11)).toBe(false)
    expect(sliceContainsOffset(5, 5, 11, 11)).toBe(true)
    expect(sliceContainsOffset(11, 0, 5, 5)).toBe(true)
  })
})

describe('runChangeKinds', () => {
  it('collects kinds for a run without exposing XML', () => {
    const kinds = runChangeKinds(
      [
        {
          id: 'c1',
          kind: 'insert',
          inlinePosition: null,
          elementName: 'ins',
          text: 'Alice',
          storyPartName: 'word/document.xml',
          runId: 'r1',
          paragraphId: 'p1',
        },
        {
          id: 'c2',
          kind: 'delete',
          inlinePosition: null,
          elementName: 'del',
          text: 'old',
          storyPartName: 'word/document.xml',
          runId: 'r2',
          paragraphId: 'p1',
        },
      ],
      'r1',
    )
    expect([...kinds]).toEqual(['insert'])
  })
})

it('keeps untouched source text and paragraph identity while applying unrelated drafts', () => {
  const paragraph = {
    id: 'p',
    runs: [{ id: 'r', text: 'a\r\nb', preservedXmlFragments: [] }],
    preservedXmlFragments: [],
  }
  expect(effectiveParagraph(paragraph, { other: 'edited' })).toBe(paragraph)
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
