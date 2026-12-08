import { describe, expect, it } from 'bun:test'
import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as icons from './icons'
import type { IconProps } from './icon-base'
import { iconWeights } from '../scripts/icon-weights'

function isComponent(value: unknown): value is ComponentType<IconProps> {
  return (
    typeof value === 'function' ||
    (typeof value === 'object' && value !== null && '$$typeof' in value)
  )
}

describe('generated icons', () => {
  it('renders the upstream SVG for every generated icon and weight', async () => {
    for (const [name, Icon] of Object.entries<unknown>(icons)) {
      const module: Record<string, unknown> = await import(
        `@phosphor-icons/react/dist/csr/${name}`
      )
      const PhosphorIcon = module[name]
      if (!isComponent(Icon) || !isComponent(PhosphorIcon))
        throw new Error(`${name} is not a Phosphor icon`)

      for (const weight of iconWeights(name)) {
        expect(
          renderToStaticMarkup(createElement(Icon, { size: 16, weight })),
        ).toBe(
          renderToStaticMarkup(
            createElement(PhosphorIcon, { size: 16, weight }),
          ),
        )
      }
    }
  })
})
