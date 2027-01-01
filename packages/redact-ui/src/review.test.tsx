import '@obiter/test-dom'
import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'bun:test'
import { vi } from '../../../scripts/test/vitest-compat'
import { hooks, renderRun } from './review.test-fixture'
describe('redaction review', () => {
  it('states what the detector found and how sure it is, in plain words', () => {
    renderRun()
    expect(
      screen.getByRole('heading', {
        name: 'statement-of-mrs-hughes.pdf',
      }),
    ).toBeTruthy()
    expect(screen.getByText('2 of 2 detected spans decided')).toBeTruthy()

    const mark = screen.getByRole('button', { name: /Jane/u })
    expect(mark.className).toContain('bg-span-person-name')
    expect(mark.textContent).toContain('Person name')
    const legend = screen.getByRole('list', {
      name: 'Category colours in this document',
    })
    expect(within(legend).getByText('Person name')).toBeTruthy()
    expect(within(legend).getByText('Date')).toBeTruthy()

    const bar = screen.getByRole('region', {
      name: 'Decide the selected span',
    })
    expect(
      within(bar).getByText(/Found automatically · high confidence/u),
    ).toBeTruthy()
    expect(
      within(bar).getByText(/the text matches what was looked for/u),
    ).toBeTruthy()
    expect(
      within(bar).getByText(
        /Detection confidence is not a disclosure decision/u,
      ),
    ).toBeTruthy()
    expect(screen.queryByText(/Rampart|UK supplement|model ·/u)).toBeNull()
    expect(
      screen.queryByText(/Detection finds candidates, not everything/u),
    ).toBeNull()
    expect(screen.queryByText(/safe to disclose/iu)).toBeNull()
  })

  it('decides the selected span from the listbox and ignores modified chords', () => {
    const mutate = vi.fn()
    hooks.useSpanDecision.mockReturnValue({ mutate, isPending: false })
    renderRun()
    const listbox = screen.getByRole('listbox', { name: 'Detected spans' })

    fireEvent.keyDown(listbox, { key: 'r' })
    expect(mutate).toHaveBeenCalledWith(
      {
        spanId: 'span_1',
        decision: 'reject',
      },
      expect.any(Object),
    )

    mutate.mockClear()
    for (const chord of [
      { key: 'k', ctrlKey: true },
      { key: 'r', ctrlKey: true },
      { key: 'k', metaKey: true },
      { key: 'r', metaKey: true },
      { key: 'r', altKey: true },
      { key: 'Enter', ctrlKey: true },
    ])
      fireEvent.keyDown(listbox, chord)
    expect(mutate).not.toHaveBeenCalled()
  })

  it('never decides on the selected span when a different row has focus', () => {
    const mutate = vi.fn()
    hooks.useSpanDecision.mockReturnValue({ mutate, isPending: false })
    renderRun()
    const listbox = screen.getByRole('listbox', { name: 'Detected spans' })
    const rows = screen.getAllByRole('option')
    fireEvent.click(rows[0]!)

    for (const key of ['r', 'p', 'Enter'])
      expect(fireEvent.keyDown(rows[1]!, { key })).toBe(true)
    expect(mutate).not.toHaveBeenCalled()

    fireEvent.click(rows[1]!)
    fireEvent.keyDown(listbox, { key: 'r' })
    expect(mutate).toHaveBeenCalledWith(
      {
        spanId: 'span_2',
        decision: 'reject',
      },
      expect.any(Object),
    )
  })

  it('shows a failed decision instead of pretending it saved', () => {
    hooks.useSpanDecision.mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
      error: new Error('Redaction run not found.'),
    })
    renderRun()
    expect(screen.getByRole('alert').textContent).toContain(
      'The decision was not saved. Redaction run not found.',
    )
  })
})

it('keeps review shortcuts out of editable fields, dialogs and other controls', () => {
  const mutate = vi.fn()
  hooks.useSpanDecision.mockReturnValue({ mutate, isPending: false })
  renderRun()
  const field = document.createElement('input')
  const editor = document.createElement('div')
  const textarea = document.createElement('textarea')
  const dialog = document.createElement('div')
  editor.setAttribute('contenteditable', 'true')
  dialog.setAttribute('role', 'dialog')
  document.body.append(field, editor, textarea)
  try {
    for (const target of [field, editor, textarea]) {
      fireEvent.keyDown(target, { key: 'r' })
      fireEvent.keyDown(target, { key: 'Enter' })
    }
    fireEvent.keyDown(screen.getByRole('button', { name: 'Finalise' }), {
      key: 'Enter',
    })
    document.body.append(dialog)
    fireEvent.keyDown(document.body, { key: 'r' })
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(mutate).not.toHaveBeenCalled()
  } finally {
    field.remove()
    editor.remove()
    textarea.remove()
    dialog.remove()
  }
})
