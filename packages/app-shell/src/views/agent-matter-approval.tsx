import { useEffect, useId, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type {
  AgentApprovalStatus,
  AgentSessionRun,
  MatterAction,
  PendingApprovalSummary,
} from '@obiter/contracts'
import { Badge, Button, buttonClassName, type BadgeTone } from '@obiter/ui'
import { CheckCircle, Clock, Folders, Warning, XCircle } from '@obiter/ui/icons'
import { useAgentApproval, useDecideAgentApproval } from '../agent-approvals'
import { isApiNotFound } from '../api'
import { currentUserQueryOptions } from '../current-user'
import { formatDateTime } from '../format'
import {
  ActionGlyph,
  actionTitle,
  ProposalDetails,
} from './agent-matter-approval-details'

type WaitingRun = Extract<AgentSessionRun, { status: 'waiting_for_approval' }>

const STATUS_META = {
  pending: { label: 'Awaiting approval', tone: 'warning' },
  approved: { label: 'Approved', tone: 'success' },
  rejected: { label: 'Declined', tone: 'neutral' },
  expired: { label: 'Expired', tone: 'warning' },
  invalidated: { label: 'No longer valid', tone: 'warning' },
} satisfies Record<AgentApprovalStatus, { label: string; tone: BadgeTone }>

const SETTLED_COPY = {
  approved: 'You approved this proposal. The matter work has been applied.',
  rejected: 'You declined this proposal. Nothing was written to the matter.',
  expired:
    'This proposal expired before it was decided. Nothing was written to the matter.',
  invalidated:
    'This proposal is no longer valid. Nothing was written to the matter.',
} as const

const FOOTER_COPY = {
  create_matter: 'Nothing is created until you approve.',
  add_chronology_events: 'Nothing is added until you approve.',
  save_sources: 'Nothing is saved until you approve.',
} satisfies Record<MatterAction['kind'], string>

export function isMatterActionApproval(approval: PendingApprovalSummary) {
  return (
    approval.kind === 'document_creation' &&
    approval.documentPreview === undefined
  )
}

function StatusGlyph({ status }: { status: AgentApprovalStatus }) {
  if (status === 'approved') return <CheckCircle size={16} aria-hidden />
  if (status === 'rejected') return <XCircle size={16} aria-hidden />
  if (status === 'expired') return <Clock size={16} aria-hidden />
  if (status === 'invalidated') return <Warning size={16} aria-hidden />
  return <Folders size={16} aria-hidden />
}

function ApprovalShell({
  headingId,
  icon,
  title,
  status,
  expiresAt,
  children,
}: {
  headingId: string
  icon: ReactNode
  title: string
  status: AgentApprovalStatus
  expiresAt?: string | null
  children: ReactNode
}) {
  const meta = STATUS_META[status]
  return (
    <section
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-line-strong bg-raised p-4 text-meta text-ink"
    >
      <header className="flex items-start gap-3">
        <span
          aria-hidden
          className="grid size-8 shrink-0 place-items-center rounded-md bg-fill text-muted"
        >
          {icon}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3
              id={headingId}
              className="break-words text-item font-medium text-ink"
            >
              {title}
            </h3>
            <Badge tone={meta.tone}>{meta.label}</Badge>
          </div>
          {expiresAt ? (
            <p className="flex items-center gap-1.5 text-caption text-muted">
              <Clock size={12} aria-hidden />
              {`Expires ${formatDateTime(expiresAt)}`}
            </p>
          ) : null}
        </div>
      </header>
      {children}
    </section>
  )
}

function DecisionFailure({ error }: { error: Error | null }) {
  if (!error) return null
  return (
    <div
      role="alert"
      className="rounded-md bg-danger-soft px-3 py-2 text-meta text-danger"
    >
      {error.message}
    </div>
  )
}

function useExpiryPassed(
  expiresAt: string | null | undefined,
  active: boolean,
) {
  const deadline = expiresAt ? Date.parse(expiresAt) : Number.NaN
  const [expiredDeadline, setExpiredDeadline] = useState<number | null>(null)
  useEffect(() => {
    if (!active || !Number.isFinite(deadline) || deadline <= Date.now()) return
    const timer = setTimeout(
      () => setExpiredDeadline(deadline),
      deadline - Date.now(),
    )
    return () => clearTimeout(timer)
  }, [active, deadline])
  return (
    active &&
    Number.isFinite(deadline) &&
    (deadline <= Date.now() || expiredDeadline === deadline)
  )
}

export function MatterApprovalCard({
  run,
  sessionId,
}: {
  run: WaitingRun
  sessionId?: string
}) {
  const headingId = useId()
  const summaryExpiry = run.pendingApproval.expiresAt
  const me = useQuery(currentUserQueryOptions())
  const approvalId = run.pendingApproval.id
  const initiator = me.data ? me.data.user.id === run.createdBy : null
  const approvalQuery = useAgentApproval(run.id, approvalId, initiator === true)
  const approval = approvalQuery.data?.approval
  const expiresAt = approval?.expiresAt ?? summaryExpiry
  const expiredNow = useExpiryPassed(expiresAt, approval?.status === 'pending')
  const decision = useDecideAgentApproval({
    runId: run.id,
    approvalId,
    sessionId,
    expectedPayloadSha256: run.pendingApproval.payloadSha256,
  })
  if (me.isError)
    return (
      <ApprovalShell
        headingId={headingId}
        icon={<Warning size={16} aria-hidden />}
        title="Matter work proposal"
        status="pending"
      >
        <p role="alert" className="text-meta text-danger">
          Your account could not be loaded, so this proposal cannot be shown.
        </p>
      </ApprovalShell>
    )
  if (initiator === null)
    return (
      <ApprovalShell
        headingId={headingId}
        icon={<Folders size={16} aria-hidden />}
        title="Matter work proposal"
        status="pending"
        expiresAt={summaryExpiry}
      >
        <p role="status" className="text-meta text-muted">
          Loading proposal…
        </p>
      </ApprovalShell>
    )
  if (!initiator)
    return (
      <ApprovalShell
        headingId={headingId}
        icon={<Folders size={16} aria-hidden />}
        title="Matter work proposal"
        status="pending"
        expiresAt={summaryExpiry}
      >
        <p className="text-meta text-muted">
          Only the person who started this turn can review and approve this
          proposal. Nothing is written until they decide.
        </p>
      </ApprovalShell>
    )
  if (approvalQuery.isPending)
    return (
      <ApprovalShell
        headingId={headingId}
        icon={<Folders size={16} aria-hidden />}
        title="Matter work proposal"
        status="pending"
        expiresAt={summaryExpiry}
      >
        <p role="status" className="text-meta text-muted">
          Loading proposal…
        </p>
      </ApprovalShell>
    )
  if (approvalQuery.isError) {
    const notFound = isApiNotFound(approvalQuery.error)
    return (
      <ApprovalShell
        headingId={headingId}
        icon={<Warning size={16} aria-hidden />}
        title="Matter work proposal"
        status="pending"
      >
        <div role="alert" className="flex flex-col items-start gap-2">
          <p className="text-meta text-danger">
            {notFound
              ? 'This proposal is no longer available. Nothing was written to the matter.'
              : approvalQuery.error.message}
          </p>
          {!notFound ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void approvalQuery.refetch()}
            >
              Try again
            </Button>
          ) : null}
        </div>
      </ApprovalShell>
    )
  }
  if (!approval)
    return (
      <ApprovalShell
        headingId={headingId}
        icon={<Folders size={16} aria-hidden />}
        title="Matter work proposal"
        status="pending"
        expiresAt={summaryExpiry}
      >
        <p role="status" className="text-meta text-muted">
          Loading proposal…
        </p>
      </ApprovalShell>
    )
  const status: AgentApprovalStatus = expiredNow ? 'expired' : approval.status
  if (status !== 'pending')
    return (
      <ApprovalShell
        headingId={headingId}
        icon={<StatusGlyph status={status} />}
        title="Matter work proposal"
        status={status}
      >
        <p className="text-meta text-muted">{SETTLED_COPY[status]}</p>
        {status === 'approved' ? (
          approval.result ? (
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/matters/$matterId"
                params={{ matterId: approval.result.matterId }}
                className={buttonClassName({
                  variant: 'secondary',
                  size: 'sm',
                })}
              >
                Open matter
              </Link>
            </div>
          ) : (
            <p role="status" className="text-meta text-warning">
              This proposal was approved, but the response did not include a
              matter link.
            </p>
          )
        ) : null}
        <DecisionFailure error={decision.error} />
      </ApprovalShell>
    )
  if (!approval.action)
    return (
      <ApprovalShell
        headingId={headingId}
        icon={<Warning size={16} aria-hidden />}
        title="Matter work proposal"
        status="pending"
      >
        <p role="alert" className="text-meta text-danger">
          The proposal details could not be shown. Nothing was written.
        </p>
      </ApprovalShell>
    )
  const action = approval.action
  return (
    <ApprovalShell
      headingId={headingId}
      icon={<ActionGlyph kind={action.kind} />}
      title={actionTitle(action.kind)}
      status="pending"
      expiresAt={expiresAt}
    >
      <ProposalDetails action={action} />
      <DecisionFailure error={decision.error} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
        <p className="text-caption text-muted">{FOOTER_COPY[action.kind]}</p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={decision.isPending}
            loading={decision.isPending && decision.variables === 'reject'}
            onClick={() => decision.mutate('reject')}
          >
            Decline
          </Button>
          <Button
            type="button"
            size="sm"
            loading={decision.isPending && decision.variables === 'approve'}
            disabled={decision.isPending}
            onClick={() => decision.mutate('approve')}
          >
            Approve
          </Button>
        </div>
      </div>
    </ApprovalShell>
  )
}
