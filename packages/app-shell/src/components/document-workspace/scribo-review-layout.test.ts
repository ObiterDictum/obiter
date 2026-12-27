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

  it('sets the panel at 12px and 13px on phones with 40px header and filter rows', () => {
    expect(block('.scribo-review-panel')).toContain(
      '--srp-font-size: var(--obiter-text-caption);',
    )
    expect(block('.scribo-review-panel-header')).toContain('height: 40px;')
    expect(block('.scribo-review-filters')).toContain('height: 40px;')
    expect(block('.scribo-review-filters button')).toContain('height: 40px;')
    const mobile = css.slice(css.indexOf('@media (max-width: 767px)'))
    expect(mobile).toContain('--srp-font-size: var(--obiter-text-meta);')
    expect(mobile).toContain('--srp-line-height: 1.46;')
    expect(mobile).toContain('min-height: 44px;')
  })

  it('makes the panel a flat list with separators and no coloured card edge', () => {
    const card = block('.srp-card')
    expect(card).toContain('border: 0;')
    expect(card).toContain('border-bottom: 1px solid var(--obiter-border);')
    expect(card).toContain('border-radius: 0;')
    expect(card).toContain('background: transparent;')
    expect(block('.srp-card-active')).toContain(
      'background: var(--obiter-fill);',
    )
    expect(block('.srp-card-active')).not.toContain('border')
    expect(block('.srp-card-active')).not.toContain('box-shadow')
    expect(css).not.toContain('srp-card-warning')
  })

  it('keeps changed words tight and styles card actions as raised buttons', () => {
    expect(block('.srp-del')).not.toMatch(/\b(margin|padding)\b/u)
    expect(block('.srp-ins')).not.toMatch(/\b(margin|padding)\b/u)
    expect(block('.srp-card .srp-actions')).toContain('border-top: 0;')
    const actions = block('.srp-card .srp-actions button')
    expect(actions).toContain('border: 1px solid var(--obiter-border-strong);')
    expect(actions).toContain('background: var(--obiter-surface-raised);')
    expect(block('.srp-card .srp-actions .srp-primary')).toContain(
      'background: var(--obiter-brand);',
    )
    const resolved = css.slice(css.indexOf('.srp-card-resolved'))
    expect(resolved.slice(0, resolved.indexOf('}'))).not.toContain('opacity')
  })

  it('gives the panel the same scrollbar colours as the document', () => {
    for (const [state, token] of [
      ['', '--scribo-scrollbar'],
      [':hover', '--scribo-scrollbar-hover'],
    ] as const) {
      const colour = new RegExp(`${token}: (.+);`, 'u').exec(css)?.[1]
      expect(colour).toBeTruthy()
      expect(
        block(`.scribo-review-body::-webkit-scrollbar-thumb${state} {`),
      ).toContain(`background: ${colour};`)
    }
  })

  it('maps the editor appearance to Obiter tokens in light and dark', () => {
    const documentStyle = css.slice(css.indexOf('.scribo-review-document {'))
    expect(documentStyle).toContain('--scribo-surface: var(--obiter-surface);')
    expect(documentStyle).toContain('--scribo-ink: var(--obiter-text);')
    expect(documentStyle).toContain('--scribo-line: var(--obiter-border);')
    expect(documentStyle).toContain('--scribo-canvas: var(--obiter-fill);')
    expect(documentStyle).toContain(
      '--scribo-track-delete: var(--obiter-status-danger);',
    )
    expect(css).toContain("[data-theme='dark'] .scribo-review-document")
    expect(css).toContain('--scribo-canvas: var(--obiter-canvas);')
    expect(css).toContain('--scribo-track-insert: #2c6240;')
    expect(css).toContain('--scribo-track-delete-soft: #f6e6de;')
    expect(css).toContain('--scribo-track-insert-soft: #e4eee5;')
    expect(css).toContain('--scribo-track-delete: #98452e;')
  })

  it('keeps desktop filters together on the left and stretches them on phones', () => {
    expect(block('.scribo-review-filters button')).toContain('flex: none;')
    const mobile = css.slice(css.indexOf('@media (max-width: 767px)'))
    expect(mobile).toContain('flex: 1 1 0%;')
  })

  it('keeps the panel close button at the normal icon size and the outline thin', () => {
    const close = block('.scribo-review-panel .srp-close')
    expect(close).toContain('width: 28px;')
    expect(close).toContain('padding: 0;')
    expect(block('.srp-close svg')).toContain('flex: none;')
    expect(block('.srp-active-change-outline')).toContain(
      'border: 1.5px solid var(--scribo-ring);',
    )
  })

  it('sizes the review toolbar controls at 13px and 44px on phones', () => {
    const control = block('.scribo-ribbon-panel-row .srp-control')
    expect(control).toContain('font-size: var(--obiter-text-meta);')
    expect(control).toContain('height: 28px;')
    expect(control).toContain('font-weight: 400;')
    expect(control).toContain('color: var(--obiter-text);')
    const mobile = css.slice(css.indexOf('@media (max-width: 767px)'))
    expect(mobile).toContain('height: 44px;')
  })
})
