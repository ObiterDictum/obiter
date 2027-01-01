import { expect, type Locator, type Page } from '@playwright/test'
import { createAccount } from './document-journey'
import { resolveJourneyTargets } from '../journey-target.mjs'

export async function signInShellAccount(
  page: Page,
  name: string,
  organisation?: string,
) {
  const { webOrigin } = resolveJourneyTargets()
  const account = await createAccount(page.request, 'Shell', name)
  const signIn = await page.request.post(
    `${webOrigin}/api/auth/sign-in/email`,
    {
      data: account,
      headers: { Origin: webOrigin },
    },
  )
  expect(signIn.ok()).toBe(true)
  const welcomeGuide = await page.request.post(
    `${webOrigin}/api/me/welcome-guide`,
    { headers: { Origin: webOrigin } },
  )
  expect(welcomeGuide.ok(), await welcomeGuide.text()).toBe(true)
  if (organisation) {
    const response = await page.request.post(`${webOrigin}/api/organisations`, {
      data: { name: organisation },
      headers: { Origin: webOrigin },
    })
    expect(response.ok(), await response.text()).toBe(true)
  }
}

export async function mockSession(page: Page) {
  const name = 'Shell Nominal'
  await signInShellAccount(page, name)
  await page.route('**/api/auth/get-session', (route) =>
    route.fulfill({
      json: {
        session: { id: 'sess_shell_test', userId: 'usr_shell_test' },
        user: {
          id: 'usr_shell_test',
          name,
          email: 'shell-test@obiter.test',
          emailVerified: true,
        },
      },
    }),
  )
  await page.route('**/api/me', (route) =>
    route.fulfill({
      json: {
        user: {
          id: 'usr_shell_test',
          name,
          email: 'shell-test@obiter.test',
          role: 'owner',
        },
        organisation: {
          id: 'org_shell_test',
          name: 'Obiter',
          plan: 'private_beta',
        },
        welcomeGuide: { seenAt: '2026-01-01T00:00:00.000Z' },
      },
    }),
  )
  await page.route('**/api/matters', (route) =>
    route.fulfill({ json: { matters: [] } }),
  )
  await page.route('**/api/redaction-runs', (route) =>
    route.fulfill({ json: { runs: [] } }),
  )
  await page.route('**/api/verification-runs**', (route) =>
    route.fulfill({ json: { runs: [], nextCursor: null } }),
  )
}

export function workspaceNav(page: Page) {
  return page.getByRole('navigation', { name: 'Workspace' })
}

export function documentWidths(page: Page) {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
}
