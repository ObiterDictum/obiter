import {
  agentSessionRunSchema,
  type AgentSessionClaim,
  type AgentSessionEvidence,
  type AgentSessionRun,
} from '@obiter/contracts'
import { textHash } from './cipher'

type QuotedClaim = Extract<AgentSessionClaim, { kind: 'quoted' }>
type CompletedRun = Extract<AgentSessionRun, { status: 'completed' }>

export interface CaseLawQuoteReference {
  authorityId: string
  paragraphNumber: number
  quoteLength: number
  quoteSha256: string
}

export type JudgmentParagraphReader = (
  authorityId: string,
  paragraphNumber: number,
) => Promise<string | null>

const QUOTE_TOKEN = /^\[\[case-law:([^#]+)#(\d+)#(\d+)#([a-f0-9]{64})\]\]$/u

export function caseLawQuoteToken(reference: CaseLawQuoteReference) {
  const authority = encodeURIComponent(reference.authorityId)
  return `[[case-law:${authority}#${reference.paragraphNumber}#${reference.quoteLength}#${reference.quoteSha256}]]`
}

export function readCaseLawQuoteToken(token: string) {
  const match = QUOTE_TOKEN.exec(token)
  if (!match) return null
  return {
    authorityId: decodeURIComponent(match[1]),
    paragraphNumber: Number(match[2]),
    quoteLength: Number(match[3]),
    quoteSha256: match[4],
  }
}

function isCaseLawEvidence(
  evidence: AgentSessionEvidence | undefined,
): evidence is Extract<
  AgentSessionEvidence,
  { kind: 'corpus_paragraph' | 'case_law_paragraph' }
> {
  return (
    evidence?.kind === 'corpus_paragraph' ||
    evidence?.kind === 'case_law_paragraph'
  )
}

function completedClaims(run: CompletedRun) {
  const claims: QuotedClaim[] = []
  const visit = (claim: AgentSessionClaim) => {
    if (claim.kind === 'quoted') claims.push(claim)
  }
  for (const block of run.deliverables) {
    if (block.kind === 'prose') block.claims.forEach(visit)
    if (block.kind === 'table') block.rows.forEach((row) => row.forEach(visit))
  }
  return claims
}

function mapClaims(
  run: CompletedRun,
  transform: (claim: AgentSessionClaim) => AgentSessionClaim,
): AgentSessionRun {
  const deliverables = run.deliverables.map((block) => {
    if (block.kind === 'prose')
      return { kind: 'prose' as const, claims: block.claims.map(transform) }
    if (block.kind === 'table')
      return {
        kind: 'table' as const,
        headers: block.headers,
        rows: block.rows.map((row) => row.map(transform)),
      }
    return block
  })
  return agentSessionRunSchema.parse({ ...run, deliverables })
}

async function locateQuote(
  paragraph: string,
  reference: CaseLawQuoteReference,
) {
  const length = reference.quoteLength
  for (let start = 0; start + length <= paragraph.length; start += 1) {
    const candidate = paragraph.slice(start, start + length)
    if ((await textHash(candidate)) === reference.quoteSha256) return candidate
  }
  return null
}

export async function stripCaseLawQuotes(run: AgentSessionRun) {
  if (run.status !== 'completed') return run
  const evidenceById = new Map(
    run.evidence.map((item) => [item.evidenceId, item]),
  )
  const tokens = new Map<string, string>()
  for (const claim of completedClaims(run)) {
    const evidence = evidenceById.get(claim.evidenceId)
    if (!isCaseLawEvidence(evidence)) continue
    const reference = {
      authorityId: evidence.authorityId,
      paragraphNumber: evidence.paragraphNumber,
      quoteLength: claim.quote.length,
      quoteSha256: await textHash(claim.quote),
    }
    tokens.set(claim.claimId, caseLawQuoteToken(reference))
  }
  if (tokens.size === 0) return run
  return mapClaims(run, (claim) => {
    if (claim.kind !== 'quoted') return claim
    const token = tokens.get(claim.claimId)
    if (!token) return claim
    return {
      ...claim,
      quote: token,
      text: claim.text.split(claim.quote).join(token),
    }
  })
}

export interface RestoredCaseLawQuotes {
  run: AgentSessionRun
  unresolved: CaseLawQuoteReference[]
}

export async function restoreCaseLawQuotes(
  run: AgentSessionRun,
  readParagraph: JudgmentParagraphReader,
): Promise<RestoredCaseLawQuotes> {
  if (run.status !== 'completed') return { run, unresolved: [] }
  const references = completedClaims(run)
    .map((claim) => readCaseLawQuoteToken(claim.quote))
    .filter((reference) => reference !== null)
  if (references.length === 0) return { run, unresolved: [] }

  const resolved = new Map<string, string>()
  const unresolved = new Map<string, CaseLawQuoteReference>()
  const paragraphs = new Map<string, Promise<string | null>>()
  for (const { authorityId, paragraphNumber } of references) {
    const key = JSON.stringify([authorityId, paragraphNumber])
    if (!paragraphs.has(key))
      paragraphs.set(
        key,
        readParagraph(authorityId, paragraphNumber).catch(() => null),
      )
  }
  for (const reference of references) {
    const token = caseLawQuoteToken(reference)
    if (resolved.has(token) || unresolved.has(token)) continue
    const paragraph = await paragraphs.get(
      JSON.stringify([reference.authorityId, reference.paragraphNumber]),
    )
    const normalized = paragraph?.replace(/\s+/gu, ' ').trim()
    const quote = paragraph
      ? ((await locateQuote(paragraph, reference)) ??
        (normalized && normalized !== paragraph
          ? await locateQuote(normalized, reference)
          : null))
      : null
    if (quote === null) unresolved.set(token, reference)
    else resolved.set(token, quote)
  }
  if (resolved.size === 0) return { run, unresolved: [...unresolved.values()] }

  return {
    unresolved: [...unresolved.values()],
    run: mapClaims(run, (claim) => {
      if (claim.kind !== 'quoted') return claim
      const quote = resolved.get(claim.quote)
      if (!quote) return claim
      return {
        ...claim,
        quote,
        text: claim.text.split(claim.quote).join(quote),
      }
    }),
  }
}
