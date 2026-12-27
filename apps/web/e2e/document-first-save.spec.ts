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

test('the caret stays where the arrow keys left it when a first save lands, for typed and composed text', async ({
  page,
  request,
}) => {
  await openNewDocument(page, request)
  await caretAtEnd(page, BODY)
  await page.keyboard.type(' the quik fox')
  for (let step = 0; step < 5; step += 1) {
    await page.keyboard.press('ArrowLeft')
  }
  await page.keyboard.press('Control+s')
  await expect.poll(() => saveState(page)).toBe('saved')
  await page.keyboard.type('c')
  await expect(editor(page)).toHaveValue(`${BODY} the quick fox`)

  await page.keyboard.press('End')
  const input = await page.context().newCDPSession(page)
  await input.send('Input.imeSetComposition', {
    text: 'に',
    selectionStart: 1,
    selectionEnd: 1,
  })
  await input.send('Input.insertText', { text: '日本' })
  await saveAndWait(page)
  await reload(page)
  await expect(paragraphs(page, BODY)).toHaveText(`${BODY} the quick fox日本`)
})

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

test('Find keeps the focus when it is opened during a first save', async ({
  page,
  request,
}) => {
  await openNewDocument(page, request)
  await caretAtEnd(page, BODY)
  await page.keyboard.type(' abc')
  const arrive = await saveHoldingTheNewVersion(page)
  await page.keyboard.press('Control+f')
  await page.keyboard.type('al')
  await arrive()
  await page.keyboard.type('pha')
  await expect(page.getByLabel('Find in document')).toHaveValue('alpha')
  await expect(editor(page)).toHaveValue(`${BODY} abc`)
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
