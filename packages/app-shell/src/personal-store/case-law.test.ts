import { describe, expect, it } from 'bun:test'
import { agentSessionRunSchema, type AgentSessionRun } from '@obiter/contracts'
import {
  completedRun,
  documentEvidence,
  legislationEvidence,
  quotedClaim,
} from '@obiter/contracts/agent-session-test-fixtures'
import { restoreCaseLawQuotes, stripCaseLawQuotes } from './case-law'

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

    if (restored.status !== 'restored')
      throw new Error('Expected restored judgment text.')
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
    if (restored.status !== 'restored')
      throw new Error('Expected restored judgment text.')
    expect(firstQuote(restored.run)).toBe(bracketed)
  })
})
