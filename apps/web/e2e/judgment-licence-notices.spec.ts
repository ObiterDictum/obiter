import { expect, test, type Locator, type Page } from '@playwright/test'
import { meResponseSchema } from '@obiter/contracts'

const judgment = {
  id: 'example-judgment',
  title: 'Example Appellant v Example Respondent',
  neutralCitation: null,
  court: 'uksc',
  dateDecided: '2026-07-22',
  sourceUrl: 'https://caselaw.nationalarchives.gov.uk/uksc/2026/99999',
}
const paragraphs = Array.from({ length: 80 }, (_, index) => ({
  id: `p${index + 1}`,
  paragraphNumber: index + 1,
  text: 'The appeal concerns the interpretation of an example contract.',
  ...(index === 54
    ? {
        headings: [{ kind: 'section', text: 'Interpretation of the contract' }],
      }
    : {}),
}))
const coverageText =
  'This material only partially represents court and tribunal activity. Find Case Law does not contain every judgment or decision.'
const acknowledgementText =
  'Crown copyright material reproduced by permission of The National Archives. The contents of the judgment can be used under the Open Justice - Licence.'

async function expectExpandedNotices(notices: Locator) {
  await expect(notices).toHaveAttribute('open', '')
  await expect(notices.getByText(coverageText, { exact: true })).toBeVisible()
  await expect(
    notices.getByText(acknowledgementText, { exact: true }),
  ).toBeVisible()
}

async function openSignedIn(page: Page, destination: string) {
  await page.goto(`/sign-in?redirect=${encodeURIComponent(destination)}`)
  await page.waitForLoadState('networkidle')
  await page.getByLabel('Email').fill('shell-test@obiter.test')
  await page.getByLabel('Password').fill('test-password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}

test.beforeEach(async ({ page }) => {
  const user = {
    id: 'licence-test-user',
    name: 'Example User',
    email: 'shell-test@obiter.test',
    emailVerified: true,
  }
  const me = meResponseSchema.parse({
    user: { ...user, role: 'owner' },
    organisation: {
      id: 'licence-test-org',
      name: 'Example Organisation',
      plan: 'private_beta',
    },
  })
  await page.route('**/api/auth/get-session', (route) =>
    route.fulfill({
      json: { session: { id: 'licence-test-sign-in', userId: user.id }, user },
    }),
  )
  await page.route('**/api/me', (route) => route.fulfill({ json: me }))
  await page.route('**/api/auth/sign-in/email', (route) =>
    route.fulfill({ json: {} }),
  )
  await page.route('**/api/search/legislation/acts', (route) =>
    route.fulfill({ json: { acts: [] } }),
  )
  await page.route('**/api/documents/citation-targets', (route) =>
    route.fulfill({ json: { documents: [] } }),
  )
  await page.route('**/api/search/fetch', (route) =>
    route.fulfill({
      json: {
        hits: [
          {
            ...judgment,
            canonicalUrl: `/case/${judgment.id}`,
            matchReason: 'body_text_match',
            snippets: [{ ...paragraphs[54], matchedTerms: ['contract'] }],
          },
        ],
        cached: true,
        indexedCount: 0,
        skippedCount: 0,
      },
    }),
  )
  await page.route(`**/api/search/documents/${judgment.id}`, (route) =>
    route.fulfill({
      json: {
        document: { ...judgment, paragraphs },
        courtParagraphNumbers: true,
        pages: [{ page: 12, paragraphNumber: 55, offset: 20 }],
      },
    }),
  )
})

test('search results and previews end with expanded licence notices', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 900 })
  await openSignedIn(page, '/search?q=contract')
  const result = page
    .getByRole('list', { name: 'Search results' })
    .getByRole('article')
  await expectExpandedNotices(
    result.getByLabel('Find Case Law licence notices'),
  )
  await result.getByRole('button', { name: 'Preview' }).click()
  const preview = page.getByRole('region', { name: 'Result preview' })
  await expectExpandedNotices(
    preview.getByLabel('Find Case Law licence notices'),
  )
})
