import { describe, expect, it } from 'bun:test'
import { runPropertiesFromFragments } from './document-edits'

function readColour(value: string): string | null {
  return runPropertiesFromFragments([
    `<w:rPr><w:color w:val="${value}"/></w:rPr>`,
  ]).colour
}

describe('run colour canonicalisation', () => {
  it('drops a value the edit contract will not carry', () => {
    expect(readColour('red')).toBeNull()
    expect(readColour('F00')).toBeNull()
  })
})
