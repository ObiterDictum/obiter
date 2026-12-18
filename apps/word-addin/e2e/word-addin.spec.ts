import { expect, test } from '@playwright/test'
import { buildMockOfficeInitScript } from './mock-office'

test('Word task-pane authenticates via /api/me, switches workspace, applies tracked change, and verifies citations', async ({
  page,
}) => {
  await page.addInitScript(
    buildMockOfficeInitScript(
      'Supplier liability shall be unlimited under Donoghue v Stevenson [1932] AC 562.',
    ),
  )

  let activeOrg = 'org_personal'
  await page.route('**/api/me', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        user: { id: 'usr_1', email: 'counsel@firm.uk', name: 'A. Counsel' },
        activeOrganisationId: activeOrg,
        organisations: [
          { id: 'org_personal', name: 'Personal', kind: 'personal' },
          { id: 'org_firm', name: 'Heilbron LLP', kind: 'organisation' },
        ],
      }),
    })
  })
  await page.route('**/api/me/active-organisation', async (route) => {
    const body = route.request().postDataJSON() as { organisationId: string }
    activeOrg = body.organisationId
    await route.fulfill({ status: 204 })
  })
  await page.route('**/api/matters', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        matters: [{ id: 'mtr_1', name: 'Acme Supply Agreement' }],
      }),
    })
  })
  await page.route('**/api/agent/word-suggest', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        reply: 'Cap liability at 12 months fees.',
        proposedEdit: {
          searchText: 'unlimited',
          replacementText: 'capped at 12 months fees',
          rationale: 'Commercial cap',
        },
      }),
    })
  })
  await page.route('**/api/verify/check-text', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        findings: [
          {
            citation: 'Donoghue v Stevenson [1932] AC 562',
            status: 'verified',
            summary: 'Matched House of Lords authority.',
          },
        ],
      }),
    })
  })

  await page.goto('/')
  await expect(page.getByLabel('Workspace')).toBeVisible()
  await page.getByLabel('Workspace').selectOption('org_firm')

  await page
    .getByLabel('Ask Obiter Agent about the selected clause')
    .fill('Cap liability at 12 months fees')
  await page.getByRole('button', { name: 'Ask Agent' }).click()
  await page.getByRole('button', { name: 'Apply as tracked change' }).click()
  await expect(
    page.getByText(/Applied as a native Word tracked change/i),
  ).toBeVisible()

  await page.getByRole('button', { name: 'Changes' }).click()
  await expect(page.getByText('capped at 12 months fees')).toBeVisible()
  await page.getByRole('button', { name: 'Accept' }).click()
  await expect(page.getByText(/No tracked changes found/i)).toBeVisible()

  await page.getByRole('button', { name: 'Verify' }).click()
  await page.getByRole('button', { name: 'Verify document citations' }).click()
  await expect(
    page.getByText('Donoghue v Stevenson [1932] AC 562'),
  ).toBeVisible()
})
