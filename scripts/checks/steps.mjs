const FIXES = {
  'Install dependencies':
    'run `bun install` and commit bun.lock if package.json changed',
  'Check for dead code':
    'remove the unused export, type, file or dependency named above',
  Typecheck: 'correct the type errors above',
  'Format check': 'run `bun run format` and commit the result',
  Lint: 'correct every rule named above; `bun run lint` repeats just this check',
  'Build web': 'correct the build error above',
  'Bundle budget':
    'see "Size limits" in TESTING.md; ask before raising one, and do not trim working code to fit',
  'Build desktop': 'correct the build error above',
  'Desktop budget':
    'see "Size limits" in TESTING.md; ask before raising one, and do not trim working code to fit',
}

export function ciSteps(workflow, jobName) {
  const steps = workflow.jobs?.[jobName]?.steps
  if (!steps) throw new Error(`ci.yml has no ${jobName} job to run`)
  const local = steps.filter((step) => step.run && !step.if)
  for (const { name, run } of local)
    if (run.includes('${{'))
      throw new Error(`"${name}" in ci.yml uses a value only CI has: ${run}`)
  if (local[0]?.name !== 'Install dependencies')
    throw new Error(`the ${jobName} job no longer starts by installing`)
  return local.map(({ name, run }) => ({
    name,
    run,
    fix: FIXES[name] ?? `run \`${run.trim()}\` to repeat it`,
  }))
}

export async function runSteps(steps, execute, log = console.log) {
  const results = []
  let brokenBuild = null
  for (const step of steps) {
    if (step.name.startsWith('Build ') && step.name !== 'Build provenance')
      brokenBuild = null
    if (brokenBuild) {
      log(`NOT RUN  ${step.name}: ${brokenBuild} failed`)
      results.push({
        ...step,
        passed: false,
        fix: `not measured, because ${brokenBuild} failed`,
      })
      continue
    }
    const started = performance.now()
    const { passed, output } = await execute(step.run)
    const seconds = Math.round((performance.now() - started) / 1000)
    log(`${passed ? 'passed' : 'FAILED'}  ${step.name} (${seconds}s)`)
    if (!passed || step.name.endsWith('budget')) log(output.trimEnd())
    if (!passed && step.name.startsWith('Build ')) brokenBuild = step.name
    results.push({ ...step, passed })
  }
  return results
}
