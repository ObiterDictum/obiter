import { createAccount, openFixtureDocument } from './document-journey'
import { focusParagraph, saveAndWait } from './e13-support'
import { expect, test, type Page } from '@playwright/test'

import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { openFormatting, ribbonCommand, runCommand } from './editor-chrome'

const FIXTURE_REL = '../../../data/evals/redact/demo-fixture.docx'
const HEADING = 'IN THE HIGH COURT OF JUSTICE'
const SELECTED = 'IN THE'
const shots = process.env.E53_E2E_SHOTS

function shot(page: Page, name: string) {
  if (!shots) return Promise.resolve()
  return page.screenshot({ path: path.join(shots, `${name}.png`) })
}

function fixturePath() {
  const here = path.dirname(fileURLToPath(import.meta.url))
  return path.resolve(here, FIXTURE_REL)
}

async function selectFirst(page: Page, text: string, units: number) {
  await focusParagraph(page, text)
  await page.keyboard.press('Home')
  for (let step = 0; step < units; step += 1) {
    await page.keyboard.press('Shift+ArrowRight')
  }
}

async function paintedStyle(page: Page, text: string) {
  return page.evaluate((value) => {
    const spans = [
      ...document.querySelectorAll('[data-caret-run-overlay] span'),
    ]
    const match = spans.find((span) => span.textContent === value)
    if (!(match instanceof HTMLElement)) return null
    return {
      textDecoration: match.style.textDecoration,
      backgroundColor: match.style.backgroundColor,
      verticalAlign: match.style.verticalAlign,
      fontWeight: match.style.fontWeight,
    }
  }, text)
}

async function expectPressedAgreesWithPaint(page: Page, text: string) {
  const style = await paintedStyle(page, text)
  const pressed = async (name: string) =>
    (await (await ribbonCommand(page, name)).getAttribute('aria-pressed')) ===
    'true'
  expect(await pressed('Strikethrough')).toBe(
    style?.textDecoration.includes('line-through') ?? false,
  )
  expect(await pressed('Highlight')).toBe((style?.backgroundColor ?? '') !== '')
  expect(await pressed('Superscript')).toBe(style?.verticalAlign === 'super')
  expect(await pressed('Subscript')).toBe(style?.verticalAlign === 'sub')
}

type EditBody = {
  trackChanges?: boolean
  operations?: Array<Record<string, unknown>>
}

function isEditBody(value: unknown): value is EditBody {
  return typeof value === 'object' && value !== null && 'operations' in value
}

test.use({ viewport: { width: 1440, height: 900 } })

test('character formatting paints, saves, and reloads from a fresh context', async ({
  page,
  browser,
  request,
}) => {
  const { email, password } = await createAccount(request, 'E53')
  const matter = `E53 format ${String(Date.now())}`
  await openFixtureDocument(page, email, password, matter, fixturePath())

  const editBodies: EditBody[] = []
  page.on('request', (outgoing) => {
    if (/\/api\/documents\/[^/]+\/edit$/u.test(outgoing.url())) {
      const body = outgoing.postDataJSON()
      if (isEditBody(body)) editBodies.push(body)
    }
  })

  await selectFirst(page, HEADING, SELECTED.length)

  await openFormatting(page)
  await runCommand(page, 'Strikethrough')
  await runCommand(page, 'Highlight')
  await runCommand(page, 'Superscript')

  await expect(await ribbonCommand(page, 'Strikethrough')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(await ribbonCommand(page, 'Highlight')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(await ribbonCommand(page, 'Superscript')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(await ribbonCommand(page, 'Subscript')).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  expect(await paintedStyle(page, SELECTED)).toMatchObject({
    verticalAlign: 'super',
  })
  expect((await paintedStyle(page, SELECTED))?.textDecoration).toContain(
    'line-through',
  )
  expect((await paintedStyle(page, SELECTED))?.backgroundColor).not.toBe('')
  await expectPressedAgreesWithPaint(page, SELECTED)

  await runCommand(page, 'Subscript')
  await expect(await ribbonCommand(page, 'Superscript')).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  await expect(await ribbonCommand(page, 'Subscript')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect((await paintedStyle(page, SELECTED))?.verticalAlign).toBe('sub')
  await runCommand(page, 'Superscript')
  await expectPressedAgreesWithPaint(page, SELECTED)
  await shot(page, '01-character-formatting-applied')

  await saveAndWait(page)
  await shot(page, '02-character-formatting-saved')

  const operations = editBodies.flatMap((body) => body.operations ?? [])
  expect(operations).toContainEqual(
    expect.objectContaining({
      type: 'set_run_emphasis',
      strikethrough: true,
      highlight: 'yellow',
      vertAlign: 'superscript',
    }),
  )

  const fresh = await browser.newContext()
  const reloaded = await fresh.newPage()
  try {
    await openFixtureDocument(reloaded, email, password, matter, fixturePath())
    await openFormatting(reloaded)
    await selectFirst(reloaded, HEADING, SELECTED.length)
    await expect(
      await ribbonCommand(reloaded, 'Strikethrough'),
    ).toHaveAttribute('aria-pressed', 'true')
    await expect(await ribbonCommand(reloaded, 'Highlight')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(await ribbonCommand(reloaded, 'Superscript')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(await ribbonCommand(reloaded, 'Subscript')).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    const reloadedStyle = await paintedStyle(reloaded, SELECTED)
    expect(reloadedStyle?.verticalAlign).toBe('super')
    expect(reloadedStyle?.textDecoration).toContain('line-through')
    expect(reloadedStyle?.backgroundColor).not.toBe('')
    await expectPressedAgreesWithPaint(reloaded, SELECTED)
    await shot(reloaded, '03-character-formatting-reopened')
  } finally {
    await fresh.close()
  }
})
