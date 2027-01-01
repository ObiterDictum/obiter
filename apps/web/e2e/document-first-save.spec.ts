import {
  BODY,
  caretAtEnd,
  createAccount,
  editor,
  openDocx,
  saveAndWait,
  saveState,
} from './e13-support'
import { runCommand } from './editor-chrome'
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test'

const MODEL_URL = /\/api\/documents\/[^/]+\/model(\?|$)/

test.use({ viewport: { width: 1440, height: 900 } })

async function openNewDocument(page: Page, request: APIRequestContext) {
  const { email, password } = await createAccount(request)
  await openDocx(page, email, password, `First save ${crypto.randomUUID()}`)
}

async function saveHoldingTheNewVersion(page: Page) {
  let release = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(MODEL_URL, async (route) => {
    const response = await route.fetch()
    await held
    await route.fulfill({ response })
  })
  const saved = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/edit') && response.ok(),
  )
  await page.keyboard.press('Control+s')
  await saved
  return async () => {
    release()
    await expect
      .poll(() => page.locator('[data-paragraph-id="para-000005"]').count())
      .toBe(0)
  }
}

async function reload(page: Page) {
  await page.reload()
  await expect(page.locator('[data-paragraph-id]').first()).toBeVisible({
    timeout: 30_000,
  })
}

const paragraphs = (page: Page, text: string) =>
  page.locator('[data-paragraph-id]', { hasText: text })

test('a paragraph added before a first save and typed in throughout is kept once', async ({
  page,
  request,
}) => {
  await openNewDocument(page, request)
  await caretAtEnd(page, BODY)
  await page.keyboard.press('Enter')
  await page.keyboard.type('added')
  const arrive = await saveHoldingTheNewVersion(page)
  await page.keyboard.type('one')
  await arrive()
  await page.keyboard.type('two')
  await saveAndWait(page)
  await reload(page)
  await expect(paragraphs(page, 'added')).toHaveText(['addedonetwo'])
})

test('a new footnote typed in throughout its first save keeps its words and the focus', async ({
  page,
  request,
}) => {
  await openNewDocument(page, request)
  await caretAtEnd(page, BODY)
  await runCommand(page, 'Footnote')
  await expect(editor(page)).toHaveValue('')
  await expect(editor(page)).toBeFocused()
  await page.keyboard.type('note')
  const arrive = await saveHoldingTheNewVersion(page)
  await page.keyboard.type('one')
  await arrive()
  await page.keyboard.type('two')
  await expect(editor(page)).toHaveValue('noteonetwo')
  await expect(editor(page)).toBeFocused()
  await saveAndWait(page)
  await reload(page)
  await expect(paragraphs(page, 'noteonetwo')).toHaveCount(1)
})
