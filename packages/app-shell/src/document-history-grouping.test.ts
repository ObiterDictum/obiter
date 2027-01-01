import { expect, it } from 'bun:test'
import {
  continuesTypingGroup,
  nextTypingGroup,
  TYPING_GROUP_WINDOW_MS,
  type HistoryEdit,
} from './document-history-grouping'

it('ends one undo step at a new paragraph, a finished word or a pause', () => {
  const typing = (inserted: string, paragraphId = 'p1'): HistoryEdit => ({
    kind: 'typing',
    paragraphId,
    inserted,
  })
  const continues = (previous: string, next: HistoryEdit, pause = 100) =>
    continuesTypingGroup(
      nextTypingGroup(typing(previous), 1_000),
      next,
      1_000 + pause,
    )

  expect(continues('a', typing('b'))).toBe(true)
  expect(continues('a', typing('b', 'p2'))).toBe(false)
  expect(continues(' ', typing('b'))).toBe(false)
  expect(continues('a', typing('b'), TYPING_GROUP_WINDOW_MS + 1)).toBe(false)
})
