import { Fragment, useState } from 'react'
import type { AgentSessionClaim, AgentSessionRun } from '@obiter/contracts'
import { evidenceLabel } from '../agent-evidence'
import { readCaseLawQuoteToken } from '../personal-store/case-law'
import { EvidencePanel } from './agent-evidence-panel'
import { WithheldQuote } from './agent-claim-withheld'

type CompletedRun = Extract<AgentSessionRun, { status: 'completed' }>

function claimEvidenceIds(claim: AgentSessionClaim): string[] {
  if (claim.kind === 'quoted') return [claim.evidenceId]
  if (claim.kind === 'paraphrase') return claim.evidenceIds
  if (claim.kind === 'negative') return claim.searchIds
  return []
}

export function runClaims(run: CompletedRun): AgentSessionClaim[] {
  const claims: AgentSessionClaim[] = []
  for (const block of run.deliverables) {
    if (block.kind === 'prose') claims.push(...block.claims)
    if (block.kind === 'table')
      for (const row of block.rows) claims.push(...row)
  }
  return claims
}

export function claimNumbers(
  claims: ReadonlyArray<AgentSessionClaim>,
): ReadonlyMap<string, number> {
  return new Map(claims.map((claim, index) => [claim.claimId, index + 1]))
}

function ClaimBody({
  claim,
  evidence,
}: {
  claim: AgentSessionClaim
  evidence: CompletedRun['evidence']
}) {
  if (claim.kind !== 'quoted') return claim.text
  const start = claim.text.indexOf(claim.quote)
  const withheld = readCaseLawQuoteToken(claim.quote)
  if (withheld) {
    const source = evidence.find(
      (item) =>
        (item.kind === 'case_law_paragraph' ||
          item.kind === 'corpus_paragraph') &&
        item.authorityId === withheld.authorityId &&
        item.paragraphNumber === withheld.paragraphNumber,
    )
    const citation =
      source && 'neutralCitation' in source
        ? (source.neutralCitation ?? source.title)
        : undefined
    const quote = <WithheldQuote reference={withheld} citation={citation} />
    if (start === -1) return quote
    return (
      <>
        {claim.text.slice(0, start)}
        {quote}
        {claim.text.slice(start + claim.quote.length)}
      </>
    )
  }
  if (start === -1) return claim.text
  return (
    <>
      {claim.text.slice(0, start)}
      <q>{claim.quote}</q>
      {claim.text.slice(start + claim.quote.length)}
    </>
  )
}

function ClaimCheck({ check }: { check: AgentSessionClaim['check'] }) {
  if (!check) return null
  const verdict = check.model?.verdict.replaceAll('_', ' ')
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1 text-caption text-muted">
      <span>Checked against the source</span>
      {check.model ? (
        <span
          className={
            check.model.verdict === 'supported'
              ? 'text-muted'
              : 'font-medium text-warning'
          }
        >
          {`Model check by ${check.model.checkerModel}: ${verdict}`}
        </span>
      ) : null}
    </span>
  )
}

function Claim({
  run,
  claim,
  claimsById,
  numbers,
}: {
  run: CompletedRun
  claim: AgentSessionClaim
  claimsById: ReadonlyMap<string, AgentSessionClaim>
  numbers: ReadonlyMap<string, number>
}) {
  const [openEvidenceId, setOpenEvidenceId] = useState<string | null>(null)
  const reported = 'use' in claim && claim.use === 'reported'
  const citationIds = claimEvidenceIds(claim)
  const openIndex = run.evidence.findIndex(
    (item) => item.evidenceId === openEvidenceId,
  )
  const openEvidence = run.evidence[openIndex]

  return (
    <div
      id={`claim-${run.id}-${claim.claimId}`}
      className="flex flex-col gap-1"
    >
      <p className="text-body text-ink">
        {claim.kind === 'inference' ? (
          <span className="font-medium">Analysis: </span>
        ) : null}
        {reported ? <span className="font-medium">Reported: </span> : null}
        <ClaimBody claim={claim} evidence={run.evidence} />
        {citationIds.map((evidenceId) => {
          const index = run.evidence.findIndex(
            (item) => item.evidenceId === evidenceId,
          )
          const evidence = run.evidence[index]
          if (!evidence) return null
          const panelId = `evidence-${run.id}-${claim.claimId}-${index}`
          const open = openEvidenceId === evidenceId
          return (
            <button
              key={evidenceId}
              type="button"
              aria-expanded={open}
              aria-controls={panelId}
              aria-label={`Show evidence ${index + 1}: ${evidenceLabel(evidence)}`}
              className="ml-1 align-super text-caption text-brand hover:underline"
              onClick={() => setOpenEvidenceId(open ? null : evidenceId)}
            >
              {`[${index + 1}]`}
            </button>
          )
        })}
        {claim.kind === 'inference' ? (
          <span className="ml-1 text-caption text-muted">
            {'Rests on '}
            {claim.restsOn.map((claimId, index) => {
              const target = claimsById.get(claimId)
              return (
                <Fragment key={claimId}>
                  {index > 0 ? ', ' : null}
                  {target ? (
                    <a
                      href={`#claim-${run.id}-${claimId}`}
                      className="text-brand underline"
                    >
                      {`claim ${numbers.get(claimId) ?? claimId}`}
                    </a>
                  ) : null}
                </Fragment>
              )
            })}
          </span>
        ) : null}
      </p>
      {openEvidence ? (
        <EvidencePanel
          id={`evidence-${run.id}-${claim.claimId}-${openIndex}`}
          matterId={run.matterId}
          evidence={openEvidence}
        />
      ) : null}
      <ClaimCheck check={claim.check} />
    </div>
  )
}

export function ClaimList({
  run,
  claims,
  claimsById,
  numbers,
}: {
  run: CompletedRun
  claims: ReadonlyArray<AgentSessionClaim>
  claimsById: ReadonlyMap<string, AgentSessionClaim>
  numbers: ReadonlyMap<string, number>
}) {
  return (
    <div className="flex flex-col gap-3">
      {claims.map((claim) => (
        <Claim
          key={claim.claimId}
          run={run}
          claim={claim}
          claimsById={claimsById}
          numbers={numbers}
        />
      ))}
    </div>
  )
}
