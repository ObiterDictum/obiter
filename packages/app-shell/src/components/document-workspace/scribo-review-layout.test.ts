import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'

const css = readFileSync(
  new URL('./scribo-workspace.css', import.meta.url),
  'utf8',
)

function block(selector: string) {
  const start = css.indexOf(selector)
  if (start < 0) throw new Error(`Missing ${selector}`)
  return css.slice(start, css.indexOf('}', start))
}

describe('Scribo review panel layout CSS', () => {
  it('defaults to 288px on desktop with resizable limits and a visible resizer only there', () => {
    const desktop = css.slice(css.indexOf('@media (min-width: 768px)'))
    expect(desktop).toContain(
      'width: min(var(--srp-panel-width, 288px), calc(100% - 360px));',
    )
    expect(desktop).toContain('min-width: 240px;')
    expect(desktop).toContain('max-width: 460px;')
    expect(desktop).toContain('.srp-resizer')
    expect(block('.srp-resizer')).toContain('display: none;')
  })

  it('keeps changed words tight, actions spaced below replies and resolved cards at full contrast', () => {
    expect(block('.srp-del')).not.toMatch(/\b(margin|padding)\b/u)
    expect(block('.srp-ins')).not.toMatch(/\b(margin|padding)\b/u)
    expect(block('.srp-card .srp-actions')).toContain('border-top')
    const resolved = css.slice(css.indexOf('.srp-card-resolved'))
    expect(resolved.slice(0, resolved.indexOf('}'))).not.toContain('opacity')
  })
})
