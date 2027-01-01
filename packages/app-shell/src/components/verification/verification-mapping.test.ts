import { describe, expect, it } from 'bun:test'
import type {
  DocumentModelWire,
  VerificationFindingView,
} from '@obiter/contracts'
import { resolveFindingTarget } from './verification-mapping'

const TEXT = 'See Anderson v Shetland [2012] UKSC 7 on fairness.'

function model(): DocumentModelWire {
  return {
    version: 1,
    stories: [
      {
        partName: 'word/document.xml',
        kind: 'document',
        paragraphs: [
          {
            id: 'p1',
            runs: [{ id: 'r1', text: TEXT, preservedXmlFragments: [] }],
            preservedXmlFragments: [],
          },
        ],
        preservedXmlFragments: [],
        fields: [],
        unanchoredFieldParagraphIds: [],
      },
      {
        partName: 'word/footnotes.xml',
        kind: 'footnotes',
        paragraphs: [
          {
            id: 'p1',
            runs: [
              {
                id: 'f1',
                text: 'See [2014] UKSC 8.',
                preservedXmlFragments: [],
              },
            ],
            preservedXmlFragments: [],
          },
        ],
        preservedXmlFragments: [],
        fields: [],
        unanchoredFieldParagraphIds: [],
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

function finding(
  overrides: Partial<VerificationFindingView> = {},
): VerificationFindingView {
  const start = TEXT.indexOf('[2012] UKSC 7')
  return {
    id: 'vf_1',
    type: 'citation_resolution',
    state: 'clear',
    reviewReason: null,
    severity: null,
    confidence: null,
    requiresReview: false,
    explanation: 'The citation resolved.',
    excerpt: '[2012] UKSC 7',
    location: {
      paragraphId: 'p1',
      storyKind: 'document',
      storyPartName: 'word/document.xml',
      start,
      end: start + '[2012] UKSC 7'.length,
    },
    authorityLabel: '[2012] UKSC 7',
    authorityName: null,
    dismissal: null,
    evidence: [],
    ...overrides,
  }
}

describe('resolveFindingTarget', () => {
  it('refuses a location whose text has changed since the check', () => {
    const target = resolveFindingTarget(
      finding({ excerpt: '[2012] UKSC 9' }),
      model(),
    )
    expect(target).toEqual({
      kind: 'unmapped',
      reason: 'text_changed_since_check',
    })
  })

  it('keeps paragraph ids scoped to their own story', () => {
    const target = resolveFindingTarget(
      finding({
        excerpt: '[2014] UKSC 8',
        location: {
          paragraphId: 'p1',
          storyKind: 'footnotes',
          storyPartName: 'word/footnotes.xml',
          start: 4,
          end: 17,
        },
      }),
      model(),
    )
    expect(target).toMatchObject({ kind: 'mapped', storyKind: 'footnotes' })
  })
})
