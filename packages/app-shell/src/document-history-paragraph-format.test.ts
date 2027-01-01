import { describe, expect, it } from 'bun:test'
import type { DocumentParagraphWire } from '@obiter/contracts'
import { emptyFormatDrafts } from './document-format-types'
import {
  emptyDraftState,
  type DraftSlot,
  type DraftState,
} from './document-save-plan'
import {
  translateSnapshot,
  type SaveBaseline,
} from './document-history-baseline'
import { wireModel as model } from './document-wire-test-support'

function paragraph(id: string, pPr: string): DocumentParagraphWire {
  return {
    id,
    runs: [{ id: `${id}-r`, text: 'text', preservedXmlFragments: [] }],
    preservedXmlFragments: [pPr],
  }
}

function pformatSlot(paragraphId: string): DraftSlot {
  return {
    kind: 'paragraph-format',
    key: `pformat:${paragraphId}`,
    paragraphId,
  }
}

function formatState(
  paragraphId: string,
  draft: DraftState['format']['paragraphFormats'][string],
): DraftState {
  return {
    ...emptyDraftState(),
    format: {
      ...emptyFormatDrafts,
      paragraphFormats: { [paragraphId]: draft },
    },
  }
}

describe('paragraph-format reversal', () => {
  it('restates the pre-save alignment and line spacing', () => {
    const fromModel = model([
      paragraph(
        'p1',
        '<w:pPr><w:jc w:val="both"/><w:spacing w:line="360" w:lineRule="auto"/></w:pPr>',
      ),
    ])
    const translated = translateSnapshot(emptyDraftState(), {
      covered: [pformatSlot('p1')],
      sent: formatState('p1', {
        alignment: 'right',
        lineSpacing: { line: 240, lineRule: 'auto' },
      }),
      fromModel,
    } satisfies SaveBaseline)
    expect(translated?.format.paragraphFormats.p1).toEqual({
      alignment: 'both',
      lineSpacing: { line: 360, lineRule: 'auto' },
    })
  })
})
