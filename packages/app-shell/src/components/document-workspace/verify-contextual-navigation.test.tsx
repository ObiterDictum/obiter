import '@obiter/test-dom'
import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'bun:test'
import {
  finding,
  mount,
  setStoredVersionId,
  setUnsavedWork,
  unmappableFinding,
  workspaceElement,
} from './verify-contextual-harness'

describe('contextual verification evidence', () => {
  it('does not carry selection or markers across a same-pane document switch', async () => {
    const view = mount([finding()])
    const marker = await screen.findByRole('button', {
      name: /Citation, Citation matches checked source/,
    })
    fireEvent.click(marker)
    await screen.findByRole('dialog')
    expect(document.querySelector('[data-verification-active]')).toBeTruthy()
    view.rerender(workspaceElement('doc_2'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.querySelector('[data-verification-active]')).toBeNull()
  })

  it('does not read a run of not-checked findings as all-clear', async () => {
    mount([finding({ state: 'not_checked' })], {
      summary: {
        findingCount: 1,
        flaggedCount: 0,
        reviewRequiredCount: 0,
        dismissedCount: 0,
        notCheckedCount: 1,
      },
    })
    const dock = await screen.findByRole('region', { name: 'Verification' })
    expect(dock.textContent).toContain('1 not checked')
    expect(dock.textContent).toContain('Nothing checked')
    expect(dock.textContent).not.toContain('No findings need attention')
  })

  it('keeps an unmappable finding reachable with a stated reason', async () => {
    mount([finding(), unmappableFinding()])
    await screen.findByRole('button', {
      name: /Citation, Citation matches checked source/,
    })
    expect(
      screen.queryByRole('button', { name: /Authority existence.*2099/ }),
    ).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: 'All findings' })[0]!)
    const index = await screen.findByRole('dialog')
    expect(index.textContent).toContain('Not shown in the document')
  })

  it('does not present text edited since the check as verified', async () => {
    setUnsavedWork(true)
    mount([finding()])
    const dock = await screen.findByRole('region', {
      name: 'Verification',
    })
    expect(dock.textContent).toContain('stored version')
    expect(dock.textContent).toContain('unsaved')
    expect(
      (
        screen.getByRole('button', {
          name: /^Run (Verify|again)$/,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true)
    fireEvent.click(
      await screen.findByRole('button', {
        name: /Citation, Citation matches checked source/,
      }),
    )
    const panel = await screen.findByRole('dialog')
    expect(panel.textContent).toContain('Checked the stored version.')
    expect(panel.textContent).toContain(
      'Unsaved edits are not part of the stored version',
    )
  })

  it('marks evidence as earlier than the document once a newer version is stored', async () => {
    setStoredVersionId('ver_2')
    mount([finding()])
    const dock = await screen.findByRole('region', { name: 'Verification' })
    expect(dock.textContent).toContain('A newer version is stored')
    expect(dock.textContent).toContain('Checked the stored version.')
  })
})
