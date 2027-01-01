import {
  expect,
  test,
  type APIRequestContext,
  type Page,
  type TestInfo,
} from '@playwright/test'
import { fixtureAccount } from './sign-in-api.fixture'
import { generateTotpCode } from './totp'

async function anchorAccount(
  request: APIRequestContext,
  testInfo: TestInfo,
  name: string,
) {
  if (testInfo.project.metadata.syntheticSignIn === true) return fixtureAccount
  const { createAccount } = await import('./document-journey')
  return createAccount(request, name)
}

async function openSignedOutAnchor(page: Page, path: string, hash: string) {
  const response = await page.goto(`${path}${hash}`)
  const redirect = await response?.request().redirectedFrom()?.response()
  expect(redirect?.status()).toBe(307)
  await expect(page).toHaveURL((url) => url.pathname === '/sign-in')
  expect(new URL(page.url()).searchParams.get('redirect')).toBe(path)
}

async function submitPassword(page: Page, email: string, password: string) {
  await page.waitForLoadState('networkidle')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}

function unauthorisedRequests(page: Page): string[] {
  const failures: string[] = []
  page.on('response', (response) => {
    if (response.status() === 401)
      failures.push(new URL(response.url()).pathname)
  })
  return failures
}

test('signed-out search, judgment and legislation links redirect to sign-in', async ({
  page,
}) => {
  for (const path of [
    '/search?q=Potanina',
    '/case/potanina-v-potanin-2024-uksc-3',
    '/cases/uksc-2024-3',
    '/ln/ukpga/2010/15',
  ]) {
    const response = await page.request.get(path, { maxRedirects: 0 })
    expect(response.status()).toBe(307)
    const destination = new URL(response.headers().location, response.url())
    expect(destination.pathname).toBe('/sign-in')
    expect(destination.searchParams.get('redirect')).toBe(path)
  }
})

test(
  'a signed-out judgment link returns to and focuses its paragraph after sign-in',
  { tag: '@anchored-sign-in' },
  async ({ page, request }, testInfo) => {
    const account = await anchorAccount(request, testInfo, 'JudgmentAnchor')
    const judgmentPath = '/case/potanina-v-potanin-2024-uksc-3'
    await page.route('**/api/search/documents/uksc-2024-3', (route) =>
      route.fulfill({
        json: {
          document: {
            id: 'uksc-2024-3',
            title: 'Potanina v Potanin',
            neutralCitation: '[2024] UKSC 3',
            court: 'uksc',
            dateDecided: '2024-01-31',
            sourceUrl: 'https://caselaw.nationalarchives.gov.uk/uksc/2024/3',
            paragraphs: [
              { id: 'p12', paragraphNumber: 12, text: 'A fixture paragraph.' },
            ],
          },
          courtParagraphNumbers: true,
        },
      }),
    )

    await openSignedOutAnchor(page, judgmentPath, '#para-12')
    await submitPassword(page, account.email, account.password)

    await expect(page).toHaveURL(
      (url) => url.pathname === judgmentPath && url.hash === '#para-12',
    )
    await expect(page.locator('#para-12')).toBeFocused()
  },
)

test('the requested page survives a two-factor sign-in', async ({
  page,
  request,
}) => {
  const { createAccount } = await import('./document-journey')
  const {
    confirmTwoFactorEnrolment,
    signIn,
    signOut,
    startTwoFactorEnrolment,
  } = await import('./e13-support')
  const account = await createAccount(request, 'DeepLinkTwoFactor')
  await signIn(page, account.email, account.password)
  const totpSecret = await startTwoFactorEnrolment(page, account.password)
  await confirmTwoFactorEnrolment(page, totpSecret)
  await signOut(page)

  await page.goto('/settings?section=security')
  await page.waitForURL('**/sign-in?**')
  await submitPassword(page, account.email, account.password)
  await page
    .getByLabel('Authentication code')
    .fill(await generateTotpCode(totpSecret))
  await page
    .getByRole('button', { name: 'Verify and sign in', exact: true })
    .click()

  await page.waitForURL(
    (url) =>
      url.pathname === '/settings' &&
      url.searchParams.get('section') === 'security',
    { timeout: 15_000 },
  )
})

test('an off-site return target is ignored', async ({ page, request }) => {
  const { createAccount } = await import('./document-journey')
  const account = await createAccount(request, 'DeepLinkOffsite')
  await page.goto('/sign-in?redirect=%2F%2Fevil.example%2Fmatters')
  const origin = new URL(page.url()).origin
  await submitPassword(page, account.email, account.password)

  await page.waitForURL((url) => !url.pathname.startsWith('/sign-in'), {
    timeout: 15_000,
  })
  expect(new URL(page.url()).origin).toBe(origin)
  expect(new URL(page.url()).pathname).toBe('/')
})
