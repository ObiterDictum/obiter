import { expect, test } from '@playwright/test'
import {
  createAccount,
  editor,
  focusParagraph,
  HEADING,
  openDocx,
  openMatterDocument,
  signIn,
} from './e13-support'
import { chooseStyle, runCommand } from './editor-chrome'

function escapePdfText(value: string) {
  return value
    .replaceAll('\\', '\\\\')
    .replaceAll('(', '\\(')
    .replaceAll(')', '\\)')
}

function buildPdf(pages: string[][]) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, index) => `${index * 2 + 3} 0 R`).join(' ')}] /Count ${pages.length} >>`,
  ]
  for (let index = 0; index < pages.length; index += 1) {
    const lines = pages[index] ?? []
    const content = [
      'BT',
      '/F1 12 Tf',
      '72 720 Td',
      ...lines.flatMap((line, lineIndex) => [
        ...(lineIndex === 0 ? [] : ['0 -18 Td']),
        `(${escapePdfText(line)}) Tj`,
      ]),
      'ET',
    ].join('\n')
    objects.push(
      `<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 ${pages.length * 2 + 3} 0 R >> >> /MediaBox [0 0 612 792] /Contents ${index * 2 + 4} 0 R >>`,
      `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
    )
  }
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  let pdf = '%PDF-1.4\n'
  const offsets: number[] = []
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf))
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`
  }
  const xrefOffset = Buffer.byteLength(pdf)
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  pdf += offsets
    .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
    .join('')
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  return Buffer.from(pdf)
}

test.use({ viewport: { width: 1440, height: 900 } })

test('the PDF viewer pages a generated multi-page document with bounded mounting', async ({
  page,
  request,
}) => {
  const { email, password } = await createAccount(request)
  const pdf = buildPdf(
    Array.from({ length: 24 }, (_, page) =>
      Array.from(
        { length: 20 },
        (_, row) => `E13 page ${page + 1} line ${row + 1} token-${page}`,
      ),
    ),
  )
  await signIn(page, email, password)
  await openMatterDocument(page, `E13 pdf ${Date.now()}`, {
    name: 'e13-viewer.pdf',
    mimeType: 'application/pdf',
    buffer: pdf,
  })
  await expect(page.getByText('View only, not editable')).toBeVisible({
    timeout: 60_000,
  })
  await expect(page.getByText('page 1 line 1 token-0')).toBeVisible({
    timeout: 60_000,
  })

  await expect(page.getByText('page 2 line 1 token-1')).toHaveCount(0)

  const previous = page.getByRole('button', { name: 'Previous page' })
  const next = page.getByRole('button', { name: 'Next page' })
  await expect(previous).toBeDisabled()
  await expect(next).toBeEnabled()
  await next.click()
  await expect(page.getByText('page 2 line 1 token-1')).toBeVisible()
  await expect(page.getByText('page 1 line 1 token-0')).toHaveCount(0)

  const jump = page.getByRole('textbox', { name: /Go to page/ })
  await jump.fill('24')
  await jump.press('Enter')
  await expect(page.getByText('page 24 line 1 token-23')).toBeVisible()
  await expect(next).toBeDisabled()
  await expect(previous).toBeEnabled()

  await jump.fill('99')
  await jump.press('Enter')
  await expect(page.getByText('page 24 line 1 token-23')).toBeVisible()
  await expect(jump).toHaveValue('24')

  const sheet = page.locator('[role="region"][aria-label^="PDF page"]').first()
  const widthBefore = await sheet.evaluate(
    (node) => node.firstElementChild?.getBoundingClientRect().width ?? 0,
  )
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click()
  const widthAfter = await sheet.evaluate(
    (node) => node.firstElementChild?.getBoundingClientRect().width ?? 0,
  )
  expect(widthAfter).toBeGreaterThan(widthBefore)

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe('e13-viewer.pdf')
})
