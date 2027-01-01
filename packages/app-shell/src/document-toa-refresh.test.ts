import '@obiter/test-dom'
import { describe, expect, it } from 'bun:test'
import type {
  DocumentFieldWire,
  DocumentModelWire,
  DocumentParagraphWire,
  DocumentStoryWire,
} from '@obiter/contracts'
import { decodeXmlReferences } from '@scribo/ooxml'

import { emptyDraftState, planDocumentSave } from './document-save-plan'
import { withStructuralDrafts } from './document-structure-fold'
import { type StructuralDraft } from './document-structural-drafts'

const FIELD_BEGIN = '<w:fldChar w:fldCharType="begin"/>'
const FIELD_SEPARATE = '<w:fldChar w:fldCharType="separate"/>'
const FIELD_END = '<w:fldChar w:fldCharType="end"/>'
const TOA_INSTR =
  '<w:instrText xml:space="preserve"> TOA \\h \\c "1" </w:instrText>'

function paragraph(
  id: string,
  text = 'text',
  styleId?: string,
): DocumentParagraphWire {
  return {
    id,
    ...(styleId ? { styleId } : {}),
    runs: text ? [{ id: `${id}-r`, text, preservedXmlFragments: [] }] : [],
    preservedXmlFragments: [],
  }
}

function fieldRun(id: string, fragments: string[]) {
  return { id, text: '', preservedXmlFragments: fragments }
}

function fieldHead(id: string): DocumentParagraphWire {
  return {
    id,
    sourceParaId: id,
    styleId: 'TOAHeading',
    runs: [
      fieldRun(`${id}-r1`, [FIELD_BEGIN]),
      fieldRun(`${id}-r2`, [TOA_INSTR]),
      fieldRun(`${id}-r3`, [FIELD_SEPARATE]),
      { id: `${id}-r4`, text: 'Table of Cases', preservedXmlFragments: [] },
    ],
    preservedXmlFragments: ['<w:pPr><w:pStyle w:val="TOAHeading"/></w:pPr>'],
  }
}

function fieldEntry(id: string, citation: string): DocumentParagraphWire {
  return {
    id,
    sourceParaId: id,
    styleId: 'TableofAuthorities',
    runs: [
      { id: `${id}-r1`, text: citation, preservedXmlFragments: [] },
      fieldRun(`${id}-r2`, ['<w:tab/>']),
      fieldRun(`${id}-r3`, [FIELD_BEGIN]),
      fieldRun(`${id}-r4`, [
        `<w:instrText xml:space="preserve"> PAGEREF _ToA1 </w:instrText>`,
      ]),
      fieldRun(`${id}-r5`, [FIELD_END]),
    ],
    preservedXmlFragments: [],
  }
}

function fieldTail(id: string, text: string): DocumentParagraphWire {
  return {
    id,
    sourceParaId: id,
    runs: [
      fieldRun(`${id}-r1`, [FIELD_END]),
      { id: `${id}-r2`, text, preservedXmlFragments: [] },
    ],
    preservedXmlFragments: [],
  }
}

function refreshDraft(id: string, paragraphId: string): StructuralDraft {
  return { id, kind: 'table-of-authorities-refresh', paragraphId }
}

function model(
  paragraphs: DocumentParagraphWire[],
  fields?: DocumentFieldWire[],
): DocumentModelWire {
  return {
    version: 1,
    stories: [bodyStory(paragraphs, fields)],
    styles: [],
    numbering: [],
    relationships: [],
    preservedXmlFragments: [],
    changes: [],
    comments: [],
    trackRevisions: false,
    markings: {
      documentKind: null,
      draft: false,
      privileged: false,
      withoutPrejudice: false,
    },
  }
}

function storyFields(paragraphs: DocumentParagraphWire[]): DocumentFieldWire[] {
  const TOKEN =
    /<w:fldChar w:fldCharType="(begin|separate|end)"\/>|<w:instrText[^>]*>([\s\S]*?)<\/w:instrText>/gu
  type Open = {
    headId: string
    boundaryIds: string[]
    instruction: string[]
    separated: boolean
  }
  const fields: DocumentFieldWire[] = []
  const stack: Open[] = []
  const index = new Map(paragraphs.map((wire, i) => [wire.id, i]))
  for (const wire of paragraphs) {
    const xml = wire.runs.flatMap((run) => run.preservedXmlFragments).join('')
    for (const match of xml.matchAll(TOKEN)) {
      const type = match[1]
      const open = stack[stack.length - 1]
      if (type === 'begin') {
        stack.push({
          headId: wire.id,
          boundaryIds: [wire.id],
          instruction: [],
          separated: false,
        })
      } else if (type === 'separate') {
        if (open) {
          open.separated = true
          if (!open.boundaryIds.includes(wire.id)) {
            open.boundaryIds.push(wire.id)
          }
        }
      } else if (type === 'end') {
        if (!open) continue
        stack.pop()
        if (!open.boundaryIds.includes(wire.id)) {
          open.boundaryIds.push(wire.id)
        }
        const paragraphIds = paragraphs
          .slice(index.get(open.headId), (index.get(wire.id) ?? 0) + 1)
          .map((covered) => covered.id)
        fields.push({
          headId: open.headId,
          tailId: wire.id,
          closed: true,
          boundaryIds: open.boundaryIds,
          paragraphIds,
          resultIds: paragraphIds.filter((id) => id !== wire.id),
          instruction: open.instruction.join(''),
          rangeReplaceable: open.headId !== wire.id,
          boundariesAnchored: true,
        })
      } else if (open && !open.separated && match[2] !== undefined) {
        open.instruction.push(decodeXmlReferences(match[2]))
      }
    }
  }
  return fields
}

function bodyStory(
  paragraphs: DocumentParagraphWire[],
  fields?: DocumentFieldWire[],
): DocumentStoryWire {
  return {
    partName: 'word/document.xml',
    kind: 'document',
    paragraphs,
    preservedXmlFragments: [],
    fields: fields ?? storyFields(paragraphs),
    unanchoredFieldParagraphIds: [],
  }
}

describe('table-of-authorities refresh partition', () => {
  const storedField = () => [
    paragraph('c1', 'Cited [2020] UKSC 1.'),
    fieldHead('head'),
    fieldEntry('e1', '[2020] UKSC 1'),
    fieldTail('tail', 'rest'),
    paragraph('after'),
  ]

  it('blocks a refresh when typed text sits inside the covered range', () => {
    const plan = planDocumentSave(model(storedField()), {
      ...emptyDraftState(),
      drafts: { 'e1-r1': 'retyped' },
      structures: [refreshDraft('s1', 'head')],
    })
    expect(plan.blocked.map((item) => item.slot.kind)).toEqual(['structure'])
    expect(plan.blocked[0]?.reason).toContain('Pending edits')
    expect(plan.operations).toEqual([
      { type: 'replace_run_text', runId: 'e1-r1', text: 'retyped' },
    ])
  })

  it('blocks a structure anchored inside a kept refresh range', () => {
    const plan = planDocumentSave(model(storedField()), {
      ...emptyDraftState(),
      structures: [
        refreshDraft('s1', 'head'),
        {
          id: 's2',
          kind: 'image',
          paragraphId: 'e1',
          offset: 0,
          contentType: 'image/png',
          dataBase64: 'aGk=',
          widthPx: 1,
          heightPx: 1,
          name: 'dot',
        },
      ],
    })
    expect(plan.blocked.map((item) => item.slot)).toEqual([
      expect.objectContaining({ id: 's2' }),
    ])
    expect(plan.blocked[0]?.reason).toContain('already queued to update')
    expect(plan.operations).toEqual([
      { type: 'update_table_of_authorities', paragraphId: 'head' },
    ])
  })

  it('blocks a lone tail deletion that would split the field', () => {
    const plan = planDocumentSave(model(storedField()), {
      ...emptyDraftState(),
      deletedParagraphIds: ['tail'],
      structures: [refreshDraft('s1', 'head')],
    })
    expect(plan.blocked.map((item) => item.slot.kind)).toEqual(['delete'])
    expect(plan.blocked[0]?.reason).toContain('only be removed as a whole')
    expect(plan.operations).toEqual([
      { type: 'update_table_of_authorities', paragraphId: 'head' },
    ])
  })

  it('blocks appended text that would drop a runless boundary paragraph', () => {
    const paragraphs = [
      paragraph('p0', 'Keep.'),
      { id: 'head', runs: [], preservedXmlFragments: [] },
      fieldEntry('e1', '[2020] UKSC 1'),
      fieldTail('tail', 'rest'),
      paragraph('after', 'After.'),
    ]
    const fields: DocumentFieldWire[] = [
      {
        headId: 'head',
        tailId: 'tail',
        closed: true,
        boundaryIds: ['head', 'tail'],
        paragraphIds: ['head', 'e1', 'tail'],
        resultIds: ['head', 'e1'],
        instruction: ' TOA \\h \\c "1" ',
        rangeReplaceable: true,
        boundariesAnchored: true,
      },
    ]
    const plan = planDocumentSave(model(paragraphs, fields), {
      ...emptyDraftState(),
      extraRuns: {
        head: [{ id: 'head-x', text: 'typed', preservedXmlFragments: [] }],
      },
    })
    expect(plan.blocked.map((item) => item.slot.kind)).toEqual(['extra-runs'])
    expect(plan.blocked[0]?.reason).toContain('only be removed as a whole')
    expect(
      plan.operations.some(
        (op) => op.type === 'delete_paragraph' && op.paragraphId === 'head',
      ),
    ).toBe(false)
  })
})

describe('table-of-authorities refresh fold', () => {
  it('leaves a foreign-shaped field unfolded', () => {
    const paragraphs = [
      paragraph('c1', 'Cited [2020] UKSC 1.'),
      fieldHead('head'),
      fieldEntry('e1', '[2020] UKSC 1'),
      fieldTail('tail', 'rest'),
    ]
    const foreign = storyFields(paragraphs).map((field) =>
      field.headId === 'head' ? { ...field, rangeReplaceable: false } : field,
    )
    const stored = model(paragraphs, foreign)
    const painted = withStructuralDrafts(stored, [refreshDraft('s1', 'head')])
    const ids = painted.stories[0]?.paragraphs.map((item) => item.id) ?? []
    expect(ids).toEqual(['c1', 'head', 'e1', 'tail'])
  })
})
