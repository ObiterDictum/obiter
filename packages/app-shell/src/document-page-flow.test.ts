import { describe, expect, it } from 'bun:test'
import { takeLine } from './document-page-flow'

describe('takeLine', () => {
  it('wraps a long unbroken token without scanning every prefix', () => {
    const token = 'A'.repeat(4000)
    expect(takeLine(`${token} tail`, 0, 16, 80)).toBe(10)
    expect(takeLine(token, 0, 16, 50_000)).toBe(4000)
  })
})
