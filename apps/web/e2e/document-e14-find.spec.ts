import { expect, test } from '@playwright/test'
import {
  createAccount,
  focusParagraph,
  openDocx,
  openFind,
  saveAndWaitForHistoryReload,
} from './e13-support'
import { redoButton, undoButton } from './editor-chrome'

test.use({ viewport: { width: 1440, height: 900 } })

test('DOCX find navigates, replaces across a paragraph break, saves and reloads', async ({
  page,
  request,
}) => {
  const { email, password } = await createAccount(request)
  await openDocx(page, email, password, `E14 find ${Date.now()}`)
  await openFind(page)

  const findField = page.getByLabel('Find in document')
  const status = page.getByRole('status').filter({ hasText: /found|\// })

  await findField.fill('paragraph')
  await expect(status).toHaveText('3 found')

  await page.getByRole('button', { name: 'Next match' }).click()
  await expect(status).toHaveText('1/3')
  await page.getByRole('button', { name: 'Next match' }).click()
  await expect(status).toHaveText('2/3')
  await page.getByRole('button', { name: 'Previous match' }).click()
  await expect(status).toHaveText('1/3')

  await findField.fill('para')
  await expect(status).toHaveText('3 found')
  await page.getByRole('button', { name: 'Whole word' }).click()
  await expect(status).toHaveText('0 found')
  await page.getByRole('button', { name: 'Whole word' }).click()

  await findField.fill('e4 heading')
  await expect(status).toHaveText('1 found')
  await page.getByRole('button', { name: 'Match case' }).click()
  await expect(status).toHaveText('0 found')
  await findField.fill('E4 Heading')
  await expect(status).toHaveText('1 found')
  await page.getByRole('button', { name: 'Match case' }).click()

  await findField.fill('paragraph Delta')
  await expect(status).toHaveText('1 found')
  await page.getByLabel('Replace in document').fill('paragraph — the last')
  await page.getByRole('button', { name: 'Replace all' }).click()
  await expect(
    page.locator('[data-paragraph-id]', {
      hasText: 'Gamma paragraph — the last paragraph',
    }),
  ).toHaveCount(1)

  await findField.fill('Beta paragraph')
  await expect(status).toHaveText('1 found')
  await page.getByLabel('Replace in document').fill('Beta clause')
  await page.getByRole('button', { name: 'Replace', exact: true }).click()
  await expect(
    page.locator('[data-paragraph-id]', { hasText: 'Beta clause' }),
  ).toHaveCount(1)
  await expect(
    page.locator('[data-paragraph-id]', { hasText: 'Alpha item' }),
  ).toHaveCount(1)

  await undoButton(page).click()
  await expect(
    page.locator('[data-paragraph-id]', { hasText: 'Beta paragraph' }),
  ).toHaveCount(1)
  await redoButton(page).click()
  await expect(
    page.locator('[data-paragraph-id]', { hasText: 'Beta clause' }),
  ).toHaveCount(1)

  await saveAndWaitForHistoryReload(page)
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.locator('[data-paragraph-id]').first()).toBeVisible({
    timeout: 30_000,
  })
  await expect(
    page.locator('[data-paragraph-id]', { hasText: 'Beta clause' }),
  ).toHaveCount(1)
  await expect(
    page.locator('[data-paragraph-id]', {
      hasText: 'Gamma paragraph — the last paragraph',
    }),
  ).toHaveCount(1)
  await expect(
    page.locator('[data-paragraph-id]', { hasText: 'Beta paragraph' }),
  ).toHaveCount(0)

  await focusParagraph(page, 'Beta clause')
  await page.keyboard.press('Control+f')
  await expect(page.getByLabel('Find in document')).toBeFocused()
})
