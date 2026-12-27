import { execFileSync } from 'node:child_process'
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const TOTALS = [
  ['Web, first load (gzip)', 'web', 'initialGzipBytes'],
  ['Web, loaded later (gzip)', 'web', 'lazyGzipBytes'],
  ['Desktop, first JavaScript', 'desktop', 'initialJs'],
  ['Desktop, first CSS', 'desktop', 'initialCss'],
  ['Desktop, loaded later', 'desktop', 'lazyChunks'],
  ['Desktop, whole app', 'desktop', 'payload'],
]

export function sizeChanges(base, head) {
  return TOTALS.map(([label, app, key]) => {
    const before = base[app][key]
    const after = head[app][key]
    if (!(before > 0) || !(after > 0))
      throw new Error(`${label} was not measured: ${before} then ${after}`)
    const added = after - before
    return { label, before, after, added, explain: added > before / 100 }
  })
}

export function sizeTable(changes) {
  const rows = changes.map(
    ({ label, before, after, added, explain }) =>
      `| ${label} | ${before} | ${after} | ${added > 0 ? '+' : ''}${added} (${((added / before) * 100).toFixed(2)}%) | ${explain ? 'say why in the description' : ''} |`,
  )
  return [
    '### Size change against the base branch, in bytes',
    '',
    '| Total | Base | This PR | Change | Over 1% |',
    '| --- | ---: | ---: | ---: | --- |',
    ...rows,
    '',
  ].join('\n')
}

const run = (command, ...args) =>
  execFileSync(command, args, { stdio: ['ignore', 'inherit', 'inherit'] })

function measure(directory, side) {
  const sizes = {}
  for (const [app, script] of [
    ['web', 'perf:bundle-budget'],
    ['desktop', 'perf:desktop-budget'],
  ]) {
    const file = join(directory, `${side}-${app}.json`)
    try {
      run('bun', 'run', script, '--json', file)
    } catch {
      console.log(`${side} ${app} is over a limit; comparing its sizes anyway`)
    }
    sizes[app] = JSON.parse(readFileSync(file, 'utf8'))
  }
  return sizes
}

function main() {
  if (!process.env.CI)
    throw new Error('this checks out the base commit in place; run it in CI')
  const directory = mkdtempSync(join(tmpdir(), 'obiter-sizes-'))
  const head = measure(directory, 'head')
  run('git', 'checkout', '--quiet', '--force', '--detach', 'HEAD^1')
  run('git', 'submodule', 'update', '--init', '--recursive', '--force')
  run('bun', 'install', '--frozen-lockfile')
  for (const output of ['apps/web/dist', 'apps/desktop/out'])
    rmSync(output, { recursive: true, force: true })
  for (const app of ['@obiter/web', '@obiter/desktop'])
    run('bun', '--bun', 'run', '--filter', app, 'build')
  const changes = sizeChanges(measure(directory, 'base'), head)
  const table = sizeTable(changes)
  console.log(table)
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, table)
  for (const { label, added } of changes.filter(({ explain }) => explain))
    console.log(
      `::notice title=Size::${label} grew by ${added} bytes, over 1%. Say in the description what added it and why it is worth it.`,
    )
}

if (import.meta.main) main()
