import { describe, expect, it } from 'bun:test'
import { runPropertiesFromFragments } from './document-edits'

describe('character-formatting readers', () => {
  it('drops an out-of-contract font size instead of carrying it forward', () => {
    for (const value of ['0', '4000']) {
      expect(
        runPropertiesFromFragments([`<w:rPr><w:sz w:val="${value}"/></w:rPr>`])
          .fontSize,
      ).toBeNull()
    }
  })
})
