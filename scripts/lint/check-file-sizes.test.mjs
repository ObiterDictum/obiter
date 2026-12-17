import { describe, expect, test } from 'bun:test'
import {
  evaluateFileSize,
  isCheckedSourceFile,
  MAX_SOURCE_LINES,
} from './check-file-sizes.mjs'

describe('check-file-sizes', () => {
  test('checks production source files and skips tests, generated files, and e2e specs', () => {
    expect(isCheckedSourceFile('packages/app-shell/src/views/home.tsx')).toBe(
      true,
    )
    expect(isCheckedSourceFile('packages/contracts/src/traces.ts')).toBe(true)
    expect(
      isCheckedSourceFile('packages/app-shell/src/views/home.test.tsx'),
    ).toBe(false)
    expect(isCheckedSourceFile('apps/web/e2e/journey.spec.ts')).toBe(false)
    expect(isCheckedSourceFile('apps/web/src/routeTree.gen.ts')).toBe(false)
    expect(isCheckedSourceFile('packages/ui/dist/index.js')).toBe(false)
  })

  test('allows files at or under the 500-line ceiling and rejects files over it', () => {
    expect(
      evaluateFileSize(
        'packages/app-shell/src/new-view.tsx',
        MAX_SOURCE_LINES,
        {},
      ),
    ).toBeNull()
    expect(
      evaluateFileSize(
        'packages/app-shell/src/new-view.tsx',
        MAX_SOURCE_LINES + 1,
        {},
      ),
    ).toContain('exceeds hard ceiling of 500 lines')
  })

  test('ratchets legacy files so they can shrink but never grow', () => {
    const legacy = { 'packages/contracts/src/index.ts': 530 }
    expect(
      evaluateFileSize('packages/contracts/src/index.ts', 530, legacy),
    ).toBeNull()
    expect(
      evaluateFileSize('packages/contracts/src/index.ts', 525, legacy),
    ).toBeNull()
    expect(
      evaluateFileSize('packages/contracts/src/index.ts', 531, legacy),
    ).toContain('exceeds legacy ratchet ceiling of 530')
  })
})
