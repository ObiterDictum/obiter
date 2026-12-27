import { join } from 'node:path'
import { describe, expect, it } from 'bun:test'
import { resolveRendererPath } from './renderer-path'

describe('resolveRendererPath', () => {
  const root = join(process.cwd(), 'out', 'renderer')

  it('resolves a nested file inside the root', () => {
    const resolved = resolveRendererPath(root, '/assets/app.js')
    expect(resolved).toBe(join(root, 'assets', 'app.js'))
  })

  it('maps the bare root to index.html', () => {
    expect(resolveRendererPath(root, '/')).toBe(join(root, 'index.html'))
    expect(resolveRendererPath(root, '')).toBe(join(root, 'index.html'))
  })

  it('rejects a literal .. escape above the root', () => {
    expect(resolveRendererPath(root, '/../../../../Windows/win.ini')).toBeNull()
    expect(resolveRendererPath(root, '/../../../etc/passwd')).toBeNull()
  })

  it('rejects a traversal into a sibling whose name starts with the root basename', () => {
    expect(resolveRendererPath(root, '/../renderer-evil/index.html')).toBeNull()
  })

  it('rejects an absolute path on a different root (drive change on Windows)', () => {
    if (process.platform === 'win32') {
      expect(resolveRendererPath(root, 'Z:/Windows/win.ini')).toBeNull()
    }
  })
})
