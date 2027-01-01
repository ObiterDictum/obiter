import { AgentPresence } from '@obiter/ui/agent-presence'
import type { AgentSessionRun } from '@obiter/contracts'
import { formatRunProgressLabel, useRunLiveStream } from '../agent-presence'
import { ClaimList, claimNumbers, runClaims } from './agent-claims'
import { AgentDiagram } from './agent-diagram'
import {
  isMatterActionApproval,
  MatterApprovalCard,
} from './agent-matter-approval'
import {
  DocumentChangeSet,
  FailureNotice,
  InsufficientEvidenceNotice,
  PendingApprovalNotice,
  RemovedClaims,
  SearchRecord,
} from './agent-outcome'

type CompletedRun = Extract<AgentSessionRun, { status: 'completed' }>

function Deliverables({
  run,
  blocks = run.deliverables,
  showGeneralLabel = true,
}: {
  run: CompletedRun
  blocks?: CompletedRun['deliverables']
  showGeneralLabel?: boolean
}) {
  const claims = runClaims(run)
  const claimsById = new Map(claims.map((claim) => [claim.claimId, claim]))
  const numbers = claimNumbers(claims)
  return (
    <>
      {blocks.map((block, index) => {
        if (block.kind === 'prose')
          return (
            <div key={index} className="flex flex-col gap-3">
              <ClaimList
                run={run}
                claims={block.claims}
                claimsById={claimsById}
                numbers={numbers}
                showGeneralLabel={showGeneralLabel}
              />
            </div>
          )
        if (block.kind === 'table')
          return (
            <table
              key={index}
              className="w-full border-collapse text-left text-meta"
            >
              <thead>
                <tr>
                  {block.headers.map((header) => (
                    <th key={header} className="border-b border-line py-1 pr-2">
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {row.map((claim) => (
                      <td
                        key={claim.claimId}
                        className="border-b border-line py-2 pr-2 align-top"
                      >
                        <ClaimList
                          run={run}
                          claims={[claim]}
                          claimsById={claimsById}
                          numbers={numbers}
                          showGeneralLabel={showGeneralLabel}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )
        if (block.kind === 'scope_caveats')
          return (
            <p key={index} className="text-meta text-muted">
              {block.caveats.join(' ')}
            </p>
          )
        if (block.kind === 'search_record')
          return <SearchRecord key={index} block={block} />
        if (block.kind === 'removed_claims')
          return <RemovedClaims key={index} block={block} />
        if (block.kind === 'diagram')
          return <AgentDiagram key={index} block={block} run={run} />
        return <DocumentChangeSet key={index} block={block} />
      })}
    </>
  )
}

const INSUFFICIENT_EVIDENCE_SCOPE_CAVEAT =
  'The searches served in this run did not support an answer within the stated corpus scope.'

function visibleScopeCaveats(caveats: readonly string[]) {
  return caveats
    .map((caveat) =>
      caveat.replaceAll(INSUFFICIENT_EVIDENCE_SCOPE_CAVEAT, '').trim(),
    )
    .filter(Boolean)
}

function InsufficientEvidenceOutcome({ run }: { run: CompletedRun }) {
  const answer = run.deliverables.filter(
    (block) =>
      block.kind !== 'search_record' &&
      block.kind !== 'removed_claims' &&
      block.kind !== 'scope_caveats',
  )
  const caveats = run.deliverables.flatMap((block) => {
    if (block.kind !== 'scope_caveats') return []
    const visible = visibleScopeCaveats(block.caveats)
    return visible.length > 0
      ? [{ kind: 'scope_caveats' as const, caveats: visible }]
      : []
  })
  const supporting = run.deliverables.filter(
    (block) =>
      block.kind === 'search_record' || block.kind === 'removed_claims',
  )
  const hasGeneralExplanation = answer.some((block) => block.kind === 'prose')
  return (
    <>
      <Deliverables run={run} blocks={answer} showGeneralLabel={false} />
      {caveats.length > 0 ? <Deliverables run={run} blocks={caveats} /> : null}
      <InsufficientEvidenceNotice
        hasGeneralExplanation={hasGeneralExplanation}
      />
      <Deliverables run={run} blocks={supporting} />
    </>
  )
}

export function AgentTurn({
  run,
  sessionId,
  live = false,
}: {
  run: AgentSessionRun
  sessionId?: string
  live?: boolean
}) {
  const { presence, draftText, progress } = useRunLiveStream(
    run,
    live,
    sessionId,
  )
  const progressLabel = formatRunProgressLabel(progress, run.status)
  return (
    <article className="flex flex-col gap-5 py-4">
      <p className="ml-auto max-w-[80%] whitespace-pre-wrap break-words rounded-xl bg-fill px-4 py-3 text-body text-ink">
        {run.goal}
      </p>
      <div className="flex min-h-12 gap-3">
        <AgentPresence state={presence} size={10} live={live} />
        <div className="flex min-w-0 flex-1 flex-col gap-3 break-words text-body text-ink">
          <div className="text-caption text-muted">Heilbron</div>
          {run.status === 'completed' ? (
            run.stopReason === 'insufficient_evidence' ? (
              <InsufficientEvidenceOutcome run={run} />
            ) : (
              <Deliverables run={run} />
            )
          ) : run.status === 'failed' ? (
            <FailureNotice run={run} />
          ) : run.status === 'refused' ? (
            <p>{run.refusal.message}</p>
          ) : run.status === 'cancelled' ? (
            <p>This turn was cancelled.</p>
          ) : run.status === 'waiting_for_approval' ? (
            isMatterActionApproval(run.pendingApproval) ? (
              <MatterApprovalCard run={run} sessionId={sessionId} />
            ) : (
              <PendingApprovalNotice approval={run.pendingApproval} />
            )
          ) : (
            <div className="flex flex-col gap-2">
              <p aria-live="polite" className="text-meta text-muted">
                <span
                  aria-hidden
                  className="mr-2 inline-block motion-safe:animate-pulse"
                >
                  •••
                </span>
                {progressLabel}
              </p>
              {draftText.length > 0 ? (
                <div className="whitespace-pre-wrap rounded-lg border border-line bg-fill/40 px-3 py-2 text-body text-muted">
                  <p className="text-caption font-medium">Unverified draft</p>
                  {draftText}
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </article>
  )
}
