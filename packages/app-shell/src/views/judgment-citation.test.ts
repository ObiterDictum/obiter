import { expect, it } from 'bun:test'
import { formatJudgmentCitation } from './judgment-citation'
it('escapes and italicises the HTML case name', () => {
  expect(formatJudgmentCitation('A & B', null, 1).html).toBe(
    '<i>A &amp; B</i> [1]',
  )
})
