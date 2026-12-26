import '@obiter/test-dom'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'bun:test'
import { vi } from '../../../../../scripts/test/vitest-compat'
import type { DocumentChangeWire, DocumentModelWire } from '@obiter/contracts'
import { ApiError } from '../../api'
import { DocumentReviewPanel } from './changes-panel'
import type { ChangeReview } from './use-change-review'
import {
  command,
  commandDisabled,
  commandReason,
  openRibbonTab,
} from './editor-test-commands'
import {
  fetchDocumentExport,
  mountWorkspace,
  multiParagraphModel,
  paragraph,
} from './docx-workspace-harness'

const added: DocumentChangeWire = {
  id: 'chg_1',
  inlinePosition: { beforeRunId: null },
  elementName: 'ins',
  kind: 'insert',
  storyPartName: 'word/document.xml',
  paragraphId: 'p1',
  text: 'added words',
  author: 'Alice',
}
const deletedBreak: DocumentChangeWire = {
  ...added,
  id: 'chg_2',
  inlinePosition: null,
  elementName: 'del',
  kind: 'delete',
  text: '',
  author: 'Bob',
}
const addedRow: DocumentChangeWire = {
  ...added,
  id: 'chg_3',
  inlinePosition: null,
  paragraphId: undefined,
  text: '',
  author: 'Carol',
}

function modelWith(notes: Partial<DocumentModelWire>) {
  return {
    models: {
      doc_1: { ...multiParagraphModel([paragraph('p1', 'Text')]), ...notes },
    },
  }
}

const refusedBreak = modelWith({
  undecidableChanges: [
    {
      changeId: 'chg_2',
      storyPartName: 'word/document.xml',
      elementName: 'del',
      reason: 'section-break',
      decision: 'accept',
    },
  ],
})

function openPanel() {
  openRibbonTab('Review')
  fireEvent.click(command(/^Changes/))
  fireEvent.keyDown(document, { key: 'Escape' })
  return screen.getByRole('complementary', { name: 'Changes and comments' })
}

function rowBy(panel: HTMLElement, author: string) {
  const row = within(panel)
    .getAllByRole('listitem')
    .find((item) => item.textContent?.includes(author))
  if (!row) throw new Error(`No row by ${author}`)
  return within(row)
}

const refusal = (reason?: ApiError['reason']) =>
  new ApiError(
    'validation_failed',
    'The tracked change request is invalid.',
    400,
    'req_1',
    undefined,
    reason,
  )

describe('changes that only Word can decide', () => {
  it('offers only the decision the document allows', () => {
    mountWorkspace({ ...refusedBreak, changes: [added, deletedBreak] })
    const row = rowBy(openPanel(), 'Bob')

    expect(row.getByRole('button', { name: 'Accept' })).toHaveProperty(
      'disabled',
      true,
    )
    expect(row.getByRole('button', { name: 'Reject' })).toHaveProperty(
      'disabled',
      false,
    )
    expect(row.getByRole('note').textContent).toBe(
      'This can only be accepted in Word.',
    )
  })

  it('leaves a refused change out of Accept all but keeps it in Reject all', () => {
    const decide = vi.fn()
    mountWorkspace({
      ...refusedBreak,
      changes: [added, deletedBreak],
      decideAsync: decide,
    })
    openRibbonTab('Review')
    expect(command('Reject all changes')).toBeTruthy()
    fireEvent.click(command('Accept all supported changes'))
    const dialog = within(screen.getByRole('dialog'))
    expect(screen.getByRole('dialog').textContent).toContain(
      '1 change will be accepted. 1 change cannot be decided here and will stay listed and unchanged.',
    )
    fireEvent.click(dialog.getByRole('button', { name: 'Accept all' }))

    expect(decide.mock.calls[0]?.[0]).toMatchObject({
      action: 'accept',
      changeIds: ['chg_1'],
      everything: true,
    })
  })

  it('counts only the selected changes each decision will reach', () => {
    const decide = vi.fn()
    mountWorkspace({
      ...refusedBreak,
      changes: [added, deletedBreak],
      decideAsync: decide,
    })
    const panel = openPanel()
    for (const box of within(panel).getAllByRole('checkbox'))
      fireEvent.click(box)

    expect(
      within(panel).getByRole('button', { name: 'Reject 2 changes' }),
    ).toBeTruthy()
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Accept 1 change' }),
    )
    const [sent] = decide.mock.calls[0] ?? []
    expect(sent).toMatchObject({ changeIds: ['chg_1'] })
    expect(sent).not.toHaveProperty('everything')
  })

  it('lists changes that no decision here can reach instead of claiming there are none', () => {
    mountWorkspace(
      modelWith({
        undecidableChanges: [
          {
            storyPartName: 'word/document.xml',
            elementName: 'cellIns',
            reason: 'table-cell',
            author: 'Dave',
          },
        ],
      }),
    )
    const panel = openPanel()

    expect(rowBy(panel, 'Dave').getByText('Table cells')).toBeTruthy()
    expect(panel.textContent).toContain('0 changes · 1 to decide in Word')
    expect(panel.textContent).not.toContain('Nothing to review')
    openRibbonTab('Review')
    const acceptAll = command('Accept all supported changes')
    expect(commandDisabled(acceptAll)).toBe(true)
    expect(commandReason(acceptAll)).toBe(
      'The changes left can only be decided in Word.',
    )
  })
})

describe('what a change is called', () => {
  it('names a table row and a paragraph break, not formatting', () => {
    mountWorkspace({
      ...modelWith({
        changeSubjects: [
          { changeId: 'chg_3', subject: 'table-row', text: 'Fee schedule' },
        ],
      }),
      changes: [deletedBreak, addedRow],
    })
    const panel = openPanel()

    expect(rowBy(panel, 'Bob').getByText('Paragraph break')).toBeTruthy()
    expect(rowBy(panel, 'Carol').getByText(/Table row added/u)).toBeTruthy()
    expect(rowBy(panel, 'Carol').getByText('Fee schedule')).toBeTruthy()
  })
})

describe('what is said after a decision', () => {
  it('says when a decision left a change that still needs one', () => {
    mountWorkspace({
      changes: [added],
      decided: { versionId: 'ver_1', undecidedIds: ['chg_1'] },
    })
    expect(screen.getByText('1 new change needs a decision.')).toBeTruthy()
  })

  it.each([
    [
      'a change still needs a decision',
      { decided: { versionId: 'ver_1', undecidedIds: ['chg_1'] } },
      '1 new change needs a decision.',
    ],
    [
      'a decision failed',
      { decideError: refusal('undecided-table-row') },
      'Decide the table row after this paragraph first.',
    ],
  ])('says why an export was refused while %s', async (_, outcome, words) => {
    fetchDocumentExport.mockRejectedValue(
      new ApiError(
        'validation_failed',
        'This document cannot be shared safely.',
        422,
        'req_2',
      ),
    )
    mountWorkspace({ changes: [added], ...outcome })
    expect(screen.getByText(words)).toBeTruthy()
    openRibbonTab('Review')
    fireEvent.click(command('Share-safe export'))

    expect(
      await screen.findByText(/This document cannot be shared safely/u),
    ).toBeTruthy()
    expect(screen.getByText(words)).toBeTruthy()
  })

  it('drops the selection with the version it was made in, because ids are reused', () => {
    const shared = {
      review: {
        changes: [added],
        unavailable: null,
        error: null,
        leftForWord: [],
        subjectOf: () => undefined,
        changeReason: () => undefined,
      } as unknown as ChangeReview,
      comments: [],
      importedComments: [],
      onRevealComment: vi.fn(),
      onClose: vi.fn(),
    }
    const { rerender } = render(
      <DocumentReviewPanel {...shared} currentVersionNumber={1} />,
    )
    fireEvent.click(screen.getByRole('checkbox'))
    expect(screen.getByText('1 change selected')).toBeTruthy()

    rerender(<DocumentReviewPanel {...shared} currentVersionNumber={2} />)

    expect(screen.getByRole('checkbox')).toHaveProperty('checked', false)
    expect(screen.queryByText('1 change selected')).toBeNull()
  })

  it('says nothing when the API does not report what is left', () => {
    mountWorkspace({ changes: [added], decided: { versionId: 'ver_1' } })
    expect(screen.queryByText(/needs a decision/u)).toBeNull()
  })

  it.each([
    ['undecided-table-row', 'Decide the table row after this paragraph first.'],
    [
      'undecided-cell-break',
      'Decide the paragraph break in the table cell first.',
    ],
    ['undecided-cell-move', 'Decide the move in the table after this first.'],
    [undefined, "That change couldn't be decided. Nothing was changed."],
  ] as const)('explains the refusal %s in plain words', (reason, words) => {
    mountWorkspace({ changes: [added], decideError: refusal(reason) })
    expect(screen.getByText(words)).toBeTruthy()

    expect(within(openPanel()).getByRole('alert').textContent).toBe(words)
    expect(screen.getAllByText(words)).toHaveLength(1)
  })
})
