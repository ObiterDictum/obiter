import { describe, expect, it } from 'bun:test'
import {
  applyDocumentEdits,
  createSyntheticDocx,
  parseDocx,
  serialiseDocx,
} from '@scribo/ooxml'
import type {
  DocumentChangeWire,
  DocumentComment,
  DocumentImportedCommentThread,
} from '@obiter/contracts'
import {
  buildCommentRow,
  reviewCommentMarks,
  scriboReviewRows,
} from './scribo-review-model'

const comment: DocumentComment = {
  id: 'comment-1',
  documentId: 'doc',
  anchorVersionId: 'v1',
  anchor: { paragraphId: 'p1', startOffset: 2, endOffset: 9 },
  body: 'Check this wording',
  author: { id: 'user', name: 'Alex Example' },
  resolvedAt: null,
  resolvedBy: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  replies: [],
  anchorResolved: true,
}

const imported: DocumentImportedCommentThread = {
  id: 'comment-2',
  ooxmlId: 4,
  author: 'Sam Example',
  createdAt: '2026-01-02T00:00:00Z',
  body: 'Imported note',
  bodyTruncated: false,
  paraId: 'p1',
  anchor: { paragraphId: 'p1', startOffset: 0, endOffset: 4 },
  resolved: true,
  parentId: null,
  replies: [],
}

async function modelFrom(texts: string[]) {
  const document = await parseDocx(
    await createSyntheticDocx(
      texts.map((text, index) => ({
        text,
        paraId: `0000000${String(index + 1)}`,
      })),
    ),
  )
  return (await parseDocx(await serialiseDocx(document))).model
}

async function replaceRun(
  source: Uint8Array,
  edit: {
    author: string
    date: string
    from: string
    to: string
  },
) {
  const document = await parseDocx(source)
  const runs = document.model.stories[0]?.paragraphs[0]?.runs ?? []
  const run = runs.find((item) => item.text === edit.from)
  if (!run) throw new Error('Missing run for edit')
  applyDocumentEdits(
    document,
    [{ type: 'replace_run_text', runId: run.id, text: edit.to }],
    { author: edit.author, date: edit.date },
  )
  return serialiseDocx(document)
}

describe('reviewCommentMarks', () => {
  it('maps open and imported product comments into document comment marks', () => {
    const marks = reviewCommentMarks([comment], [imported])
    expect(marks).toEqual([
      {
        id: 'comment-1',
        ooxmlId: null,
        author: 'Alex Example',
        createdAt: '2026-01-01T00:00:00Z',
        body: 'Check this wording',
        bodyTruncated: false,
        paraId: 'p1',
        anchor: { paragraphId: 'p1', startOffset: 2, endOffset: 9 },
        resolved: false,
        parentId: null,
      },
      {
        id: 'comment-2',
        ooxmlId: 4,
        author: 'Sam Example',
        createdAt: '2026-01-02T00:00:00Z',
        body: 'Imported note',
        bodyTruncated: false,
        paraId: 'p1',
        anchor: { paragraphId: 'p1', startOffset: 0, endOffset: 4 },
        resolved: true,
        parentId: null,
      },
    ])
  })

  it('does not highlight a comment whose anchor words are gone', () => {
    const marks = reviewCommentMarks(
      [{ ...comment, anchorResolved: false }],
      [{ ...imported, anchor: null }],
    )
    expect(marks).toEqual([])
  })
})

describe('comment rows', () => {
  it('says when a comment anchor no longer resolves and removes its quote', () => {
    const lost = buildCommentRow(
      { imported: false, comment: { ...comment, anchorResolved: false } },
      '',
      [0, 0, 0],
      true,
    )
    expect(lost.lostAnchor).toBe(true)
    expect(lost.anchor).toBeNull()
    expect(lost.quote).toBe('')
  })
})

describe('change rows', () => {
  it('marks only the card owner changes and shows another author as secondary', async () => {
    const initial =
      '1. The Client shall pay within 30 days of receipt of invoice.'
    const original = await createSyntheticDocx([
      { text: initial, paraId: '00000001' },
    ])
    const alice = await replaceRun(original, {
      author: 'Alice',
      date: '2026-01-01T00:00:00.000Z',
      from: initial,
      to: initial.replace('30', '60'),
    })
    const bob = await replaceRun(alice, {
      author: 'Bob',
      date: '2026-01-02T00:00:00.000Z',
      from: ' days of receipt of invoice.',
      to: ' days of receipt of demand.',
    })
    const model = (await parseDocx(bob)).model
    const rows = scriboReviewRows({
      model,
      changes: model.changes,
      comments: [],
      importedComments: [],
    })
    const aliceRow = rows.find(
      (row) => row.kind === 'change' && row.author === 'Alice',
    )
    const bobRow = rows.find(
      (row) => row.kind === 'change' && row.author === 'Bob',
    )
    if (
      !aliceRow ||
      aliceRow.kind !== 'change' ||
      !bobRow ||
      bobRow.kind !== 'change'
    )
      throw new Error('Missing author rows')
    const marked = (row: typeof aliceRow) =>
      row.segments
        .filter(
          (segment) => segment.kind === 'deleted' || segment.kind === 'added',
        )
        .map((segment) => segment.text)
    expect(marked(aliceRow)).toEqual(['30', '60'])
    expect(marked(bobRow)).toEqual(['invoice.', 'demand.'])
    expect(aliceRow.segments.some((segment) => segment.kind === 'other')).toBe(
      true,
    )
    expect(bobRow.segments.some((segment) => segment.kind === 'other')).toBe(
      true,
    )
    expect(aliceRow.short.map((segment) => segment.text).join('')).toBe('3060')
  })

  it('names formatting and groups a deleted paragraph with its paragraph mark', async () => {
    const document = await parseDocx(
      await createSyntheticDocx([
        { text: '1. Whole clause.', paraId: '00000001' },
        { text: '2. Kept.', paraId: '00000002' },
      ]),
    )
    const paragraphId = document.model.stories[0]?.paragraphs[0]?.id ?? ''
    applyDocumentEdits(document, [{ type: 'delete_paragraph', paragraphId }], {
      author: 'Alice',
      date: '2026-01-01T00:00:00.000Z',
    })
    const deletedModel = (await parseDocx(await serialiseDocx(document))).model
    const deletedRows = scriboReviewRows({
      model: deletedModel,
      changes: deletedModel.changes,
      comments: [],
      importedComments: [],
    })
    expect(deletedRows).toHaveLength(1)
    expect(deletedRows[0]).toMatchObject({
      kind: 'change',
      label: 'Deleted paragraph in clause 1',
    })
    if (deletedRows[0]?.kind !== 'change') throw new Error('Missing row')
    expect(
      deletedRows[0].segments
        .filter(
          (segment) => segment.kind !== 'same' && segment.kind !== 'other',
        )
        .map((segment) => segment.text)
        .join(''),
    ).toContain('Whole clause.')
    expect(
      deletedRows[0].segments.some((segment) => segment.text.includes('¶')),
    ).toBe(true)

    const base = await modelFrom(['1. Alpha.'])
    const paragraph = base.stories[0]?.paragraphs[0]
    const runId = paragraph?.runs[0]?.id ?? ''
    const formatting: DocumentChangeWire = {
      id: 'format-1',
      kind: 'property',
      elementName: 'rPrChange',
      scope: 'run',
      storyPartName: 'word/document.xml',
      paragraphId: paragraph?.id,
      runId,
      inlinePosition: null,
      text: '',
      author: 'Bob',
      date: '2026-01-02T00:00:00.000Z',
    }
    const rows = scriboReviewRows({
      model: { ...base, changes: [formatting] },
      changes: [formatting],
      comments: [],
      importedComments: [],
    })
    expect(rows[0]).toMatchObject({
      kind: 'change',
      label: 'Character formatting in clause 1',
    })
    if (rows[0]?.kind !== 'change') throw new Error('Missing row')
    expect(rows[0].short).toEqual([
      { kind: 'same', text: 'Character formatting' },
    ])
    expect(
      rows[0].segments.some(
        (segment) => segment.kind === 'deleted' || segment.kind === 'added',
      ),
    ).toBe(false)
  })

  it('clips a long insertion in the compact form while keeping the full sentence', async () => {
    const base = await modelFrom(['1. The Supplier shall keep records.'])
    const paragraph = base.stories[0]?.paragraphs[0]
    const longWord =
      'and shall deliver a written compliance report within five Business Days of each calendar quarter and shall keep a complete audit trail of every report for inspection by the Client'
    const longChange: DocumentChangeWire = {
      id: 'long-add',
      kind: 'insert',
      elementName: 'ins',
      storyPartName: 'word/document.xml',
      paragraphId: paragraph?.id,
      inlinePosition: { beforeRunId: null },
      text: longWord,
      author: 'Sam Example',
      date: '2026-01-02T00:00:00.000Z',
    }
    const rows = scriboReviewRows({
      model: { ...base, changes: [longChange] },
      changes: [longChange],
      comments: [],
      importedComments: [],
    })
    if (rows[0]?.kind !== 'change') throw new Error('Missing row')
    expect(rows[0].short.map((segment) => segment.text).join('')).toHaveLength(
      121,
    )
    expect(rows[0].short.at(-1)?.text.endsWith('…')).toBe(true)
    expect(rows[0].segments.map((segment) => segment.text).join('')).toContain(
      longWord,
    )
  })

  it('orders a change at the end of a paragraph after one earlier in it', async () => {
    const base = await modelFrom(['1. Pay within 30 days.'])
    const paragraph = base.stories[0]?.paragraphs[0]
    const runId = paragraph?.runs[0]?.id ?? ''
    const earlier: DocumentChangeWire = {
      id: 'earlier',
      kind: 'insert',
      elementName: 'ins',
      storyPartName: 'word/document.xml',
      paragraphId: paragraph?.id,
      inlinePosition: { beforeRunId: runId },
      text: 'early',
      author: 'Alice',
      date: '2026-01-01T00:00:00.000Z',
    }
    const later: DocumentChangeWire = {
      ...earlier,
      id: 'later',
      inlinePosition: { beforeRunId: null },
      text: 'late',
      author: 'Bob',
      date: '2026-01-02T00:00:00.000Z',
    }
    const rows = scriboReviewRows({
      model: { ...base, changes: [later, earlier] },
      changes: [later, earlier],
      comments: [],
      importedComments: [],
    })
    expect(rows.map((row) => row.kind === 'change' && row.author)).toEqual([
      'Alice',
      'Bob',
    ])
  })
})

describe('changes that are not words in a paragraph', () => {
  it('names a numbering change and an added row instead of calling them paragraph marks', async () => {
    const model = await modelFrom(['1. First clause.'])
    const paragraphId = model.stories[0]?.paragraphs[0]?.id
    const added: DocumentChangeWire = {
      id: 'numbering',
      kind: 'insert',
      elementName: 'ins',
      storyPartName: 'word/document.xml',
      inlinePosition: null,
      paragraphId,
      text: '',
    }
    const rows = scriboReviewRows({
      model: {
        ...model,
        changeSubjects: [
          { changeId: 'numbering', subject: 'paragraph-numbering' },
          { changeId: 'row', subject: 'table-row', text: 'Fee schedule' },
        ],
      },
      changes: [added, { ...added, id: 'row', paragraphId: undefined }],
      comments: [],
      importedComments: [],
    })
    expect(
      rows.map((row) =>
        row.kind === 'change' ? [row.label, row.segments] : [],
      ),
    ).toEqual([
      [
        'Paragraph numbering added in clause 1',
        [{ kind: 'same', text: 'Paragraph numbering added' }],
      ],
      ['Table row added', [{ kind: 'added', text: 'Fee schedule' }]],
    ])
  })
})
