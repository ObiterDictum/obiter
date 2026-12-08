import { AgentPresence } from '@obiter/ui/agent-presence'
import type { AgentSessionRun } from '@obiter/contracts'
import { useRunPresence } from '../agent-presence'
import { shortModelLabel, thinkingFooterLabel } from '../agent-models'
import { AnswerActions } from './agent-answer-actions'
import { ClaimList, claimNumbers, runClaims } from './agent-claims'
import { AgentDiagram } from './agent-diagram'
import {
  DocumentChangeSet,
  FailureNotice,
  InsufficientEvidenceNotice,
  PendingApprovalNotice,
  RemovedClaims,
  SearchRecord,
} from './agent-outcome'

type CompletedRun = Extract<AgentSessionRun, { status: 'completed' }>

function Deliverables({ run }: { run: CompletedRun }) {
  const claims = runClaims(run)
  const claimsById = new Map(claims.map((claim) => [claim.claimId, claim]))
  const numbers = claimNumbers(claims)
  return (
    <>
      {run.deliverables.map((block, index) => {
        if (block.kind === 'prose')
          return (
            <div key={index} className="flex flex-col gap-3">
              <ClaimList
                run={run}
                claims={block.claims}
                claimsById={claimsById}
                numbers={numbers}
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

export function AgentTurn({
  run,
  live = false,
}: {
  run: AgentSessionRun
  live?: boolean
}) {
  const presence = useRunPresence(run, live)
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
            <>
              {run.stopReason === 'insufficient_evidence' ? (
                <InsufficientEvidenceNotice />
              ) : null}
              <Deliverables run={run} />
              {run.stopReason === 'completed' ? (
                <AnswerActions run={run} />
              ) : null}
            </>
          ) : run.status === 'failed' ? (
            <FailureNotice run={run} />
          ) : run.status === 'refused' ? (
            <p>{run.refusal.message}</p>
          ) : run.status === 'cancelled' ? (
            <p>This turn was cancelled.</p>
          ) : run.status === 'waiting_for_approval' ? (
            <PendingApprovalNotice approval={run.pendingApproval} />
          ) : (
            <p aria-live="polite" className="text-meta text-muted">
              <span
                aria-hidden
                className="mr-2 inline-block motion-safe:animate-pulse"
              >
                •••
              </span>
              {run.status === 'queued'
                ? 'Waiting to start…'
                : 'Researching your question…'}
            </p>
          )}
          {run.modelLabel && run.thinking ? (
            <p className="text-caption text-muted">
              {`${run.modelGroup ? `${run.modelGroup} · ` : ''}${shortModelLabel(run.modelLabel)} · ${thinkingFooterLabel(run.thinking)}`}
            </p>
          ) : null}
        </div>
      </div>
    </article>
  )
}
