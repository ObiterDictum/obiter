import '@obiter/test-dom'
import { describe, expect, it } from 'bun:test'
import { parseDdMmYyyy } from '../date-picker'

describe('parseDdMmYyyy', () => {
  it('reads a UK date as ISO, and rejects text that is not a real date', () => {
    expect(parseDdMmYyyy('13/03/2010')).toBe('2010-03-13')
    expect(parseDdMmYyyy('1/3/2010')).toBe('2010-03-01')
    expect(parseDdMmYyyy('03/13/2010')).toBeNull()
    expect(parseDdMmYyyy('31/02/2020')).toBeNull()
    expect(parseDdMmYyyy('2010-03-13')).toBeNull()
    expect(parseDdMmYyyy('')).toBeNull()
  })
})
