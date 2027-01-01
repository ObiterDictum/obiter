import { describe, expect, it } from 'bun:test'
import type { VerificationFindingView } from '@obiter/contracts'
import {
  verificationStateLabel,
  verificationUncertainty,
} from './verification-copy'

function finding(
  overrides: Partial<VerificationFindingView> = {},
): VerificationFindingView {
  return {
    id: 'vf:1',
    type: 'citation_resolution',
    state: 'clear',
    dismissal: null,
    reviewReason: null,
    severity: null,
    confidence: null,
    requiresReview: false,
    explanation: 'The citation resolved to one stored authority.',
    excerpt: '[2017] UKSC 24',
    location: { paragraphId: 'p1', start: 0, end: 13 },
    authorityLabel: '[2017] UKSC 24',
    authorityName: null,
    evidence: [],
    ...overrides,
  }
}

describe('finding state wording', () => {
  it('claims a match for a quotation only when the quotation check ran', () => {
    expect(
      verificationStateLabel(
        finding({ type: 'quote_fidelity', state: 'clear' }),
      ),
    ).toBe('Quotation matches checked source')
    expect(
      verificationStateLabel(
        finding({ type: 'authority_existence', state: 'clear' }),
      ),
    ).toBe('Authority is held in the stored sources')
  })

  it.each(['flagged', 'review_required', 'not_checked'] as const)(
    'never calls a %s quotation a match',
    (state) => {
      expect(
        verificationStateLabel(finding({ type: 'quote_fidelity', state })),
      ).not.toContain('matches')
    },
  )

  it('says a check that did not run compared nothing', () => {
    expect(
      verificationUncertainty(
        finding({ state: 'not_checked', reviewReason: null }),
      ),
    ).toBe('This check did not run, so nothing was compared.')
  })
})
