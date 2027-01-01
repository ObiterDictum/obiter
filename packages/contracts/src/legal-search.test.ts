import { describe, expect, it } from 'bun:test'
import { judgmentParagraphSchema } from './index'

describe('judgment structure contract', () => {
  const paragraph = { id: 'p1', paragraphNumber: 2, text: 'Overview.' }

  it('reads a paragraph stored before the structure fields', () => {
    expect(judgmentParagraphSchema.parse(paragraph)).toEqual(paragraph)
  })
})
