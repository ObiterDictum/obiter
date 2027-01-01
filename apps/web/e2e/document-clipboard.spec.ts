import { dismissWelcomeGuide } from './support'
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test'
import path from 'node:path'
import { resolveJourneyTargets } from '../journey-target.mjs'
import {
  commandRefusal,
  ribbonCommand,
  runCommand,
  undoButton,
} from './editor-chrome'
import { fixturePath, openMatter, verifyEmailInDb } from './support'
import { saveAndWait } from './e13-support'

const { apiOrigin, webOrigin, databaseName } = resolveJourneyTargets()
const HEADING = 'IN THE HIGH COURT OF JUSTICE'
const shots = process.env.E1_E2E_SHOTS

function shot(page: Page, name: string) {
  if (!shots) return Promise.resolve()
  return page.screenshot({ path: path.join(shots, `${name}.png`) })
}

async function createAccount(request: APIRequestContext) {
  const runId = crypto.randomUUID().replace(/-/g, '').slice(0, 10)
  const email = `e1-${runId}@obiter.test`
  const password = `E1-${runId}-Aa1!`
  const signUp = await request.post(`${apiOrigin}/api/auth/sign-up/email`, {
    data: { name: 'E1 User', email, password },
    headers: { Origin: webOrigin },
  })
  expect(signUp.ok(), `sign-up failed: ${await signUp.text()}`).toBeTruthy()
  verifyEmailInDb(databaseName, email)
  return { email, password }
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/sign-in', { waitUntil: 'networkidle' })
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await page.getByLabel('Email').click()
    await page.getByLabel('Email').pressSequentially(email, { delay: 10 })
    await page.getByLabel('Password').click()
    await page.getByLabel('Password').pressSequentially(password, { delay: 10 })
    const typed = await expect(page.getByLabel('Email'))
      .toHaveValue(email, { timeout: 4_000 })
      .then(() => true)
      .catch(() => false)
    if (!typed) {
      await page.reload({ waitUntil: 'networkidle' })
      continue
    }
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    const signedIn = await page
      .waitForURL((url) => !url.pathname.startsWith('/sign-in'), {
        timeout: 15_000,
      })
      .then(() => true)
      .catch(() => false)
    if (signedIn) {
      await page.waitForLoadState('networkidle')
      await dismissWelcomeGuide(page)
      return
    }
  }
  throw new Error('sign-in did not leave the sign-in route')
}

async function openFixtureDocument(
  page: Page,
  email: string,
  password: string,
  matterName: string,
) {
  await signIn(page, email, password)

  await openMatter(page, matterName)

  const fixtureName = path.basename(fixturePath())
  if ((await page.getByText(fixtureName).count()) === 0) {
    const fileInput = page
      .getByLabel('Upload document', { exact: true })
      .first()
    await expect(fileInput).toBeAttached({ timeout: 20_000 })
    await fileInput.setInputFiles(fixturePath())
  }
  const documentRow = page.getByText(fixtureName).first()
  await expect(documentRow).toBeVisible({ timeout: 30_000 })
  await documentRow.click()

  await expect(page.locator('[data-paragraph-id]').first()).toBeVisible({
    timeout: 30_000,
  })
}

const editor = (page: Page) =>
  page.getByLabel('Paragraph text', { exact: true })
async function clipboardRow(page: Page, name: 'Copy' | 'Cut' | 'Paste') {
  return ribbonCommand(page, name)
}

async function clipboardDescription(page: Page, name: 'Copy' | 'Cut') {
  return commandRefusal(page, name)
}
const paragraph = (page: Page, text: string) =>
  page.locator('[data-paragraph-id]', { hasText: text }).first()

async function focusParagraph(page: Page, text: string) {
  const target = paragraph(page, text)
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

async function selectFirst(page: Page, units: number) {
  await page.keyboard.press('Home')
  for (let step = 0; step < units; step += 1) {
    await page.keyboard.press('Shift+ArrowRight')
  }
}

test.use({
  viewport: { width: 1440, height: 900 },
  permissions: ['clipboard-read', 'clipboard-write'],
})

test('pastes newlines through the native event and survives a save', async ({
  page,
  request,
  browser,
}) => {
  const { email, password } = await createAccount(request)
  const matter = `E1 native paste ${String(Date.now())}`
  await openFixtureDocument(page, email, password, matter)

  await focusParagraph(page, HEADING)
  await page.keyboard.press('End')
  const before = await page.locator('[data-paragraph-id]').count()

  await page.evaluate(() =>
    navigator.clipboard.writeText('Native one\nNative two'),
  )
  await editor(page).press('Control+V')
  await expect(page.locator('[data-paragraph-id]')).toHaveCount(before + 1)
  await shot(page, '06-native-paste-split')

  await saveAndWait(page)
  await shot(page, '07-native-paste-saved')

  const fresh = await browser.newContext()
  const reloaded = await fresh.newPage()
  try {
    await openFixtureDocument(reloaded, email, password, matter)
    await expect(reloaded.locator('[data-paragraph-id]')).toHaveCount(
      before + 1,
    )
    await expect(
      reloaded.locator('[data-paragraph-id]', {
        hasText: 'Native one',
      }),
    ).toHaveCount(1)
    await shot(reloaded, '08-native-paste-after-reload')
  } finally {
    await fresh.close()
  }
})
