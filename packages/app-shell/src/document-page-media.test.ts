import { describe, expect, it } from 'bun:test'
import { drawingBoxSize } from './document-page-media'

describe('drawingBoxSize', () => {
  it('reads a repeated extent cx with no cy without backtracking', () => {
    const repeatedCx = 'cx="0" '.repeat(20_000)
    for (const xml of [
      `<wp:extent ${repeatedCx}/>`,
      `<a:ext ${repeatedCx}/>`,
    ]) {
      const start = performance.now()
      const size = drawingBoxSize(xml)
      expect(performance.now() - start).toBeLessThan(1000)
      expect(size).toEqual({ width: 180, height: 48 })
    }
  })
})
