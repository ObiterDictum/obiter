import { describe, expect, it } from 'bun:test'
import { drawingScene, type DrawingScene } from './document-page-drawings'

describe('drawingScene regex bounds', () => {
  const repeatedX = 'x="0" '.repeat(20_000)
  const repeatedCx = 'cx="0" '.repeat(20_000)

  function parseWithinBudget(fn: () => DrawingScene): DrawingScene {
    const start = performance.now()
    const scene = fn()
    expect(performance.now() - start).toBeLessThan(1000)
    return scene
  }

  it('reads a repeated <a:off> x with no y without backtracking', () => {
    const scene = parseWithinBudget(() =>
      drawingScene(
        `<w:drawing><a:xfrm><a:off ${repeatedX}/><a:ext cx="914400" cy="914400"/></a:xfrm><a:solidFill><a:srgbClr val="111111"/></a:solidFill></w:drawing>`,
      ),
    )
    expect(scene.widthPx).toBe(96)
    expect(scene.heightPx).toBe(96)
  })

  it('falls back when a repeated <a:ext> cx has no cy', () => {
    const scene = parseWithinBudget(() =>
      drawingScene(
        `<w:drawing><a:xfrm><a:ext ${repeatedCx}/></a:xfrm></w:drawing>`,
      ),
    )
    expect(scene).toEqual({ widthPx: 180, heightPx: 48, parts: [] })
  })
})
