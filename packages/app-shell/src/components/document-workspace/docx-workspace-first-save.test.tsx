import '@obiter/test-dom'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'bun:test'
import { vi } from '../../../../../scripts/test/vitest-compat'
import { openRibbonTab, setTrackChanges } from './editor-test-commands'
import {
  command,
  mountWorkspace,
  rerenderWorkspace,
} from './docx-workspace-harness'
import { documentServer } from './docx-workspace-save-server'
import { clickParagraph } from './paragraph-selection-harness'

function active(): HTMLTextAreaElement {
  const node = document.activeElement
  if (!(node instanceof HTMLTextAreaElement))
    throw new Error(`focus is on ${node?.tagName ?? 'nothing'}`)
  return node
}

function type(text: string) {
  for (const key of text) {
    const node = active()
    const at = node.selectionStart
    const value = node.value.slice(0, at) + key + node.value.slice(at)
    fireEvent.change(node, {
      target: { value, selectionStart: at + 1, selectionEnd: at + 1 },
    })
  }
}

async function openDocument(
  texts: readonly string[],
  options: Pick<
    NonNullable<Parameters<typeof mountWorkspace>[0]>,
    'createComment'
  > = {},
) {
  const server = await documentServer(texts)
  const refetches = Promise.withResolvers<void>()
  let served = server.modelFor()
  const view = mountWorkspace({
    ...options,
    editAsync: server.editAsync,
    decideAsync: server.decideAsync,
    refetched: refetches.promise,
    modelFor: () => served,
  })
  const saves = () => server.editAsync.mock.calls.length
  return {
    server,
    async respond() {
      const before = saves()
      fireEvent.keyDown(active(), { key: 's', ctrlKey: true })
      await waitFor(() => expect(saves()).toBe(before + 1))
      await act(() => server.waitForSave())
    },
    async arrive() {
      served = server.modelFor()
      rerenderWorkspace(view, 'doc_1')
    },
    async settle() {
      await act(async () => refetches.resolve())
    },
    saved: () =>
      server.modelFor().model.stories.map((story) => ({
        kind: story.kind,
        text: story.paragraphs.map((item) =>
          item.runs.map((run) => run.text).join(''),
        ),
      })),
  }
}

const saveState = () =>
  document.querySelector('[data-save-state]')?.getAttribute('data-save-state')

function shown() {
  return [...document.querySelectorAll('[data-paragraph-id]')].map(
    (node) => node.querySelector('textarea')?.value ?? node.textContent,
  )
}

function moveTo(offset: number) {
  active().setSelectionRange(offset, offset)
  fireEvent.select(active())
}

async function focusReturned() {
  await waitFor(() => expect(document.querySelector('[role=menu]')).toBeNull())
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
}

async function saveAgain(doc: Awaited<ReturnType<typeof openDocument>>) {
  await doc.respond()
  await doc.arrive()
  await waitFor(() => expect(saveState()).toBe('saved'))
}

describe('typing around the first save', () => {
  it('types where the caret was moved to before the save, not where typing stopped', async () => {
    const doc = await openDocument(['Hello', 'tail'])
    clickParagraph('para-000001', 5)
    type(' quik fox')
    moveTo(10)
    await doc.respond()
    await doc.arrive()
    await doc.settle()
    type('c')
    await saveAgain(doc)
    expect(doc.saved()[0]?.text).toEqual(['Hello quikc fox', 'tail'])
  })

  it('keeps the same focused text box when the paragraph gets its stored id', async () => {
    const doc = await openDocument(['Hello', 'tail'])
    clickParagraph('para-000001', 5)
    type(' abc')
    const box = active()
    await doc.respond()
    await doc.arrive()
    expect(box.isConnected).toBe(true)
    expect(document.activeElement === box).toBe(true)
    expect(
      box.closest('[data-paragraph-id]')?.getAttribute('data-paragraph-id'),
    ).toMatch(/^para-w14-/)
  })

  it('leaves focus on the field the person moved to while the save was running', async () => {
    const doc = await openDocument(['Hello', 'tail'])
    clickParagraph('para-000001', 5)
    type(' abc')
    await doc.respond()
    const elsewhere = document.body.appendChild(document.createElement('input'))
    elsewhere.focus()
    await doc.arrive()
    await doc.settle()
    expect(document.activeElement === elsewhere).toBe(true)
    elsewhere.remove()
  })

  it('leaves focus elsewhere when the caret was in a new paragraph', async () => {
    const doc = await openDocument(['Hello', 'tail'])
    clickParagraph('para-000001', 5)
    fireEvent.keyDown(active(), { key: 'Enter' })
    type('added')
    await doc.respond()
    const elsewhere = document.body.appendChild(document.createElement('input'))
    elsewhere.focus()
    await doc.arrive()
    await doc.settle()
    expect(document.activeElement === elsewhere).toBe(true)
    elsewhere.remove()
  })

  it('keeps one copy of a new paragraph typed in during its first save', async () => {
    const doc = await openDocument(['Hello', 'tail'])
    clickParagraph('para-000001', 5)
    fireEvent.keyDown(active(), { key: 'Enter' })
    type('added')
    moveTo(3)
    await doc.respond()
    type('one')
    await doc.arrive()
    type('two')
    await doc.settle()
    expect(shown()).toEqual(['Hello', 'addonetwoed', 'tail'])
    await saveAgain(doc)
    expect(doc.saved()[0]?.text).toEqual(['Hello', 'addonetwoed', 'tail'])
  })

  it('keeps a second new paragraph after the first one the save stored', async () => {
    const doc = await openDocument(['Hello', 'tail'])
    clickParagraph('para-000001', 5)
    fireEvent.keyDown(active(), { key: 'Enter' })
    type('one')
    await doc.respond()
    fireEvent.keyDown(active(), { key: 'Enter' })
    type('tw')
    await doc.arrive()
    type('o')
    await doc.settle()
    await saveAgain(doc)
    expect(doc.saved()[0]?.text).toEqual(['Hello', 'one', 'two', 'tail'])
  })

  it('removes a stored new paragraph that was joined away during its save', async () => {
    const doc = await openDocument(['Hello', 'tail'])
    clickParagraph('para-000001', 5)
    fireEvent.keyDown(active(), { key: 'Enter' })
    type('one')
    await doc.respond()
    moveTo(0)
    fireEvent.keyDown(active(), { key: 'Backspace' })
    await doc.arrive()
    await doc.settle()
    await saveAgain(doc)
    expect(doc.saved()[0]?.text).toEqual(['Helloone', 'tail'])
  })

  it('shows tracked words once and keeps saving when typing continues', async () => {
    const doc = await openDocument(['Hello', 'tail'])
    openRibbonTab('Review')
    setTrackChanges(true)
    openRibbonTab('Home')
    await focusReturned()
    clickParagraph('para-000001', 5)
    type(' abc')
    await doc.respond()
    type('one')
    await doc.arrive()
    expect(saveState()).not.toBe('blocked')
    type('two')
    await doc.settle()
    await saveAgain(doc)
    const text = shown()[0] ?? ''
    for (const words of ['Hello', ' abc', 'onetwo'])
      expect(text.split(words)).toHaveLength(2)
    expect(text).toHaveLength('Hello abconetwo'.length)
    expect(shown()[1]).toBe('tail')
  })

  it('keeps a new footnote open with every word typed during its first save', async () => {
    const doc = await openDocument(['Hello', 'tail'])
    clickParagraph('para-000001', 5)
    openRibbonTab('Insert')
    fireEvent.click(command('Footnote'))
    type('note')
    await doc.respond()
    type('one')
    const box = active()
    await doc.arrive()
    expect(document.activeElement === box).toBe(true)
    type('two')
    await doc.settle()
    expect(active().value).toBe('noteonetwo')
    await saveAgain(doc)
    expect(doc.saved()).toEqual([
      { kind: 'document', text: ['Hello', 'tail'] },
      { kind: 'footnotes', text: ['', '', 'noteonetwo'] },
    ])
  })

  it('keeps one footnote when the body before it is edited during the save', async () => {
    const doc = await openDocument(['Hello', 'tail'])
    clickParagraph('para-000001', 5)
    openRibbonTab('Insert')
    fireEvent.click(command('Footnote'))
    type('note')
    await doc.respond()
    fireEvent.click(command('Close footnotes'))
    clickParagraph('para-000001', 0)
    type('Oh ')
    await doc.arrive()
    await doc.settle()
    await saveAgain(doc)
    expect(doc.saved()).toEqual([
      { kind: 'document', text: ['Oh Hello', 'tail'] },
      { kind: 'footnotes', text: ['', '', 'note'] },
    ])
  })

  it('keeps pasted paragraphs once when they land during the save', async () => {
    const doc = await openDocument(['Hello', 'tail'])
    clickParagraph('para-000001', 5)
    type(' a')
    await doc.respond()
    fireEvent.paste(active(), {
      clipboardData: { getData: () => ' b\nsecond\nthird' },
    })
    await doc.arrive()
    type('!')
    await doc.settle()
    await saveAgain(doc)
    expect(doc.saved()[0]?.text).toEqual([
      'Hello a b',
      'second',
      'third!',
      'tail',
    ])
  })

  it('restores a deleted paragraph undone while its deletion was being saved', async () => {
    const doc = await openDocument(['Hello', 'gone', 'tail'])
    clickParagraph('para-000002', 0)
    fireEvent.click(command('Delete paragraph'))
    await doc.respond()
    fireEvent.click(command('Undo'))
    await doc.arrive()
    await doc.settle()
    expect(shown()).toEqual(['Hello', 'gone', 'tail'])
    await saveAgain(doc)
    expect(doc.saved()[0]?.text).toEqual(['Hello', 'gone', 'tail'])
  })

  it('stores composed text that arrives before the composition ends', async () => {
    const doc = await openDocument(['Hello', 'tail'])
    clickParagraph('para-000001', 5)
    fireEvent.compositionStart(active())
    fireEvent.change(active(), { target: { value: 'Helloに' } })
    fireEvent.change(active(), { target: { value: 'Helloにほ' } })
    fireEvent.compositionEnd(active(), { data: 'にほ' })
    await saveAgain(doc)
    expect(doc.saved()[0]?.text).toEqual(['Helloにほ', 'tail'])
  })
  it('keeps later typing in a paragraph through a second save', async () => {
    const doc = await openDocument(['Hello', 'tail'])
    clickParagraph('para-000001', 5)
    type(' one')
    await doc.respond()
    await doc.arrive()
    await doc.settle()
    type(' two')
    const box = active()
    await doc.respond()
    type(' three')
    await doc.arrive()
    expect(document.activeElement === box).toBe(true)
    type(' four')
    await saveAgain(doc)
    expect(doc.saved()[0]?.text).toEqual(['Hello one two three four', 'tail'])
  })

  it('keeps typing in a new paragraph when its first save fails and is retried', async () => {
    const doc = await openDocument(['Hello', 'tail'])
    clickParagraph('para-000001', 5)
    fireEvent.keyDown(active(), { key: 'Enter' })
    type('one')
    doc.server.editAsync.mockImplementationOnce(() =>
      Promise.reject(new Error('offline')),
    )
    fireEvent.keyDown(active(), { key: 's', ctrlKey: true })
    type('two')
    await waitFor(() => expect(saveState()).toBe('failed'))
    type('three')
    await doc.respond()
    type('four')
    await doc.arrive()
    await doc.settle()
    await saveAgain(doc)
    expect(doc.saved()[0]?.text).toEqual(['Hello', 'onetwothreefour', 'tail'])
  })

  it('keeps typing in the cell of a new table through its first save', async () => {
    const doc = await openDocument(['Hello', 'tail'])
    clickParagraph('para-000001', 5)
    fireEvent.click(command('Insert table'))
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Insert',
      }),
    )
    await focusReturned()
    const cell = document
      .querySelector('td [data-paragraph-id]')
      ?.getAttribute('data-paragraph-id')
    clickParagraph(cell ?? '', 0)
    type('cell')
    await doc.respond()
    type('one')
    await doc.arrive()
    type('two')
    await doc.settle()
    expect(active().closest('td')).not.toBeNull()
    await saveAgain(doc)
    expect(doc.saved()[0]?.text.filter(Boolean)).toEqual([
      'Hello',
      'cellonetwo',
      'tail',
    ])
  })

  it('keeps a comment being written, and anchors it to the stored paragraph', async () => {
    const createComment = vi.fn()
    const doc = await openDocument(['Hello', 'tail'], { createComment })
    clickParagraph('para-000001', 5)
    type(' abc')
    await doc.respond()
    openRibbonTab('Review')
    fireEvent.click(screen.getByRole('button', { name: /^Comments/ }))
    const comment = screen.getByLabelText('New comment')
    comment.focus()
    fireEvent.change(comment, { target: { value: 'Check' } })
    await doc.arrive()
    await doc.settle()
    expect(document.activeElement === comment).toBe(true)
    fireEvent.change(comment, { target: { value: 'Check this' } })
    const form = comment.closest('form')
    if (!form) throw new Error('comment form missing')
    fireEvent.submit(form)
    await waitFor(() => expect(createComment).toHaveBeenCalledTimes(1))
    expect(createComment.mock.calls[0]?.[0]).toMatchObject({
      body: 'Check this',
      anchor: { paragraphId: expect.stringMatching(/^para-w14-/) },
    })
  })
  it('stores text composed in a new paragraph while its first save arrives', async () => {
    const doc = await openDocument(['Hello', 'tail'])
    clickParagraph('para-000001', 5)
    fireEvent.keyDown(active(), { key: 'Enter' })
    type('one')
    await doc.respond()
    const box = active()
    fireEvent.compositionStart(box)
    fireEvent.change(box, { target: { value: 'oneに' } })
    await doc.arrive()
    expect(document.activeElement === box).toBe(true)
    fireEvent.change(box, { target: { value: 'oneにほ' } })
    fireEvent.compositionEnd(box, { data: 'にほ' })
    await doc.settle()
    type('!')
    await saveAgain(doc)
    expect(doc.saved()[0]?.text).toEqual(['Hello', 'oneにほ!', 'tail'])
  })
  it('keeps words typed into a new paragraph that was empty when saved', async () => {
    const doc = await openDocument(['Hello', 'tail'])
    clickParagraph('para-000001', 5)
    fireEvent.keyDown(active(), { key: 'Enter' })
    await doc.respond()
    type('one')
    await doc.arrive()
    type('two')
    await doc.settle()
    expect(shown()).toEqual(['Hello', 'onetwo', 'tail'])
    expect(saveState()).toBe('unsaved')
  })

  it('offers a reload after a save without lineage only once the saved version is here', async () => {
    const doc = await openDocument(['Hello'])
    const save = doc.server.editAsync.getMockImplementation()
    if (!save) throw new Error('the document server has no save')
    doc.server.editAsync.mockImplementation(async (input) => {
      const saved = await save(input)
      Reflect.deleteProperty(saved, 'lineage')
      return saved
    })
    clickParagraph('para-000001', 5)
    type(' abc')
    await doc.respond()
    expect(saveState()).not.toBe('blocked')
    await doc.arrive()
    await doc.settle()
    await waitFor(() => expect(saveState()).toBe('blocked'))
    expect(shown()).toEqual(['Hello abc'])
  })

  it('saves words typed in a new paragraph that was first saved empty', async () => {
    const doc = await openDocument(['Hello', 'tail'])
    clickParagraph('para-000001', 5)
    fireEvent.keyDown(active(), { key: 'Enter' })
    await saveAgain(doc)
    await doc.settle()
    type('added')
    await saveAgain(doc)
    expect(doc.saved()[0]?.text).toEqual(['Hello', 'added', 'tail'])
  })

  it('saves a paragraph edited and then joined to the one before without asking for a reload', async () => {
    const doc = await openDocument(['Hello', 'tail', 'end'])
    clickParagraph('para-000002', 4)
    type(' abc')
    moveTo(0)
    fireEvent.keyDown(active(), { key: 'Backspace' })
    await waitFor(() => expect(active().value).toBe('Hellotail abc'))
    await doc.respond()
    type('one')
    await doc.arrive()
    type('two')
    await doc.settle()
    await saveAgain(doc)
    expect(doc.saved()[0]?.text).toEqual(['Helloonetwotail abc', 'end'])
  })

  it.each(['during', 'after'])(
    'undoes a join %s its save without losing words typed before it',
    async (moment) => {
      const doc = await openDocument(['Hello', 'tail', 'end'])
      clickParagraph('para-000002', 4)
      type(' abc')
      moveTo(0)
      fireEvent.keyDown(active(), { key: 'Backspace' })
      await waitFor(() => expect(active().value).toBe('Hellotail abc'))
      await doc.respond()
      if (moment === 'during') fireEvent.click(command('Undo'))
      await doc.arrive()
      await doc.settle()
      if (moment === 'after') fireEvent.click(command('Undo'))
      expect(shown()).toEqual(['Hello', 'tail abc', 'end'])
      await saveAgain(doc)
      expect(doc.saved()[0]?.text).toEqual(['Hello', 'tail abc', 'end'])
    },
  )

  it('saves new words in one part of a paragraph whose other parts are unchanged while changes are tracked', async () => {
    const doc = await openDocument(['Hello', 'tail'])
    setTrackChanges(true)
    clickParagraph('para-000001', 2)
    type('!')
    await saveAgain(doc)
    await doc.settle()
    moveTo(6)
    type('one')
    await saveAgain(doc)
    expect(shown()).toEqual(['He!lloone', 'tail'])
  })

  const joinToPrevious = async (id: string, joined: string) => {
    clickParagraph(id, 0)
    moveTo(0)
    fireEvent.keyDown(active(), { key: 'Backspace' })
    await waitFor(() => expect(active().value).toBe(joined))
  }

  it.each(['during', 'after'])(
    'undoes the second of two joins %s their save with every word kept',
    async (moment) => {
      const doc = await openDocument(['Hello', 'tail', 'end', 'z'])
      await joinToPrevious('para-000003', 'tailend')
      await joinToPrevious('para-000002', 'Hellotailend')
      await doc.respond()
      if (moment === 'during') fireEvent.click(command('Undo'))
      await doc.arrive()
      await doc.settle()
      if (moment === 'after') fireEvent.click(command('Undo'))
      expect(shown()).toEqual(['Hello', 'tailend', 'z'])
      await saveAgain(doc)
      expect(doc.saved()[0]?.text).toEqual(['Hello', 'tailend', 'z'])
    },
  )

  it('joins again during a save without painting other words over the joined ones', async () => {
    const doc = await openDocument(['Hello', 'tail', 'end', 'z'])
    clickParagraph('para-000003', 2)
    type('B2')
    await joinToPrevious('para-000003', 'tailenB2d')
    await doc.respond()
    await joinToPrevious('para-000002', 'HellotailenB2d')
    clickParagraph('para-000004', 1)
    type('D4')
    await doc.arrive()
    await doc.settle()
    expect(shown()).toEqual(['HellotailenB2d', 'zD4'])
    await saveAgain(doc)
    expect(doc.saved()[0]?.text).toEqual(['HellotailenB2d', 'zD4'])
  })

  it('keeps words joined after two undos during a save', async () => {
    const doc = await openDocument(['Hello', 'tail', 'end', 'z'])
    clickParagraph('para-000002', 0)
    type('A1')
    await doc.respond()
    await joinToPrevious('para-000002', 'HelloA1tail')
    await joinToPrevious('para-000003', 'HelloA1tailend')
    fireEvent.click(command('Undo'))
    await doc.arrive()
    await doc.settle()
    await doc.respond()
    fireEvent.click(command('Undo'))
    fireEvent.click(command('Undo'))
    const end = [...document.querySelectorAll('[data-paragraph-id]')][2]
    await joinToPrevious(
      end?.getAttribute('data-paragraph-id') ?? '',
      'tailend',
    )
    await doc.arrive()
    await doc.settle()
    expect(shown()).toEqual(['Hello', 'tailend', 'z'])
    await saveAgain(doc)
    expect(doc.saved()[0]?.text).toEqual(['Hello', 'tailend', 'z'])
  })
})
