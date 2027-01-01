import { describe, expect, it } from 'bun:test'
import type { DocumentChangeWire } from '@obiter/contracts'
import {
  itemChangeIds,
  itemDecidable,
  itemDecisionIds,
  itemKindLabel,
  itemLead,
  itemUnpairable,
  reviewItems,
} from './review-items'

function insertion(id: string, overrides: Partial<DocumentChangeWire> = {}) {
  return {
    id,
    inlinePosition: null,
    elementName: 'ins',
    kind: 'insert',
    storyPartName: 'word/document.xml',
    text: `text of ${id}`,
    ...overrides,
  } as DocumentChangeWire
}

function moveFrom(id: string, pairId?: string) {
  return {
    id,
    inlinePosition: null,
    elementName: 'moveFrom',
    kind: 'move',
    direction: 'from',
    storyPartName: 'word/document.xml',
    text: 'moved words',
    ...(pairId === undefined
      ? { undecidable: 'unsupported-move' as const }
      : { pairId }),
  } as DocumentChangeWire
}

function moveTo(id: string, pairId?: string) {
  return {
    id,
    inlinePosition: null,
    elementName: 'moveTo',
    kind: 'move',
    direction: 'to',
    storyPartName: 'word/document.xml',
    text: 'moved words',
    ...(pairId === undefined
      ? { undecidable: 'unsupported-move' as const }
      : { pairId }),
  } as DocumentChangeWire
}

describe('reviewItems', () => {
  it('shows a paired move as one row, decided by both its halves', () => {
    const items = reviewItems([
      moveFrom('chg_from', 'chg_to'),
      moveTo('chg_to', 'chg_from'),
    ])
    expect(items).toHaveLength(1)
    expect(items[0]?.kind).toBe('move')
    expect(itemChangeIds(items[0]!)).toEqual(['chg_from', 'chg_to'])
    expect(itemDecidable(items[0]!)).toBe(true)
    expect(itemKindLabel(items[0]!)).toBe('Move')
  })

  it('pairs every wrapper of one move, not only the first pair', () => {
    const items = reviewItems([
      moveFrom('from_a', 'to_a'),
      moveTo('to_a', 'from_a'),
      moveFrom('from_b', 'to_a'),
      moveTo('to_b', 'from_a'),
    ])
    expect(items).toHaveLength(1)
    expect(new Set(itemChangeIds(items[0]!))).toEqual(
      new Set(['from_a', 'to_a', 'from_b', 'to_b']),
    )
  })

  it('keeps an unpairable move half a move, never an insert or a delete', () => {
    const items = reviewItems([insertion('chg_ins'), moveFrom('chg_stray')])
    expect(items.map((item) => item.kind)).toEqual(['change', 'move'])
    expect(itemKindLabel(items[1]!)).toBe("Move · can't be paired")
    expect(itemUnpairable(items[1]!)).toBe(true)
    expect(itemDecidable(items[1]!)).toBe(false)
    expect(itemLead(items[1]!).id).toBe('chg_stray')
    expect(reviewItems([moveTo('chg_stray')])[0]?.kind).toBe('move')
    expect(itemKindLabel(reviewItems([moveTo('chg_stray')])[0]!)).toBe(
      "Move · can't be paired",
    )
  })
})

describe('paragraph marks', () => {
  it('groups a deleted paragraph with its mark and decides both together', () => {
    const items = reviewItems([
      inlineChange('mark', 'delete', {
        inlinePosition: null,
        text: '',
      }),
      inlineChange('words', 'delete', {
        inlinePosition: { beforeRunId: null },
        text: 'Whole clause.',
      }),
    ])
    expect(items).toHaveLength(1)
    expect(items[0]?.kind).toBe('paragraph')
    expect(itemDecisionIds(items[0]!)).toEqual(['mark', 'words'])
    expect(itemKindLabel(items[0]!)).toBe('Deleted paragraph')
  })
})

function inlineChange(
  id: string,
  kind: 'insert' | 'delete',
  overrides: Partial<DocumentChangeWire> = {},
) {
  return {
    id,
    inlinePosition: { beforeRunId: 'run-2' },
    elementName: kind === 'insert' ? 'ins' : 'del',
    kind,
    storyPartName: 'word/document.xml',
    paragraphId: 'p1',
    text: id,
    author: 'Sam Example',
    date: '2026-12-24T15:40:00.000Z',
    ...overrides,
  } as DocumentChangeWire
}

describe('replacement grouping', () => {
  it('does not combine changes by different authors', () => {
    const items = reviewItems([
      inlineChange('deleted', 'delete', { author: 'Sam Example' }),
      inlineChange('inserted', 'insert', { author: 'Alex Example' }),
    ])
    expect(items).toHaveLength(2)
    expect(items.map((item) => item.kind)).toEqual(['change', 'change'])
  })

  it('keeps both parts in one decision but moves decide by their lead', () => {
    const items = reviewItems([
      inlineChange('deleted', 'delete'),
      inlineChange('inserted', 'insert'),
    ])
    expect(itemDecisionIds(items[0]!)).toEqual(['deleted', 'inserted'])
    const move = reviewItems([
      {
        ...moveFrom('from', 'to'),
        paragraphId: 'p1',
        inlinePosition: { beforeRunId: 'run-2' },
      },
      {
        ...moveTo('to', 'from'),
        paragraphId: 'p1',
        inlinePosition: { beforeRunId: 'run-2' },
      },
    ])
    expect(itemDecisionIds(move[0]!)).toEqual(['from'])
  })
})
