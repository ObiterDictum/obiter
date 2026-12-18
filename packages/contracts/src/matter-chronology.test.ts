import { describe, expect, it } from 'bun:test'
import {
  createMatterChronologyEventRequestSchema,
  createMatterEntityRequestSchema,
  extractMatterChronologyResponseSchema,
  matterChronologyResponseSchema,
} from './matter-chronology'

describe('matter chronology and dramatis personae contracts', () => {
  it('validates chronology events and entities with source citations and uncertainty flags', () => {
    const parsed = matterChronologyResponseSchema.parse({
      events: [
        {
          id: 'chr_1',
          matterId: 'mtr_1',
          eventDate: '2026-05-12',
          datePrecision: 'exact',
          category: 'correspondence',
          title: 'Termination notice served',
          summary:
            'Acme Holdings served 30 days written notice under clause 14.',
          uncertain: false,
          uncertaintyNote: null,
          sourceDocumentId: 'doc_1',
          sourceVersionId: 'ver_1',
          sourceDocumentName: 'Termination Notice.docx',
          sourceExcerpt: 'On 12 May 2026, Acme Holdings Ltd gave notice.',
          origin: 'extracted',
          createdAt: '2026-06-18T12:00:00Z',
          updatedAt: '2026-06-18T12:00:00Z',
        },
      ],
      entities: [
        {
          id: 'ent_1',
          matterId: 'mtr_1',
          name: 'Sarah Jenkins',
          kind: 'person',
          role: 'Commercial Director (Claimant)',
          notes: 'Signed the supply agreement and termination letter.',
          sourceDocumentId: 'doc_1',
          sourceVersionId: 'ver_1',
          sourceDocumentName: 'Termination Notice.docx',
          sourceExcerpt: 'Signed by Sarah Jenkins, Commercial Director.',
          origin: 'extracted',
          createdAt: '2026-06-18T12:00:00Z',
          updatedAt: '2026-06-18T12:00:00Z',
        },
      ],
    })
    expect(parsed.events).toHaveLength(1)
    expect(parsed.entities).toHaveLength(1)
  })

  it('defaults optional fields on create requests and rejects blank titles or names', () => {
    expect(
      createMatterChronologyEventRequestSchema.parse({
        eventDate: '2026-07-01',
        title: 'Defence due',
      }),
    ).toEqual({
      eventDate: '2026-07-01',
      datePrecision: 'exact',
      category: 'event',
      title: 'Defence due',
      uncertain: false,
    })

    expect(
      createMatterChronologyEventRequestSchema.safeParse({
        eventDate: '2026-07-01',
        title: '   ',
      }).success,
    ).toBe(false)

    expect(
      createMatterEntityRequestSchema.safeParse({
        name: '',
        role: 'Witness',
      }).success,
    ).toBe(false)
  })

  it('validates extraction summary payloads', () => {
    const extracted = extractMatterChronologyResponseSchema.parse({
      addedEvents: 2,
      addedEntities: 3,
      events: [],
      entities: [],
    })
    expect(extracted.addedEvents).toBe(2)
    expect(extracted.addedEntities).toBe(3)
  })
})
