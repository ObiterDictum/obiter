import { describe, expect, it } from 'bun:test'
import { paragraphFace, runCss, runFace } from './document-page-style'

describe('runFace', () => {
  it('ignores run properties that exist only inside a tracked rPrChange', () => {
    const paragraph = paragraphFace(
      { id: 'p1', runs: [], preservedXmlFragments: [] },
      [],
    )
    const face = runFace(
      {
        id: 'r1',
        text: 'x',
        preservedXmlFragments: [
          '<w:rPr><w:rPrChange w:id="1" w:author="A" w:date="2026-01-01T00:00:00Z"><w:rPr><w:strike/><w:highlight w:val="yellow"/><w:vertAlign w:val="superscript"/></w:rPr></w:rPrChange></w:rPr>',
        ],
      },
      paragraph,
      [],
    )
    expect(face.strike).toBeUndefined()
    expect(face.highlight).toBeUndefined()
    expect(face.vertAlign).toBeUndefined()
    expect(runCss(face).textDecoration).toBeUndefined()
    expect(runCss(face).backgroundColor).toBeUndefined()
    expect(runCss(face).verticalAlign).toBeUndefined()
  })
})
