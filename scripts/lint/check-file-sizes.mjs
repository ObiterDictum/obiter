import { readFileSync } from 'node:fs'
import { Glob } from 'bun'

export const MAX_SOURCE_LINES = 500

export const LEGACY_LINE_CEILINGS = {
  'packages/contracts/src/index.ts': 530,
  'packages/app-shell/src/components/document-workspace/use-document-save.ts': 501,
}

const SOURCE_GLOB = '{apps,packages,services}/**/*.{ts,tsx,js,jsx,mjs,cjs}'

const EXCLUDED_PATTERNS = [
  /(?:^|\/)node_modules\//,
  /(?:^|\/)(?:dist|build|out|\.output|coverage)\//,
  /\.gen\.[cm]?[jt]sx?$/,
  /\.(?:test|spec)\.[cm]?[jt]sx?$/,
  /(?:^|\/)__tests__\//,
  /(?:^|\/)e2e\//,
  /-test-support\.[cm]?[jt]sx?$/,
  /\.test-support\.[cm]?[jt]sx?$/,
]

export function isCheckedSourceFile(filePath) {
  return !EXCLUDED_PATTERNS.some((pattern) => pattern.test(filePath))
}

export function evaluateFileSize(
  filePath,
  lineCount,
  legacyCeilings = LEGACY_LINE_CEILINGS,
) {
  const ceiling = legacyCeilings[filePath]
  if (ceiling !== undefined) {
    if (lineCount > ceiling) {
      return `${filePath}: ${lineCount} lines exceeds legacy ratchet ceiling of ${ceiling} (split instead of growing)`
    }
    return null
  }
  if (lineCount > MAX_SOURCE_LINES) {
    return `${filePath}: ${lineCount} lines exceeds hard ceiling of ${MAX_SOURCE_LINES} lines (RULES.md)`
  }
  return null
}

function main() {
  const glob = new Glob(SOURCE_GLOB)
  const violations = []
  let checked = 0

  for (const rawPath of glob.scanSync('.')) {
    const filePath = rawPath.replaceAll('\\', '/')
    if (!isCheckedSourceFile(filePath)) continue
    checked += 1
    const lineCount = readFileSync(filePath, 'utf8').split('\n').length
    const error = evaluateFileSize(filePath, lineCount)
    if (error) violations.push(error)
  }

  if (violations.length > 0) {
    for (const violation of violations) {
      console.error(violation)
    }
    process.exit(1)
  }

  console.log(
    `file sizes: ok (${checked} source files <= ${MAX_SOURCE_LINES} lines)`,
  )
}

if (import.meta.main) {
  main()
}
