import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import path from 'node:path'
import { test, expect, type Page } from '@playwright/test'
import { resolveJourneyTargets } from '../journey-target.mjs'
import { createAccount } from './document-journey'
import { signIn } from './e13-support'

const { databaseName } = resolveJourneyTargets()
const SHOTS = path.join(homedir(), 'lifecycle-shots')

function sql(statement: string) {
  if (!/_(test|e2e)$/.test(databaseName))
    throw new Error('A disposable database is required')
  return execFileSync(
    'psql',
    ['-d', databaseName, '-v', 'ON_ERROR_STOP=1', '-Atc', statement],
    { encoding: 'utf8' },
  ).trim()
}

async function nameOrganisation(page: Page, name: string) {
  return page.evaluate(async (orgName) => {
    const save = (method: 'POST' | 'PATCH') =>
      fetch('/api/organisations', {
        method,
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: orgName }),
      })
    const created = await save('POST')
    const response = created.status === 409 ? await save('PATCH') : created
    if (!response.ok) {
      throw new Error(
        `name organisation failed: ${response.status} ${await response.text()}`,
      )
    }
    const body = (await response.json()) as {
      organisation: { id: string }
    }
    return body.organisation.id
  }, name)
}

function joinOrganisation(
  email: string,
  organisationId: string,
  role: 'admin' | 'member' | 'owner',
) {
  sql(
    `update users set "organisationId" = '${organisationId}', role = '${role}' where email = '${email}'`,
  )
}

async function openSettings(page: Page, section: string) {
  await page.goto(`/settings?section=${section}`, {
    waitUntil: 'networkidle',
  })
}

function settingsRegion(page: Page, name: string) {
  return page.getByRole('region', { name, exact: true })
}

async function signInFresh(page: Page, email: string, password: string) {
  await page.context().clearCookies()
  await signIn(page, email, password)
}

test('an owner changes a member to admin and back and the table shows it', async ({
  page,
  request,
}) => {
  const runId = randomUUID().slice(0, 8)
  const owner = await createAccount(request, 'RoleOwner')
  const member = await createAccount(request, 'RoleTarget')
  const orgName = `Role Org ${runId}`

  await signIn(page, owner.email, owner.password)
  const organisationId = await nameOrganisation(page, orgName)
  joinOrganisation(member.email, organisationId, 'member')

  await openSettings(page, 'members')
  const members = settingsRegion(page, 'Members')
  await expect(
    members.getByRole('cell', { name: member.email }).first(),
  ).toBeVisible()

  const roleSelect = members.getByRole('combobox', {
    name: 'Role for RoleTarget User',
  })
  await expect(roleSelect).toContainText('Member')
  await roleSelect.click()
  await page.getByRole('option', { name: 'Admin', exact: true }).click()
  await expect(roleSelect).toContainText('Admin')

  await roleSelect.click()
  await page.getByRole('option', { name: 'Member', exact: true }).click()
  await expect(roleSelect).toContainText('Member')
})

test('a member leaves the organisation and their next navigation lands on sign-in', async ({
  page,
  request,
}) => {
  const runId = randomUUID().slice(0, 8)
  const owner = await createAccount(request, 'LeaveOwner')
  const member = await createAccount(request, 'LeaveMember')
  const orgName = `Leave Org ${runId}`

  await signIn(page, owner.email, owner.password)
  const organisationId = await nameOrganisation(page, orgName)
  joinOrganisation(member.email, organisationId, 'member')

  await signInFresh(page, member.email, member.password)
  await openSettings(page, 'organisation')
  await page
    .getByRole('button', { name: 'Leave organisation', exact: true })
    .click()

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('You own no matters.')).toBeVisible()
  const confirm = dialog.getByRole('button', {
    name: 'Leave organisation',
    exact: true,
  })
  await expect(confirm).toBeEnabled()
  await confirm.click()

  await expect(page).toHaveURL(/\/sign-in/, { timeout: 15_000 })
})

test('a sole user deletes their account, lands on sign-in and cannot sign in again', async ({
  page,
  request,
}) => {
  const runId = randomUUID().slice(0, 8)
  const user = await createAccount(request, 'SoleUser')
  const orgName = `Sole Org ${runId}`

  await signIn(page, user.email, user.password)
  await nameOrganisation(page, orgName)
  await openSettings(page, 'account')
  await page
    .getByRole('button', { name: 'Delete account', exact: true })
    .click()

  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Password').fill(user.password)
  await dialog.getByLabel(`Type ${user.email} to confirm`).fill(user.email)
  await dialog
    .getByRole('button', { name: 'Delete account', exact: true })
    .click()

  await expect(page).toHaveURL(/\/sign-in/, { timeout: 15_000 })

  await page.getByLabel('Email').click()
  await page.getByLabel('Email').pressSequentially(user.email, { delay: 5 })
  await page.getByLabel('Password').click()
  await page
    .getByLabel('Password')
    .pressSequentially(user.password, { delay: 5 })
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()

  await expect(page).toHaveURL(/\/sign-in/)
  await expect(page.getByText(/invalid|incorrect|failed/i).first()).toBeVisible(
    { timeout: 15_000 },
  )
})
