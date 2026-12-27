import { useEffect, useRef } from 'react'
import { insertPlainText, type LocalInsert } from '../../document-edits'
import { textDiff } from '../../document-model-text'
import type { ParagraphWordEdit } from './model-paragraph'
import type { CaretPlacement } from './caret-lineage'
import {
  clearVerticalColumn,
  type VerticalCaretColumn,
} from './paragraph-arrow'
import { revealTypingLine } from './paragraph-editor'
import { DEFAULT_TAB_STOP_PX } from '../../document-page-tabs'

export function PendingInsert({
  insert,
  tracked = false,
  selected,
  verticalCaret,
  onSelect,
  onPasteText,
  onWordEdit,
  restoreCaret,
}: {
  insert: LocalInsert
  tracked?: boolean
  selected: boolean
  verticalCaret?: VerticalCaretColumn
  onSelect: (offset?: number) => void
  onPasteText?: (
    paragraphId: string,
    text: string,
    from: number,
    to: number,
  ) => void
  onWordEdit?: (edit: ParagraphWordEdit) => void
  restoreCaret?: CaretPlacement | null
}) {
  const field = useRef<HTMLTextAreaElement>(null)
  const programmaticFocus = useRef(false)
  const clearColumn = () => clearVerticalColumn(verticalCaret)
  const text = insertPlainText(insert)
  const edit = (type: ParagraphWordEdit['type'], offset: number) =>
    onWordEdit?.({ type, paragraphId: insert.clientId, offset })
  const replace = (from: number, to: number, inserted: string) =>
    onWordEdit?.({
      type: 'replace',
      paragraphId: insert.clientId,
      offset: from,
      from,
      to,
      insert: inserted,
    })
  const restore =
    restoreCaret?.paragraphId === insert.clientId
      ? restoreCaret.offset
      : undefined
  useEffect(() => {
    if (!selected) return
    const node = field.current
    if (!node || node.dataset['composing'] !== undefined) return
    if (!restoreCaret?.unfocused) {
      programmaticFocus.current = true
      node.focus({ preventScroll: true })
      programmaticFocus.current = false
    }
    if (restore != null) {
      const offset = Math.min(restore, node.value.length)
      node.setSelectionRange(offset, offset)
    }
    revealTypingLine(node)
  }, [selected, restore])

  return (
    <div
      data-paragraph-id={insert.clientId}
      aria-current={selected ? 'true' : undefined}
      aria-label={tracked ? 'Pending tracked insertion' : 'Pending paragraph'}
      role={tracked ? 'insertion' : undefined}
      data-inline-change={tracked ? `pending:${insert.clientId}` : undefined}
      data-inline-editable={tracked || undefined}
      data-pending-revision={tracked || undefined}
      onClick={() => onSelect(field.current?.selectionStart ?? undefined)}
      className="relative min-h-[1.15em]"
    >
      {tracked && !text ? (
        <span
          data-paragraph-mark
          data-inline-change={`pending:${insert.clientId}:mark`}
          aria-label="Inserted paragraph mark"
          className="pointer-events-none absolute text-[#21613e] underline"
        >
          ¶
        </span>
      ) : null}
      <textarea
        ref={field}
        aria-label="Pending paragraph text"
        value={text}
        rows={1}
        onChange={(event) => {
          clearColumn()
          const { value, selectionStart } = event.target
          const diff = textDiff(text, value, selectionStart)
          replace(diff.from, diff.to, diff.insert)
        }}
        onFocus={() => {
          clearColumn()
          if (programmaticFocus.current) return
          onSelect(field.current?.selectionStart ?? undefined)
        }}
        onPaste={(event) => {
          if (!onPasteText) return
          const data = event.clipboardData?.getData('text/plain') ?? ''
          if (data.length === 0) return
          event.preventDefault()
          clearColumn()
          onPasteText(
            insert.clientId,
            data,
            event.currentTarget.selectionStart,
            event.currentTarget.selectionEnd,
          )
        }}
        onDrop={(event) => {
          if (!onPasteText) return
          const data = event.dataTransfer?.getData('text/plain') ?? ''
          if (data.length === 0) return
          event.preventDefault()
          clearColumn()
          onPasteText(
            insert.clientId,
            data,
            event.currentTarget.selectionStart,
            event.currentTarget.selectionEnd,
          )
        }}
        onCompositionStart={(event) => {
          clearColumn()
          event.currentTarget.dataset['composing'] = ''
        }}
        onCompositionEnd={(event) => {
          clearColumn()
          delete event.currentTarget.dataset['composing']
          onSelect(event.currentTarget.selectionStart)
        }}
        onMouseDown={clearColumn}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return
          clearColumn()
          const start = event.currentTarget.selectionStart
          const end = event.currentTarget.selectionEnd
          if (
            event.key === 'Tab' &&
            !event.currentTarget.closest('[data-table-cell]')
          ) {
            event.preventDefault()
            if (!event.shiftKey) replace(start, end, '\t')
            return
          }
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault()
            edit('split', start)
            return
          }
          if (event.key === 'Backspace' && start === end) {
            event.preventDefault()
            edit('deleteBackward', start)
            return
          }
          if (
            event.key === 'Delete' &&
            start === end &&
            start === text.length
          ) {
            event.preventDefault()
            edit('deleteForward', start)
          }
        }}
        onClick={(event) => {
          clearColumn()
          event.stopPropagation()
          onSelect(field.current?.selectionStart ?? undefined)
        }}
        className={`field-sizing-content caret-black block w-full resize-none overflow-hidden bg-transparent p-0 outline-none print:hidden ${tracked ? 'text-[#21613e] underline' : 'text-inherit'}`}
        style={{
          lineHeight: '1.15',
          minHeight: '1.15em',
          tabSize: DEFAULT_TAB_STOP_PX,
        }}
      />

      <div
        data-pending-insert-print
        aria-hidden="true"
        className={`hidden min-w-0 whitespace-pre-wrap print:block ${tracked ? 'text-[#21613e] underline' : ''}`}
        style={{
          lineHeight: '1.15',
          minHeight: '1.15em',
        }}
      >
        {text.length > 0 ? text : '\u00a0'}
      </div>
    </div>
  )
}
