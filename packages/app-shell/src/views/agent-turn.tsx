import { RatioMascot } from '@obiter/ui/ratio-mascot'
import type { AgentSessionClaim, AgentSessionRun } from '@obiter/contracts'
import { useRunPresence } from '../agent-presence'
import { shortModelLabel, thinkingFooterLabel } from '../agent-models'
import { EvidenceLink, evidenceLabel } from '../agent-evidence'

function claimEvidenceIds(claim: AgentSessionClaim): string[] {
  if (claim.kind === 'quoted') return [claim.evidenceId]
  if (claim.kind === 'paraphrase') return claim.evidenceIds
  if (claim.kind === 'negative') return claim.searchIds
  return []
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
        <RatioMascot state={presence} size={32} live={live} />
        <div className="min-w-0 flex-1 break-words text-body text-ink">
          <div className="mb-3 text-caption text-muted">Ratio</div>
          {run.status === 'completed' ? (
            <>
              {run.deliverables.map((block, index) =>
                block.kind === 'prose' ? (
                  <div key={index} className="flex flex-col gap-3">
                    {block.claims.map((claim) => (
                      <p key={claim.claimId}>
                        {claim.kind === 'inference' ? (
                          <span className="font-medium">Analysis: </span>
                        ) : null}
                        {claim.text}
                        {claimEvidenceIds(claim).map((id) => {
                          const number = run.evidence.findIndex(
                            (item) => item.evidenceId === id,
                          )
                          const evidence = run.evidence[number]
                          return evidence ? (
                            <a
                              key={id}
                              href={`#source-${run.id}-${number}`}
                              className="ml-1 align-super text-caption text-brand"
                              onFocus={() =>
                                document
                                  .getElementById(`source-${run.id}-${number}`)
                                  ?.scrollIntoView?.({ block: 'nearest' })
                              }
                              onClick={(event) => {
                                event.preventDefault()
                                document
                                  .getElementById(`source-${run.id}-${number}`)
                                  ?.focus()
                              }}
                            >
                              [{number + 1}]
                            </a>
                          ) : null
                        })}
                        {claim.check?.model ? (
                          <span className="ml-2 text-caption text-muted">
                            {`Model check (${claim.check.model.checkerModel}): ${claim.check.model.verdict.replaceAll('_', ' ')}`}
                          </span>
                        ) : null}
                      </p>
                    ))}
                  </div>
                ) : block.kind === 'scope_caveats' ? (
                  <p key={index} className="text-meta text-muted">
                    {block.caveats.join(' ')}
                  </p>
                ) : null,
              )}
              <ol
                aria-label="Sources"
                className="mt-4 flex flex-col gap-2 border-t border-line pt-3"
              >
                {run.evidence.map((item, i) => (
                  <li
                    key={item.evidenceId}
                    id={`source-${run.id}-${i}`}
                    tabIndex={-1}
                    className="text-meta text-muted focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span className="mr-2 text-subtle">{i + 1}</span>
                    <EvidenceLink
                      matterId={run.matterId}
                      evidence={item}
                      className="text-ink hover:underline"
                    >
                      {evidenceLabel(item)}
                    </EvidenceLink>
                    {item.kind === 'document_span' ? (
                      <blockquote className="mt-1 border-l-2 border-line pl-2 text-ink">
                        {item.excerpt}
                      </blockquote>
                    ) : null}
                  </li>
                ))}
              </ol>
            </>
          ) : run.status === 'failed' ? (
            <p role="alert">{run.message}</p>
          ) : run.status === 'refused' ? (
            <p>{run.refusal.message}</p>
          ) : run.status === 'cancelled' ? (
            <p>This turn was cancelled.</p>
          ) : (
            <p aria-live="polite" className="text-meta text-muted">
              <span
                aria-hidden
                className="mr-2 inline-block motion-safe:animate-pulse"
              >
                •••
              </span>
              {run.status === 'waiting_for_approval'
                ? 'Waiting for approval.'
                : run.status === 'queued'
                  ? 'Waiting to start…'
                  : 'Researching your question…'}
            </p>
          )}
          {run.modelLabel && run.thinking ? (
            <p className="mt-3 text-caption text-muted">
              {`${run.modelGroup ? `${run.modelGroup} · ` : ''}${shortModelLabel(run.modelLabel)} · ${thinkingFooterLabel(run.thinking)}`}
            </p>
          ) : null}
        </div>
      </div>
    </article>
  )
}
