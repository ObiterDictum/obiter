import { execFileSync } from 'node:child_process'
import { test, expect } from '@playwright/test'
import { resolveJourneyTargets } from '../journey-target.mjs'
import { createAccount } from './document-journey'
import { signIn } from './e13-support'

const { apiOrigin, databaseName } = resolveJourneyTargets()

function sql(statement: string) {
  if (!/_(test|e2e)$/.test(databaseName))
    throw new Error('A disposable database is required')
  return execFileSync(
    'psql',
    ['-d', databaseName, '-v', 'ON_ERROR_STOP=1', '-Atc', statement],
    { encoding: 'utf8' },
  ).trim()
}

test('a forced client error is recorded without document text and staff routes return not found', async ({
  page,
  request,
}) => {
  const ordinary = await createAccount(request, 'ErrorReporter')
  await signIn(page, ordinary.email, ordinary.password)
  await expect(
    page.getByRole('link', { name: 'Staff', exact: true }),
  ).toHaveCount(0)

  await page.evaluate(async () => {
    const modules = await (await fetch('/src/router.tsx')).text()
    const path = modules.match(
      /from ["']([^"']*error-reporting[^"']*)["']/,
    )?.[1]
    if (!path) throw new Error('Could not resolve the served reporter module')
    const reporter = await import(path)
    reporter.startErrorReporting('web', null, true)
    window.dispatchEvent(
      new ErrorEvent('error', {
        error: new Error('SyntheticError "private document text"'),
      }),
    )
    window.dispatchEvent(new Event('pagehide'))
  })

  await expect
    .poll(() =>
      sql(
        `select report->>'message' from error_reports where report->>'message' like 'SyntheticError%' order by created_at desc limit 1`,
      ),
    )
    .toBe('SyntheticError [quoted]')
  expect(
    sql(
      `select count(*) from error_reports where report::text like '%private document text%'`,
    ),
  ).toBe('0')

  for (const path of [
    '/staff',
    '/staff/access',
    '/staff/usage',
    '/staff/errors',
  ]) {
    await page.goto(path)
    await expect(page.getByText('We cannot find that page')).toBeVisible()
  }
  for (const path of [
    '/api/staff/overview',
    '/api/staff/usage?weeks=4',
    '/api/staff/errors',
  ]) {
    const response = await request.get(`${apiOrigin}${path}`)
    expect(response.status()).toBe(404)
  }
})
