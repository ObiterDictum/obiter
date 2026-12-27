import type { ComponentProps, CSSProperties } from 'react'
import type { DocumentParagraphWire } from '@obiter/contracts'
import type { ParagraphFace } from '../../document-page-style'
import { textDiff } from '../../document-model-text'
import type { ModelParagraph } from './model-paragraph-memo'
import { ParagraphEditor } from './paragraph-editor'
import { DEFAULT_TAB_STOP_PX } from '../../document-page-tabs'

export type ParagraphWordEdit = {
  type: 'replace' | 'deleteBackward' | 'deleteForward' | 'split' | 'lineBreak'
  paragraphId: string
  offset: number
  from?: number
  to?: number
  insert?: string
}

export function ModelParagraphEditor({
  paragraph,
  projection,
  trackedDescription,
  effective,
  fullText,
  start,
  end,
  sliceText,
  face,
  faceCss,
  onBodyEdge,
  editorHeight,
  linePx,
  selected,
  restoreCaret,
  unfocused,
  lines,
  previous,
  next,
  previousCell,
  nextCell,
  onMoveCell,
  verticalCaret,
  selection,
  onFocusParagraph,
  onMoveCaret,
  onTextSelection,
  onSelect,
  onWordEdit,
}: Pick<
  ComponentProps<typeof ParagraphEditor>,
  | 'projection'
  | 'trackedDescription'
  | 'selected'
  | 'restoreCaret'
  | 'unfocused'
  | 'lines'
  | 'previous'
  | 'next'
  | 'previousCell'
  | 'nextCell'
  | 'onMoveCell'
  | 'verticalCaret'
  | 'selection'
  | 'onFocusParagraph'
  | 'onMoveCaret'
  | 'onTextSelection'
  | 'onSelect'
> &
  Pick<ComponentProps<typeof ModelParagraph>, 'onWordEdit'> & {
    paragraph: DocumentParagraphWire
    effective: DocumentParagraphWire
    fullText: string
    start: number
    end: number
    sliceText: string
    face: ParagraphFace
    faceCss: CSSProperties
    onBodyEdge: boolean
    editorHeight: number
    linePx: number
  }) {
  const edit = (type: ParagraphWordEdit['type'], offset: number) =>
    onWordEdit?.({ type, paragraphId: paragraph.id, offset: start + offset })
  const replace = (from: number, to: number, insert: string) =>
    onWordEdit?.({
      type: 'replace',
      paragraphId: paragraph.id,
      offset: start + from,
      from: start + from,
      to: start + to,
      insert,
    })
  return (
    <ParagraphEditor
      paragraphId={paragraph.id}
      text={sliceText}
      projection={projection}
      trackedDescription={trackedDescription}
      selected={selected}
      restoreCaret={restoreCaret}
      unfocused={unfocused}
      lines={lines}
      previous={previous}
      next={next}
      previousCell={previousCell}
      nextCell={nextCell}
      onMoveCell={onMoveCell}
      verticalCaret={verticalCaret}
      selection={selection}
      onFocusParagraph={onFocusParagraph}
      onMoveCaret={onMoveCaret}
      onTextSelection={onTextSelection}
      style={{
        ...faceCss,
        marginTop: 0,
        marginBottom: 0,
        paddingLeft: 0,
        paddingRight: 0,
        textIndent: onBodyEdge ? 0 : faceCss.textIndent,
        height: editorHeight,
        lineHeight: `${linePx}px`,
        whiteSpace: 'pre-wrap',
        tabSize: face.tabStopsPx?.[0] ?? face.tabStopPx ?? DEFAULT_TAB_STOP_PX,
        overflowWrap: 'normal',
        wordBreak: 'normal',
        textAlign: face.align ?? 'left',
        color: 'transparent',
        backgroundColor: 'transparent',
      }}
      onSelect={onSelect}
      onChangeText={(next, caret) => {
        const { from, to, insert } = textDiff(sliceText, next, caret)
        replace(from, to, insert)
      }}
      onBackspace={(offset) => edit('deleteBackward', offset)}
      onDelete={(offset) => edit('deleteForward', offset)}
      onEnter={(offset) => edit('split', offset)}
      onLineBreak={(offset) => edit('lineBreak', offset)}
      onInsertTab={(from, to) => replace(from, to, '\t')}
    />
  )
}
