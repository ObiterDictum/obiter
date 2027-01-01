import '@obiter/test-dom'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'bun:test'
import { vi } from '../../../../../scripts/test/vitest-compat'
import { type DocumentChangeWire } from '@obiter/contracts'
import {
  command,
  commandDisabled,
  commandReason,
  openRibbonTab,
  setTrackChanges,
} from './editor-test-commands'
import { mountWorkspace, selectBodyParagraph } from './docx-workspace-harness'

const inserted: DocumentChangeWire = {
  id: 'chg_1',
  ooxmlId: '4',
  inlinePosition: null,
  elementName: 'ins',
  kind: 'insert',
  storyPartName: 'word/document.xml',
  paragraphId: 'p1',
  text: 'added words',
  author: 'Review Author',
  date: '2026-08-11T12:30:00.000Z',
}
const format: DocumentChangeWire = {
  id: 'chg_2',
  ooxmlId: '5',
  inlinePosition: null,
  elementName: 'rPrChange',
  kind: 'property',
  scope: 'run',
  storyPartName: 'word/document.xml',
  paragraphId: 'p1',
  runId: 'r1',
  text: '',
  author: 'Review Author',
}
const unsupportedMove: DocumentChangeWire = {
  id: 'chg_3',
  ooxmlId: '6',
  inlinePosition: null,
  elementName: 'moveFrom',
  kind: 'move',
  direction: 'from',
  storyPartName: 'word/document.xml',
  paragraphId: 'p1',
  text: 'stranded move',
  author: 'Review Author',
  undecidable: 'unsupported-move',
}

function decided(
  input: unknown,
  callbacks?: {
    onSuccess?: (data: { versionId: string; versionNumber: number }) => void
  },
) {
  callbacks?.onSuccess?.({ versionId: 'ver_2', versionNumber: 2 })
  return Promise.resolve({ versionId: 'ver_2', versionNumber: 2 })
}

function bulkDialog() {
  return screen.getByRole('dialog')
}

function confirmBulk(label: 'Accept all' | 'Reject all') {
  fireEvent.click(within(bulkDialog()).getByRole('button', { name: label }))
}

describe('DocxWorkspace change review', () => {
  it('dispatches a single accept against the current change', () => {
    const decide = vi.fn(decided)
    mountWorkspace({ changes: [inserted, format], decideAsync: decide })
    openRibbonTab('Review')
    fireEvent.click(command('Next change'))
    fireEvent.click(command('Accept change'))

    expect(decide).toHaveBeenCalledWith(
      {
        baseVersionId: 'ver_1',
        action: 'accept',
        changeIds: ['chg_1'],
      },
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    )
  })

  it('dispatches every change id in one bulk decision', () => {
    const decide = vi.fn(decided)
    mountWorkspace({ changes: [inserted, format], decideAsync: decide })
    openRibbonTab('Review')
    fireEvent.click(command('Accept all changes'))
    confirmBulk('Accept all')

    expect(decide).toHaveBeenCalledTimes(1)
    expect(decide).toHaveBeenCalledWith(
      {
        baseVersionId: 'ver_1',
        action: 'accept',
        changeIds: ['chg_1', 'chg_2'],
        everything: true,
      },
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    )
  })

  it('cancels the bulk confirmation without deciding', async () => {
    const decide = vi.fn(decided)
    mountWorkspace({ changes: [inserted, format], decideAsync: decide })
    openRibbonTab('Review')
    fireEvent.click(command('Accept all changes'))
    fireEvent.click(
      within(bulkDialog()).getByRole('button', { name: 'Cancel' }),
    )

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(decide).not.toHaveBeenCalled()
  })

  it('asks before rejecting every change', () => {
    const decide = vi.fn(decided)
    mountWorkspace({ changes: [inserted], decideAsync: decide })
    openRibbonTab('Review')
    fireEvent.click(command('Reject all changes'))

    const dialog = bulkDialog()
    expect(
      within(dialog).getByRole('heading', { name: 'Reject all changes?' }),
    ).toBeTruthy()
    expect(dialog.textContent).toContain('1 change will be rejected')
    expect(decide).not.toHaveBeenCalled()
  })

  it('carries a pending toggle flip on a decision', () => {
    const decide = vi.fn(decided)
    mountWorkspace({ changes: [inserted], decideAsync: decide })
    setTrackChanges(true)
    fireEvent.click(command('Accept all changes'))
    confirmBulk('Accept all')

    expect(decide).toHaveBeenCalledWith(
      {
        baseVersionId: 'ver_1',
        action: 'accept',
        changeIds: ['chg_1'],
        everything: true,
        trackRevisions: true,
      },
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    )
  })

  it('refuses a decision while unsaved edits exist', () => {
    const decide = vi.fn(decided)
    mountWorkspace({ changes: [inserted], decideAsync: decide })
    selectBodyParagraph()
    fireEvent.change(screen.getByLabelText('Paragraph text'), {
      target: { value: 'Unsaved work' },
    })
    openRibbonTab('Review')

    const reason = 'Save or discard unsaved edits before deciding changes.'
    const acceptAll = command('Accept all changes')
    expect(commandDisabled(acceptAll)).toBe(true)
    expect(commandReason(acceptAll)).toBe(reason)
    const accept = command('Accept change')
    expect(commandDisabled(accept)).toBe(true)
    expect(commandReason(accept)).toBe(reason)
    fireEvent.click(accept)
    fireEvent.click(acceptAll)
    expect(decide).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('scopes the ribbon bulk decision to the supported changes', () => {
    const decide = vi.fn(decided)
    mountWorkspace({
      changes: [inserted, format, unsupportedMove],
      decideAsync: decide,
    })
    openRibbonTab('Review')
    fireEvent.click(command('Accept all supported changes'))
    expect(
      within(bulkDialog()).getByRole('heading', {
        name: 'Accept all supported changes?',
      }),
    ).toBeTruthy()
    confirmBulk('Accept all')

    expect(decide).toHaveBeenCalledWith(
      {
        baseVersionId: 'ver_1',
        action: 'accept',
        changeIds: ['chg_1', 'chg_2'],
        everything: true,
      },
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    )
  })
})
