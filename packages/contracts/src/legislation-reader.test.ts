import { describe, expect, it } from 'bun:test'
import { legislationActTextPageSchema } from './legislation-reader'

describe('Act reading contracts', () => {
  const entry = (legislationStatus: string) =>
    legislationActTextPageSchema.parse({
      entries: [
        {
          labelPath: 'section/1',
          provision: {
            legislationStatus,
            officialUrl:
              'https://www.legislation.gov.uk/ukpga/2025/1/section/1',
            canonicalUrl: '/ln/ukpga/2025/1/section/1',
            effectsCheckedAt: '2026-11-12T09:00:00.000Z',
            notice: 'Read the official record.',
            text: 'Stored wording',
          },
        },
      ],
      nextOffset: null,
    }).entries[0]?.provision

  it('excludes wording from repealed entries at the response boundary', () => {
    expect(entry('repealed')).not.toHaveProperty('text')
  })

  it('keeps stored wording and its check date for entries with unapplied changes', () => {
    expect(entry('amended_not_held')).toMatchObject({
      text: 'Stored wording',
      effectsCheckedAt: '2026-11-12T09:00:00.000Z',
      notice: 'Read the official record.',
    })
  })
})
