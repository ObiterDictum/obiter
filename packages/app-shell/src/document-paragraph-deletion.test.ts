import { describe, expect, it } from 'bun:test'
import { type DocumentModelWire } from '@obiter/contracts'
import { planParagraphDeletion } from './document-paragraph-deletion'

function model(
  ids: readonly string[],
  fields: DocumentModelWire['stories'][number]['fields'] = [],
  unanchoredFieldParagraphIds: string[] = [],
): DocumentModelWire {
  return {
    version: 1,
    stories: [
      {
        partName: 'word/document.xml',
        kind: 'document',
        paragraphs: ids.map((id) => ({
          id,
          runs: [{ id: `${id}-r`, text: id, preservedXmlFragments: [] }],
          preservedXmlFragments: [],
        })),
        preservedXmlFragments: [],
        fields,
        unanchoredFieldParagraphIds,
      },
    ],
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

const empty = { inserts: [], deletedParagraphIds: [] }

describe('planParagraphDeletion', () => {
  describe('field-boundary deletions', () => {
    const field = {
      headId: 'p2',
      tailId: 'p4',
      closed: true,
      boundaryIds: ['p2', 'p4'],
      paragraphIds: ['p2', 'p3', 'p4'],
      resultIds: ['p2', 'p3'],
      instruction: ' TOA \\h \\c "1" ',
      rangeReplaceable: true,
      boundariesAnchored: true,
    }
    const fieldModel = () => model(['p1', 'p2', 'p3', 'p4', 'p5'], [field])

    it('refuses deleting a paragraph holding only part of the field', () => {
      expect(planParagraphDeletion(fieldModel(), empty, 'p4')).toEqual({
        kind: 'refused',
        reason: 'field-boundary',
      })
      expect(planParagraphDeletion(fieldModel(), empty, 'p2')).toEqual({
        kind: 'refused',
        reason: 'field-boundary',
      })
    })

    it('refuses deleting a paragraph an unanchored boundary hides in', () => {
      const unanchored = model(['p1', 'p2', 'p3'], [], ['p2'])
      expect(planParagraphDeletion(unanchored, empty, 'p2')).toEqual({
        kind: 'refused',
        reason: 'field-boundary',
      })
    })
  })

  describe('a wire without field metadata', () => {
    const legacyModel = (ids: readonly string[]): DocumentModelWire => {
      const legacy = JSON.parse(JSON.stringify(model(ids))) as {
        stories: Record<string, unknown>[]
      }
      for (const story of legacy.stories) {
        delete story.fields
        delete story.unanchoredFieldParagraphIds
      }
      return legacy as DocumentModelWire
    }

    it('refuses removing a stored paragraph with the named reason', () => {
      for (const id of ['p1', 'p2']) {
        expect(
          planParagraphDeletion(legacyModel(['p1', 'p2']), empty, id),
        ).toEqual({ kind: 'refused', reason: 'field-metadata' })
      }
    })
  })
})
