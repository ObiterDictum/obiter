import type {
  AgentDeliverableBlock,
  AgentSessionRun,
  PendingApprovalSummary,
} from '@obiter/contracts'
import { Badge } from '@obiter/ui'
import { GENERAL_EXPLANATION_LABEL } from './agent-framing-text'

const INSUFFICIENT_EVIDENCE_NOTE =
  'We searched but found nothing that supports an answer.'

const REMOVAL_REASONS = {
  unsupported: 'No source supported it.',
  contradicted: 'A source contradicted it.',
  depends_on_removed: 'It depended on a claim that was removed.',
} as const

export function SearchRecord({
  block,
}: {
  block: Extract<AgentDeliverableBlock, { kind: 'search_record' }>
}) {
  return (
    <section aria-label="Searches" className="flex flex-col gap-2">
      <h3 className="text-meta font-medium text-ink">Searched</h3>
      <p className="text-caption text-muted">{`Scope: ${block.corpusScope}`}</p>
      <ul className="flex flex-col gap-2">
        {block.searches.map((search) => (
          <li
            key={search.searchId}
            className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-meta text-ink"
          >
            <span>{search.query}</span>
            <span className="text-caption text-muted">{search.scope}</span>
            <span className="text-caption text-muted">
              {search.hitCount === 1 ? '1 hit' : `${search.hitCount} hits`}
            </span>
            {search.failed ? (
              <span className="text-caption font-medium text-warning">
                Search failed
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}

export function RemovedClaims({
  block,
}: {
  block: Extract<AgentDeliverableBlock, { kind: 'removed_claims' }>
}) {
  return (
    <details className="rounded-md border border-line px-3 py-2">
      <summary className="cursor-pointer text-meta text-ink">
        {`Removed during checking (${block.items.length})`}
      </summary>
      <ul className="mt-2 flex flex-col gap-2">
        {block.items.map((item, index) => (
          <li key={index} className="text-meta">
            <p className="text-ink">{item.text}</p>
            <p className="text-caption text-muted">
              {REMOVAL_REASONS[item.reason]}
            </p>
          </li>
        ))}
      </ul>
    </details>
  )
}

export function InsufficientEvidenceNotice({
  hasGeneralExplanation,
}: {
  hasGeneralExplanation: boolean
}) {
  const note = (
    <p className="text-caption text-muted">{INSUFFICIENT_EVIDENCE_NOTE}</p>
  )
  if (!hasGeneralExplanation) return note
  return (
    <div className="flex flex-col items-start gap-1">
      <Badge tone="warning" className="whitespace-normal font-medium">
        {GENERAL_EXPLANATION_LABEL}
      </Badge>
      {note}
    </div>
  )
}

function failureMessage(
  run: Extract<AgentSessionRun, { status: 'failed' }>,
): string {
  if (run.stopReason === 'limit_exceeded')
    return 'This turn reached its limit before it finished. Ask a narrower question, or start a new turn.'
  if (run.stopReason === 'provider_quota_exhausted')
    return "The model provider's quota is exhausted. Check the provider account or key in Settings, then try again."
  return run.message
}

export function FailureNotice({
  run,
}: {
  run: Extract<AgentSessionRun, { status: 'failed' }>
}) {
  return (
    <div role="alert" className="rounded-md bg-danger-soft px-3 py-2">
      <p className="text-meta text-danger">{failureMessage(run)}</p>
    </div>
  )
}

export function DocumentChangeSet({
  block,
}: {
  block: Extract<AgentDeliverableBlock, { kind: 'document_change_set' }>
}) {
  return (
    <p className="text-meta text-muted">
      {`${block.trackedCount} tracked changes staged for the document.`}
      {block.untrackedStructuralCount > 0
        ? ` ${block.untrackedStructuralCount} structural changes are not tracked.`
        : ''}
    </p>
  )
}

export function PendingApprovalNotice({
  approval,
}: {
  approval: PendingApprovalSummary
}) {
  const preview = approval.documentPreview
  const label =
    approval.kind === 'document_creation'
      ? 'Document draft staged for approval'
      : approval.kind === 'document_changes'
        ? 'Document changes staged for approval'
        : 'External request waiting for approval'
  return (
    <section
      aria-label={label}
      className="flex flex-col gap-1.5 rounded-md border border-line-strong bg-surface px-3 py-2.5 text-meta text-ink"
    >
      <p className="font-medium">{label}</p>
      {preview ? (
        <p className="text-caption text-muted">
          {`${preview.title} (${preview.filename}) · ${preview.sectionCount} ${preview.sectionCount === 1 ? 'section' : 'sections'}`}
          {preview.wordCount !== undefined
            ? ` · ${preview.wordCount} words`
            : ''}
        </p>
      ) : null}
      <p className="text-caption text-muted">
        Nothing has been written yet. Review and approve to apply.
      </p>
    </section>
  )
}
