import { dismissWelcomeGuide } from './support'
import { expect, type APIRequestContext, type Page } from '@playwright/test'
import { generateTotpCode } from './totp'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveJourneyTargets } from '../journey-target.mjs'
import { saveButton } from './editor-chrome'
import { openMatter, verifyEmailInDb, waitForPaneIdle } from './support'

export { saveButton }

const { apiOrigin, webOrigin, databaseName } = resolveJourneyTargets()
const HERE = path.dirname(fileURLToPath(import.meta.url))
const FIXTURE = path.resolve(HERE, 'fixtures/e4-lists-styles.docx')
export const HEADING = 'E4 Heading'
export const BODY = 'Delta paragraph'

export async function createAccount(request: APIRequestContext) {
  const runId = crypto.randomUUID().replace(/-/g, '').slice(0, 10)
  const email = `e13-${runId}@obiter.test`
  const password = `E13-${runId}-Aa1!`
  const signUp = await request.post(`${apiOrigin}/api/auth/sign-up/email`, {
    data: { name: 'E13 User', email, password },
    headers: { Origin: webOrigin },
  })
  expect(signUp.ok(), `sign-up failed: ${await signUp.text()}`).toBeTruthy()
  verifyEmailInDb(databaseName, email)
  return { email, password }
}

export async function signIn(
  page: Page,
  email: string,
  password: string,
  { showWelcomeGuide = false } = {},
) {
  await page.goto('/sign-in', { waitUntil: 'networkidle' })
  await page.getByLabel('Email').click()
  await page.getByLabel('Email').pressSequentially(email, { delay: 10 })
  await page.getByLabel('Password').click()
  await page.getByLabel('Password').pressSequentially(password, { delay: 10 })
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/sign-in'), {
    timeout: 15_000,
  })
  await page.waitForLoadState('networkidle')
  if (!showWelcomeGuide) await dismissWelcomeGuide(page)
}

export async function signInWithTwoFactor(
  page: Page,
  email: string,
  password: string,
  totpSecret: string,
) {
  await page.goto('/sign-in', { waitUntil: 'networkidle' })
  await page.getByLabel('Email').click()
  await page.getByLabel('Email').pressSequentially(email, { delay: 10 })
  await page.getByLabel('Password').click()
  await page.getByLabel('Password').pressSequentially(password, { delay: 10 })
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Two-factor authentication' }),
  ).toBeVisible({ timeout: 15_000 })
  const code = await generateTotpCode(totpSecret)
  await page.getByLabel('Authentication code').fill(code)
  await page
    .getByRole('button', { name: 'Verify and sign in', exact: true })
    .click()
  await page.waitForURL((url) => !url.pathname.startsWith('/sign-in'), {
    timeout: 15_000,
  })
  await page.waitForLoadState('networkidle')
  await dismissWelcomeGuide(page)
}

export async function signOut(page: Page) {
  await page.getByRole('button', { name: 'Account menu' }).click()
  const signedOut = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/auth/sign-out' &&
      response.request().method() === 'POST',
  )
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  expect((await signedOut).ok()).toBe(true)
  await page.waitForURL('**/sign-in**', { timeout: 15_000 })
  await expect(
    page.getByRole('heading', { name: 'Sign in', exact: true }),
  ).toBeVisible()
}

export async function startTwoFactorEnrolment(
  page: Page,
  password: string,
): Promise<string> {
  await page.goto('/settings?section=security')
  await page.getByRole('button', { name: 'Set up', exact: true }).click()
  await page
    .getByRole('textbox', { name: 'Confirm your password' })
    .fill(password)
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(
    page.getByAltText('QR code for your authenticator app'),
  ).toBeVisible({ timeout: 15_000 })
  const secret = await page.locator('[data-two-factor-secret]').innerText()
  return secret.trim()
}

export async function confirmTwoFactorEnrolment(
  page: Page,
  totpSecret: string,
) {
  const code = await generateTotpCode(totpSecret)
  await page.getByLabel('Authentication code').fill(code)
  await page
    .getByRole('button', { name: 'Confirm and turn on', exact: true })
    .click()
  await expect(
    page.getByText('Each one works once', { exact: false }),
  ).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Done', exact: true }).click()
}

export async function openMatterDocument(
  page: Page,
  matterName: string,
  upload?: { name: string; mimeType: string; buffer: Buffer },
) {
  await openMatter(page, matterName)

  const fileName = upload?.name ?? path.basename(FIXTURE)
  if ((await page.getByText(fileName).count()) === 0) {
    const fileInput = page
      .getByLabel('Upload document', { exact: true })
      .first()
    await expect(fileInput).toBeAttached({ timeout: 20_000 })
    if (upload) {
      await fileInput.setInputFiles(upload)
    } else {
      await fileInput.setInputFiles(FIXTURE)
    }
    await waitForPaneIdle(page)
  }
  const documentRow = page
    .getByRole('link', { name: fileName, exact: true })
    .first()
  await expect(documentRow).toBeVisible({ timeout: 30_000 })
  await documentRow.click()
  await expect(page).toHaveURL(/\/matters\/[^/?#]+\/documents\/[^/?#]+$/)
  await expect(
    page
      .getByRole('group', { name: 'Open in this matter' })
      .getByRole('button', { name: fileName, exact: true }),
  ).toBeVisible({ timeout: 30_000 })
}

export async function openDocx(
  page: Page,
  email: string,
  password: string,
  matterName: string,
) {
  await signIn(page, email, password)
  await openMatterDocument(page, matterName)
  await expect(page.locator('[data-paragraph-id]').first()).toBeVisible({
    timeout: 30_000,
  })
}

export const editor = (page: Page) =>
  page.getByLabel('Paragraph text', { exact: true })
export const saveState = (page: Page) =>
  page.locator('[data-save-state]').getAttribute('data-save-state')

export async function focusParagraph(page: Page, text: string) {
  const target = page.locator('[data-paragraph-id]', { hasText: text }).first()
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await target.click()
    const focused = await expect(editor(page))
      .toBeFocused()
      .then(() => true)
      .catch(() => false)
    if (focused) return
  }
  throw new Error(`could not focus the paragraph containing "${text}"`)
}

export async function caretAtEnd(page: Page, text: string) {
  await focusParagraph(page, text)
  await page.keyboard.press('Control+End')
}

export async function saveAndWait(page: Page) {
  await saveButton(page).click()
  await expect.poll(() => saveState(page), { timeout: 30_000 }).toBe('saved')
  await expect(saveButton(page)).toBeDisabled()
}

export async function saveAndWaitForHistoryReload(page: Page) {
  await saveButton(page).click()
  await expect
    .poll(() => saveState(page), { timeout: 30_000 })
    .toMatch(/^(saved|blocked)$/u)
  await expect(saveButton(page)).toBeDisabled()
}

export async function openFind(page: Page) {
  const field = page.getByLabel('Find in document')
  if (await field.isVisible().catch(() => false)) return field
  const paragraph = page.locator('[data-paragraph-id]').first()
  if ((await paragraph.count()) > 0) await paragraph.click()
  await page.keyboard.press('Control+f')
  await expect(field).toBeVisible()
  return field
}

async function draftScope(page: Page) {
  const writerId = await page.evaluate(() =>
    window.sessionStorage.getItem('obiter.document-draft.tab'),
  )
  if (!writerId) throw new Error('no draft writer id in session')
  const me = await page.evaluate(async () => {
    const response = await fetch('/api/me', { credentials: 'include' })
    return (await response.json()) as {
      user: { id: string }
      organisation: { id: string }
    }
  })
  const documentId = /\/documents\/([^/?#]+)/.exec(page.url())?.[1]
  if (!documentId) throw new Error('no document id in url')
  const model = await page.evaluate(async (id) => {
    const response = await fetch(`/api/documents/${id}/model`, {
      credentials: 'include',
    })
    return (await response.json()) as { versionId: string }
  }, documentId)
  return {
    writerId,
    organisationId: me.organisation.id,
    userId: me.user.id,
    documentId,
    baseVersionId: model.versionId,
  }
}

export const EMPTY_DRAFT_STATE = {
  drafts: {},
  inserts: [],
  deletedParagraphIds: [],
  extraRuns: {},
  format: {
    emphasis: [],
    paragraphStyles: {},
    numbering: {},
    paragraphFormats: {},
    section: {},
  },
  breaks: [],
  structures: [],
  trackedRejections: [],
}

export async function seedDraft(
  page: Page,
  state: Record<string, unknown>,
  held: Record<string, unknown>[] = [],
) {
  const scope = await draftScope(page)
  await page.evaluate(
    ({ scope: target, state: draftState, held: heldList }) => {
      const payload = {
        schemaVersion: 1,
        organisationId: target.organisationId,
        userId: target.userId,
        documentId: target.documentId,
        draftId: `seeded-${target.writerId.slice(0, 8)}`,
        writerId: target.writerId,
        status: 'active',
        baseVersionId: target.baseVersionId,
        updatedAt: new Date().toISOString(),
        state: draftState,
        held: heldList,
      }
      window.localStorage.setItem(
        `obiter.document-draft.1.${target.organisationId}.${target.userId}.${target.documentId}.seeded-${target.writerId.slice(0, 8)}`,
        JSON.stringify(payload),
      )
    },
    { scope, state, held },
  )
}
