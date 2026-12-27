import { useState } from 'react'
import type { DocumentModelWire } from '@obiter/contracts'
import type { DocumentSelection } from '../../document-selection'
import { blockText, type EditorState } from '../../document-word-edits'

export type CaretPlacement = {
  paragraphId: string
  offset: number
  unfocused?: boolean
}

export type CaretCarry = {
  paragraphIds: ReadonlyMap<string, string>
  caret: ReturnType<typeof caretOnScreen>
}

export function caretOnScreen(model: DocumentModelWire, state: EditorState) {
  const field = document.querySelector<HTMLTextAreaElement>(
    '[data-paragraph-id][aria-current="true"] textarea',
  )
  const paragraph = field?.closest<HTMLElement>('[data-paragraph-id]')
  const paragraphId = paragraph?.dataset['paragraphId']
  if (!field || !paragraphId) return null
  const from = Number(paragraph.dataset['paragraphFrom'] ?? 0)
  const plain = blockText(model, state, paragraphId).startsWith(
    field.value,
    from,
  )
  return {
    offset:
      plain && field.selectionStart === field.selectionEnd
        ? from + field.selectionEnd
        : undefined,
    unfocused: field !== document.activeElement,
    composing: field.dataset['composing'] !== undefined,
  }
}

export function useCaretLineageRemap({
  carry,
  setSelectedParagraphId,
  setRestoreCaret,
  setSelection,
}: {
  carry: CaretCarry | null
  setSelectedParagraphId: (
    update: (current: string | null) => string | null,
  ) => void
  setRestoreCaret: (
    update: (current: CaretPlacement | null) => CaretPlacement | null,
  ) => void
  setSelection: (
    update: (current: DocumentSelection | null) => DocumentSelection | null,
  ) => void
}) {
  const [carried, setCarried] = useState(carry)
  if (carry === carried) return
  setCarried(carry)
  if (!carry) return
  const { caret } = carry
  const remap = (id: string) => carry.paragraphIds.get(id) ?? id
  setSelectedParagraphId((current) => current && remap(current))
  setRestoreCaret(
    (current) =>
      current && {
        paragraphId: remap(current.paragraphId),
        offset: caret?.offset ?? current.offset,
        unfocused: caret?.unfocused ?? true,
      },
  )
  setSelection(
    (current) =>
      current && {
        anchor: {
          ...current.anchor,
          paragraphId: remap(current.anchor.paragraphId),
        },
        focus: {
          ...current.focus,
          paragraphId: remap(current.focus.paragraphId),
        },
      },
  )
}
