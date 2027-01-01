import '@obiter/test-dom'
import { expect, it } from 'bun:test'
import { fireEvent, screen, within } from '@testing-library/react'
import { readPendingCitation } from '../../pending-citation'
import { setTrackChanges } from './editor-test-commands'
import {
  mountWorkspace,
  multiParagraphModel,
  paragraph,
} from './docx-workspace-harness'
import { clickParagraph } from './paragraph-selection-harness'

const CITATION = 'Wood v Capita Insurance Services Ltd [2017] UKSC 24'
const TEXT = 'Order 60,000'

function citationBar() {
  return screen.queryByRole('form', { name: 'Pending citation' })
}

function insertButton() {
  const bar = citationBar()
  if (!bar) throw new Error('the citation bar is not on screen')
  return within(bar).getByRole('button', { name: 'Insert' })
}

function orderDocument() {
  mountWorkspace({
    models: { doc_1: multiParagraphModel([paragraph('p1', TEXT)]) },
    pendingCitation: CITATION,
  })
}

it('inserts the pending citation as a tracked insertion when tracking is on', () => {
  orderDocument()
  setTrackChanges(true)
  clickParagraph('p1', TEXT.length)
  fireEvent.click(insertButton())

  const inserted = [
    ...document.querySelectorAll('[data-inline-change][role="insertion"]'),
  ].map((node) => node.textContent?.trim())
  expect(inserted).toContain(CITATION)
  expect(readPendingCitation('doc_1')).toBeNull()
})
