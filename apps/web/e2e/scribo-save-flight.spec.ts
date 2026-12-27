import { expect, test, type Page } from '@playwright/test'
import { BODY, createAccount, openDocx } from './e13-support'

const MODEL_URL = /\/api\/documents\/[^/]+\/model(\?|$)/
const EDIT_URL = /\/api\/documents\/[^/]+\/edit$/

const body = (page: Page) =>
  page.locator('[data-paragraph-id]', { hasText: BODY }).first()
const version = (page: Page) => page.locator('.scribo-version-pill').first()
const field = (page: Page) => page.locator('[data-paragraph-id] textarea:focus')

async function openInScribo(page: Page, email: string, password: string) {
  await page.addInitScript(() =>
    localStorage.setItem('obiter.preferredEditor', 'scribo'),
  )
  await openDocx(page, email, password, `Scribo save ${crypto.randomUUID()}`)
  await body(page).click()
  await page.keyboard.press('Control+End')
  await expect(field(page)).toBeFocused()
}

async function holdResponse(page: Page, url: RegExp) {
  let release = () => {}
  let reached = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  const waiting = new Promise<void>((resolve) => (reached = resolve))
  await page.route(
    url,
    async (route) => {
      const response = await route.fetch()
      reached()
      await released
      await route.fulfill({ response })
    },
    { times: 1 },
  )
  return { waiting, release }
}

for (const failsFirst of [false, true])
  test(`Scribo keeps typing in place through ${failsFirst ? 'a retried' : 'a'} save`, async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000)
    const { email, password } = await createAccount(request)
    await openInScribo(page, email, password)
    const url = page.url()
    await page.keyboard.type(' one')
    if (failsFirst) {
      await page.route(EDIT_URL, (route) => route.abort(), { times: 1 })
      await page.keyboard.press('Control+s')
      await expect(version(page)).toContainText('Save failed')
    }

    const edit = await holdResponse(page, EDIT_URL)
    const model = await holdResponse(page, MODEL_URL)
    await page.keyboard.press('Control+s')
    await edit.waiting
    await page.keyboard.type(' ghost')
    await expect(field(page)).toHaveValue(`${BODY} one ghost`)
    edit.release()
    await model.waiting
    await page.keyboard.type(' has')
    const before = await body(page).getAttribute('data-paragraph-id')
    model.release()
    await expect(body(page)).not.toHaveAttribute('data-paragraph-id', before!)
    await page.keyboard.type(' gone')
    await expect(field(page)).toHaveValue(`${BODY} one ghost has gone`)
    expect(page.url()).toBe(url)

    await expect(version(page)).toContainText('Unsaved')
    await page.keyboard.press('Control+s')
    await expect(version(page)).toContainText('Saved')
    await page.reload()
    await expect(body(page)).toContainText(`${BODY} one ghost has gone`)
    await expect(page.getByText('Unsaved draft')).toHaveCount(0)
  })

test('Scribo keeps an undo made while its first edit is being saved', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  const { email, password } = await createAccount(request)
  await openInScribo(page, email, password)
  await page.keyboard.type('oops')
  const model = await holdResponse(page, MODEL_URL)
  await page.keyboard.press('Control+s')
  await page.keyboard.press('Control+z')
  await model.waiting
  await expect(field(page)).toHaveValue(BODY)
  model.release()

  await expect(version(page)).toContainText('Unsaved')
  await expect(field(page)).toHaveValue(BODY)
  await page.keyboard.press('Control+s')
  await expect(version(page)).toContainText('Saved')
  await page.reload()
  await expect(body(page)).toBeVisible()
  await expect(body(page)).not.toContainText('oops')
})
