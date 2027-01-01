import { createAccount } from './document-journey'
import { openMatter } from './support'
import { signIn, saveAndWait } from './e13-support'
import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { popupMenus, ribbonCommand, runCommand } from './editor-chrome'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const FIXTURE = path.resolve(
  HERE,
  '../../../data/evals/redact/demo-fixture.docx',
)
const BODY_TEXT = 'IN THE HIGH COURT OF JUSTICE'
const MARKER = 'E7BNOTE'
const shots = process.env.E7B_E2E_SHOTS

function shot(page: Page, name: string) {
  if (!shots) return Promise.resolve()
  return page.screenshot({ path: path.join(shots, `${name}.png`) })
}

async function openFixtureDocument(
  page: Page,
  email: string,
  password: string,
  matterName: string,
) {
  await signIn(page, email, password)

  await openMatter(page, matterName)

  const fixtureName = path.basename(FIXTURE)
  const main = page.getByRole('main')
  if ((await main.getByText(fixtureName).count()) === 0) {
    const fileInput = page
      .getByLabel('Upload document', { exact: true })
      .first()
    await expect(fileInput).toBeAttached({ timeout: 20_000 })
    await fileInput.setInputFiles(FIXTURE)
  }
  const documentRow = main.getByText(fixtureName).first()
  await expect(documentRow).toBeVisible({ timeout: 30_000 })

  await page.getByRole('link', { name: fixtureName }).first().click()
  await expect(page).toHaveURL(/\/documents\//, { timeout: 20_000 })
  await expect(page.locator('[data-paragraph-id]').first()).toBeVisible({
    timeout: 30_000,
  })
}

const editor = (page: Page) =>
  page.getByLabel('Paragraph text', { exact: true })

const bodyParagraph = (page: Page) =>
  page.locator('[data-paragraph-id]', { hasText: BODY_TEXT }).first()

const noteParagraph = (page: Page) =>
  page.locator('[data-paragraph-id]', { hasText: MARKER }).first()

function expectExportedDocx(docxPath: string) {
  const script = [
    'import sys, zipfile',
    'z = zipfile.ZipFile(sys.argv[1])',
    'notes = z.read("word/footnotes.xml").decode()',
    'body = z.read("word/document.xml").decode()',
    'sys.exit(0 if "E7BNOTE" in notes and "footnoteReference" in body else 1)',
  ].join('; ')
  const result = execFileSync('python3', ['-c', script, docxPath], {
    stdio: 'pipe',
  })
  expect(result.toString()).toBe('')
}

test.use({ viewport: { width: 1440, height: 900 } })

test('a footnote typed into its opened story survives save, reload and export', async ({
  page,
  browser,
  request,
}) => {
  const { email, password } = await createAccount(request, 'E7b')
  const matter = `E7b footnotes ${String(Date.now())}`
  await openFixtureDocument(page, email, password, matter)

  for (let attempt = 0; attempt < 3; attempt += 1) {
    await bodyParagraph(page).click()
    const focused = await expect(editor(page))
      .toBeFocused()
      .then(() => true)
      .catch(() => false)
    if (focused) break
    if (attempt === 2) throw new Error('could not focus the body paragraph')
  }
  await page.keyboard.press('End')

  await runCommand(page, 'Footnote')
  await expect(popupMenus(page)).toHaveCount(0)
  await expect(editor(page)).toBeVisible()
  await expect(editor(page)).toHaveValue('')
  await expect(editor(page)).toBeFocused()
  await shot(page, '01-note-story-open')

  await page.keyboard.type(MARKER)
  await expect(editor(page)).toHaveValue(MARKER)
  await shot(page, '02-note-typed')

  await saveAndWait(page)
  await expect(page.getByText('Reloading is required to continue')).toHaveCount(
    0,
  )
  await shot(page, '03-saved')

  await runCommand(page, 'Close footnotes')
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await bodyParagraph(page).click()
    const focused = await expect(editor(page))
      .toBeFocused()
      .then(() => true)
      .catch(() => false)
    if (focused) break
    if (attempt === 2) throw new Error('could not refocus the body paragraph')
  }
  await page.keyboard.press('End')
  await page.keyboard.type(' E7BSECOND')
  await expect(editor(page)).toHaveValue(new RegExp('E7BSECOND'))
  await saveAndWait(page)
  await expect(page.getByText('Reloading is required to continue')).toHaveCount(
    0,
  )
  await shot(page, '03b-second-save')

  const fresh = await browser.newContext()
  const reloaded = await fresh.newPage()
  try {
    await openFixtureDocument(reloaded, email, password, matter)
    await expect(noteParagraph(reloaded)).toBeVisible({ timeout: 30_000 })
    await noteParagraph(reloaded).click()
    await expect(await ribbonCommand(reloaded, 'Close footnotes')).toBeVisible()
    await expect(editor(reloaded)).toHaveValue(new RegExp(MARKER))

    await runCommand(reloaded, 'Close footnotes')
    await bodyParagraph(reloaded).click()
    await expect(editor(reloaded)).toHaveValue(new RegExp(BODY_TEXT))
    await shot(reloaded, '04-reloaded-note-editable')
  } finally {
    await fresh.close()
  }

  const downloadPromise = page.waitForEvent('download', { timeout: 20_000 })
  await runCommand(page, 'Export')
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/\.docx$/)
  const exportDir = mkdtempSync(path.join(tmpdir(), 'e7b-export-'))
  const savedPath = path.join(exportDir, 'footnote.docx')
  await download.saveAs(savedPath)
  expectExportedDocx(savedPath)
  await shot(page, '05-exported')
})

const CITED = [
  {
    anchor: 'Claim No: REF/2024/0123',
    note: 'E7CITE-A Smith v Jones [2023] EWHC 1234 (KB).',
  },
  { anchor: 'Mrs Sarah Chen (Defendant)', note: 'E7CITE-B CPR r 3.9.' },
  {
    anchor: "KING'S BENCH DIVISION",
    note: 'E7CITE-C Senior Courts Act 1981, s 19.',
  },
] as const

async function focusParagraphEnd(page: Page, text: string) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await page.locator('[data-paragraph-id]', { hasText: text }).first().click()
    const focused = await expect(editor(page))
      .toBeFocused()
      .then(() => true)
      .catch(() => false)
    if (focused) break
    if (attempt === 2) throw new Error(`could not focus "${text}"`)
  }
  await page.keyboard.press('End')
}

async function insertCitedFootnote(page: Page, anchor: string, note: string) {
  await focusParagraphEnd(page, anchor)
  await runCommand(page, 'Footnote')
  await expect(editor(page)).toBeFocused()
  await page.keyboard.type(note)
  await runCommand(page, 'Close footnotes')
}

async function numbering(page: Page) {
  const body = await page.locator('[data-note-mark]').allTextContents()
  const notes = (
    await page.locator('[aria-label="Page footnotes"]').allInnerTexts()
  )
    .join(' ')
    .replace(/\s+/gu, ' ')
  return {
    body,
    notes: [...notes.matchAll(/(\d+) E7CITE-([ABC])/gu)].map(
      (match) => `${match[1] ?? ''}${match[2] ?? ''}`,
    ),
  }
}

function exportedNumbering(docxPath: string) {
  const script = [
    'import sys, re, zipfile, json',
    'z = zipfile.ZipFile(sys.argv[1])',
    'body = z.read("word/document.xml").decode()',
    'notes = z.read("word/footnotes.xml").decode()',
    'texts = {i: "".join(re.findall(r"<w:t[^>]*>([^<]*)</w:t>", x)) for i, x in re.findall(r"<w:footnote [^>]*w:id=\\"(\\d+)\\"[^>]*>(.*?)</w:footnote>", notes)}',
    'order = re.findall(r"<w:footnoteReference w:id=\\"(\\d+)\\"/>", body)',
    'cited = [re.search(r"E7CITE-([ABC])", texts.get(i, "")) for i in order]',
    'print(json.dumps({"order": [m.group(1) for m in cited if m], "entries": sorted(re.findall(r"E7CITE-([ABC])", notes)), "superscript": all("<w:vertAlign w:val=\\"superscript\\"/>" in r for r in re.findall(r"<w:r>(?:(?!</w:r>).)*<w:footnoteReference[^>]*/></w:r>", body))}))',
  ].join('\n')
  return JSON.parse(
    execFileSync('python3', ['-c', script, docxPath]).toString(),
  ) as { order: string[]; entries: string[]; superscript: boolean }
}
