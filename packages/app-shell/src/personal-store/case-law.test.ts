import { describe, expect, it, spyOn } from 'bun:test'
import { agentSessionRunSchema, type AgentSessionRun } from '@obiter/contracts'
import {
  caseLawEvidence,
  completedRun,
  documentEvidence,
  legislationEvidence,
  quotedClaim,
} from '@obiter/contracts/agent-session-test-fixtures'
import { restoreCaseLawQuotes, stripCaseLawQuotes } from './case-law'
import { readJudgmentParagraph } from './judgment'

const quote = 'the exclusion is void'

function quotedRun(evidenceId: string): AgentSessionRun {
  return agentSessionRunSchema.parse(
    completedRun({
      evidence: [
        evidenceId === legislationEvidence.evidenceId
          ? legislationEvidence
          : documentEvidence,
      ],
      deliverables: [
        {
          kind: 'prose',
          claims: [
            quotedClaim({
              evidenceId,
              text: `The provision says ${quote} on its face.`,
              quote,
            }),
          ],
        },
      ],
    }),
  )
}

function firstQuote(run: AgentSessionRun) {
  if (run.status !== 'completed') throw new Error('Expected a completed run.')
  const [block] = run.deliverables
  if (block?.kind !== 'prose') throw new Error('Expected a prose block.')
  const [claim] = block.claims
  if (claim?.kind !== 'quoted') throw new Error('Expected a quoted claim.')
  return claim.quote
}

describe('case law quotations in the personal store', () => {
  it('stores a legislation quotation as it was written', async () => {
    const stored = await stripCaseLawQuotes(
      quotedRun(legislationEvidence.evidenceId),
    )

    expect(firstQuote(stored)).toBe(quote)
  })

  it('stores a matter document quotation as it was written', async () => {
    const documentRun = agentSessionRunSchema.parse(
      completedRun({
        evidence: [documentEvidence],
        deliverables: [
          {
            kind: 'prose',
            claims: [
              quotedClaim({
                evidenceId: documentEvidence.evidenceId,
                text: `The witness said ${documentEvidence.excerpt}`,
                quote: documentEvidence.excerpt,
              }),
            ],
          },
        ],
      }),
    )
    const stored = await stripCaseLawQuotes(documentRun)

    expect(firstQuote(stored)).toBe(documentEvidence.excerpt)
  })

  it('replaces a case law quotation with its authority, paragraph and hash', async () => {
    const stored = await stripCaseLawQuotes(
      agentSessionRunSchema.parse(
        completedRun({
          evidence: [legislationEvidence],
          deliverables: [
            {
              kind: 'prose',
              claims: [
                quotedClaim({
                  evidenceId: legislationEvidence.evidenceId,
                  text: `The provision says ${quote} on its face.`,
                  quote,
                }),
              ],
            },
          ],
        }),
      ),
    )

    expect(JSON.stringify(stored)).not.toContain('case-law:')
    expect(firstQuote(stored)).toBe(quote)
  })

  it('restores a case law quotation from the paragraph as the judgment now reads', async () => {
    const paragraph = `The judge held that ${quote} against this defendant.`
    const stored = agentSessionRunSchema.parse(
      completedRun({
        evidence: [
          {
            kind: 'case_law_paragraph',
            evidenceId: 'case-law-9:p:3',
            authorityId: 'case-law-9',
            title: 'E v F',
            neutralCitation: '[2025] UKSC 9',
            paragraphNumber: 3,
            court: 'UKSC',
            decisionDate: null,
            speaker: null,
            passageType: 'reasoning',
            treatmentStatus: 'not_checked',
            treatmentNote: null,
          },
        ],
        deliverables: [
          {
            kind: 'prose',
            claims: [
              quotedClaim({
                evidenceId: 'case-law-9:p:3',
                text: `The judge held that ${quote} against this defendant.`,
                quote,
              }),
            ],
          },
        ],
      }),
    )
    const stripped = await stripCaseLawQuotes(stored)
    expect(JSON.stringify(stripped)).not.toContain(quote)

    const restored = await restoreCaseLawQuotes(
      stripped,
      async (authorityId) => (authorityId === 'case-law-9' ? paragraph : null),
    )

    expect(restored.unresolved).toEqual([])
    expect(firstQuote(restored.run)).toBe(quote)
  })

  it('restores a case law quotation that begins after punctuation', async () => {
    const bracketed = 'a) the exclusion is void'
    const stored = agentSessionRunSchema.parse(
      completedRun({
        evidence: [
          {
            kind: 'case_law_paragraph',
            evidenceId: 'case-law-9:p:4',
            authorityId: 'case-law-9',
            title: 'E v F',
            neutralCitation: '[2025] UKSC 9',
            paragraphNumber: 4,
            court: 'UKSC',
            decisionDate: null,
            speaker: null,
            passageType: 'reasoning',
            treatmentStatus: 'not_checked',
            treatmentNote: null,
          },
        ],
        deliverables: [
          {
            kind: 'prose',
            claims: [
              quotedClaim({
                evidenceId: 'case-law-9:p:4',
                text: `The judge listed ${bracketed} as the first point.`,
                quote: bracketed,
              }),
            ],
          },
        ],
      }),
    )
    const restored = await restoreCaseLawQuotes(
      await stripCaseLawQuotes(stored),
      async () => `The points were (${bracketed}; and (b) costs follow.`,
    )
    expect(restored.unresolved).toEqual([])
    expect(firstQuote(restored.run)).toBe(bracketed)
  })

  it('restores quotations across numbered subparagraphs with one judgment request', async () => {
    const laterEvidence = {
      ...caseLawEvidence,
      evidenceId: 'case-law-1:p:8',
      paragraphNumber: 8,
    }
    const exact = 'Two findings follow.\n(a) The exclusion is void.'
    const collapsed = 'The appeal was dismissed.'
    const claims = [
      quotedClaim({
        claimId: 'split',
        evidenceId: caseLawEvidence.evidenceId,
        text: exact,
        quote: exact,
      }),
      quotedClaim({
        claimId: 'summary',
        evidenceId: laterEvidence.evidenceId,
        text: collapsed,
        quote: collapsed,
      }),
    ]
    const run = agentSessionRunSchema.parse(
      completedRun({
        evidence: [caseLawEvidence, laterEvidence],
        deliverables: [{ kind: 'prose', claims }],
      }),
    )
    const fetchJudgment = spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({
        document: {
          paragraphs: [
            { paragraphNumber: 7, text: 'Two findings follow.' },
            {
              paragraphNumber: 7,
              label: '(a)',
              text: 'The exclusion is void.',
            },
            { paragraphNumber: 8, text: 'The appeal\nwas dismissed.' },
          ],
        },
      }),
    )
    try {
      const restored = await restoreCaseLawQuotes(
        await stripCaseLawQuotes(run),
        readJudgmentParagraph,
      )
      expect(restored).toEqual({ run, unresolved: [] })
      expect(fetchJudgment).toHaveBeenCalledTimes(1)
    } finally {
      fetchJudgment.mockRestore()
    }
  })

  it('preserves model check status when saving and restoring a completed run', async () => {
    const run = agentSessionRunSchema.parse(
      completedRun({
        evidence: [caseLawEvidence],
        deliverables: [
          {
            kind: 'prose',
            claims: [
              quotedClaim({
                claimId: 'unconfirmed',
                evidenceId: caseLawEvidence.evidenceId,
                text: `The court held ${quote}.`,
                quote,
                check: {
                  deterministic: 'passed',
                  model: null,
                  modelCheckStatus: 'unconfirmed',
                },
              }),
            ],
          },
        ],
      }),
    )
    const fetchJudgment = spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({
        document: {
          paragraphs: [
            { paragraphNumber: 7, text: `The court held ${quote}.` },
          ],
        },
      }),
    )
    try {
      const stripped = await stripCaseLawQuotes(run)
      const restored = await restoreCaseLawQuotes(
        stripped,
        readJudgmentParagraph,
      )
      expect(restored).toEqual({ run, unresolved: [] })
    } finally {
      fetchJudgment.mockRestore()
    }
  })
})
