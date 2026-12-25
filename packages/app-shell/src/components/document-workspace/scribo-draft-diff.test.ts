import { expect, it } from 'bun:test'
import { wordDiff } from './scribo-draft-diff'

it('marks a replaced word while keeping the surrounding sentence as context', () => {
  expect(
    wordDiff(
      'Synthetic clause four: payments are due within thirty days.',
      'Synthetic clause four: payments are due within fourteen days.',
    ),
  ).toEqual([
    { kind: 'same', text: 'Synthetic clause four: payments are due within ' },
    { kind: 'removed', text: 'thirty' },
    { kind: 'added', text: 'fourteen' },
    { kind: 'same', text: ' days.' },
  ])
})

it('marks an inserted phrase before the final full stop', () => {
  expect(
    wordDiff(
      'Synthetic clause two: notices must be given in writing.',
      'Synthetic clause two: notices must be given in writing by email.',
    ),
  ).toEqual([
    {
      kind: 'same',
      text: 'Synthetic clause two: notices must be given in writing',
    },
    { kind: 'added', text: ' by email' },
    { kind: 'same', text: '.' },
  ])
})

it('treats a sentence appended after a full stop as an addition at the end', () => {
  expect(
    wordDiff(
      'Synthetic paragraph 001.',
      'Synthetic paragraph 001. Revised draft clause 1.',
    ),
  ).toEqual([
    { kind: 'same', text: 'Synthetic paragraph 001.' },
    { kind: 'added', text: ' Revised draft clause 1.' },
  ])
})
