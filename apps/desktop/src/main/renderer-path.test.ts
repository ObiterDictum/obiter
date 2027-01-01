import { join } from 'node:path'
import { describe, expect, it } from 'bun:test'
import { resolveRendererPath } from './renderer-path'

describe('resolveRendererPath', () => {
  const root = join(process.cwd(), 'out', 'renderer')

  it('resolves a plain file inside the root', () => {
    const resolved = resolveRendererPath(root, '/index.html')
    expect(resolved).toBe(join(root, 'index.html'))
  })

  it('rejects a literal .. escape above the root', () => {
    expect(resolveRendererPath(root, '/../../../../Windows/win.ini')).toBeNull()
    expect(resolveRendererPath(root, '/../../../etc/passwd')).toBeNull()
  })

  it('rejects a traversal into a sibling whose name starts with the root basename', () => {
    expect(resolveRendererPath(root, '/../renderer-evil/index.html')).toBeNull()
  })
})
