import type {
  CompilePlaybookResponse,
  Playbook,
  PlaybookRule,
  PlaybookRuleSeverity,
} from '@obiter/contracts'
import {
  Badge,
  Button,
  EmptyState,
  Skeleton,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  cn,
  type BadgeTone,
} from '@obiter/ui'
import { BookOpen, FileText, Plus, Trash, Warning } from '@obiter/ui/icons'
import { useState } from 'react'
import { useCurrentUser } from '../current-user'
import { isModuleEnabled } from '../entitlements'
import { PageScaffold } from '../page-scaffold'
import {
  useDeletePlaybook,
  usePlaybookDetail,
  usePlaybooksList,
} from '../playbooks'
import { ShellPermissionDenied, ShellQueryError } from '../shell-states'
import { CompilePlaybookForm } from './playbooks-forms'

const SEVERITY_ORDER: readonly PlaybookRuleSeverity[] = [
  'standard',
  'fallback',
  'unacceptable',
  'escalation',
]

const SEVERITY_META = {
  standard: { label: 'Standard', tone: 'success' },
  fallback: { label: 'Fallback', tone: 'info' },
  unacceptable: { label: 'Unacceptable', tone: 'danger' },
  escalation: { label: 'Escalation', tone: 'warning' },
} satisfies Record<PlaybookRuleSeverity, { label: string; tone: BadgeTone }>

type SeverityFilter = 'all' | PlaybookRuleSeverity

export function PlaybooksRouteView() {
  const { data: me } = useCurrentUser()
  const hasOrganisation = me?.organisation != null
  const moduleEnabled = isModuleEnabled(me, 'playbooks')
  const playbooksQuery = usePlaybooksList(hasOrganisation && moduleEnabled)
  const deleteMutation = useDeletePlaybook()

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [showCompileForm, setShowCompileForm] = useState(false)
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('all')
  const [compileNotice, setCompileNotice] = useState<{
    playbookName: string
    ruleCount: number
    rejectedLineCount: number
  } | null>(null)

  const playbooks = playbooksQuery.data?.playbooks ?? []
  const activePlaybookId =
    selectedId && playbooks.some((item) => item.id === selectedId)
      ? selectedId
      : (playbooks[0]?.id ?? null)

  const detailQuery = usePlaybookDetail(
    hasOrganisation && moduleEnabled ? activePlaybookId : null,
  )

  if (me && !moduleEnabled) {
    return <ShellPermissionDenied code="module_not_enabled" me={me} />
  }

  function handleCompiled(result: CompilePlaybookResponse) {
    setSelectedId(result.playbook.id)
    setShowCompileForm(false)
    setSeverityFilter('all')
    setCompileNotice({
      playbookName: result.playbook.name,
      ruleCount: result.rules.length,
      rejectedLineCount: result.rejectedLineCount,
    })
  }

  function handleDelete(playbook: Playbook) {
    deleteMutation.mutate(playbook.id, {
      onSuccess: () => {
        if (selectedId === playbook.id) {
          setSelectedId(null)
        }
      },
    })
  }

  return (
    <PageScaffold
      title="Playbooks"
      description="Structured firm negotiation guides with source-grounded review rules, fallback positions, and escalation owners."
      actions={
        hasOrganisation ? (
          <Button
            type="button"
            iconStart={<Plus size={16} />}
            onClick={() => setShowCompileForm((open) => !open)}
          >
            {showCompileForm ? 'Hide compiler' : 'Compile from guide'}
          </Button>
        ) : null
      }
    >
      {!me ? (
        <p role="status" aria-live="polite" className="text-meta text-muted">
          Loading your account…
        </p>
      ) : !hasOrganisation ? (
        <EmptyState
          title="No organisation selected"
          body="Join or create an organisation to compile and review firm negotiation playbooks."
        />
      ) : (
        <div className="flex flex-col gap-6">
          {showCompileForm ? (
            <CompilePlaybookForm
              onCompiled={handleCompiled}
              onCancel={() => setShowCompileForm(false)}
            />
          ) : null}

          {compileNotice ? (
            <div
              role="status"
              className={cn(
                'flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-meta',
                compileNotice.rejectedLineCount > 0
                  ? 'border-line bg-warning-soft text-ink'
                  : 'border-line bg-surface-subtle text-ink',
              )}
            >
              <div className="flex items-start gap-2">
                {compileNotice.rejectedLineCount > 0 ? (
                  <Warning
                    size={16}
                    aria-hidden
                    className="mt-0.5 shrink-0 text-warning"
                  />
                ) : (
                  <BookOpen
                    size={16}
                    aria-hidden
                    className="mt-0.5 shrink-0 text-muted"
                  />
                )}
                <span>
                  Compiled <strong>{compileNotice.playbookName}</strong> with{' '}
                  {compileNotice.ruleCount}{' '}
                  {compileNotice.ruleCount === 1 ? 'rule' : 'rules'}.
                  {compileNotice.rejectedLineCount > 0
                    ? ` ${compileNotice.rejectedLineCount} ${compileNotice.rejectedLineCount === 1 ? 'line was' : 'lines were'} rejected for lacking a verifiable source citation.`
                    : ''}
                </span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setCompileNotice(null)}
              >
                Dismiss
              </Button>
            </div>
          ) : null}

          {playbooksQuery.isPending ? (
            <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
              <div className="flex flex-col gap-2">
                <Skeleton className="h-20 w-full rounded-lg" />
                <Skeleton className="h-20 w-full rounded-lg" />
              </div>
              <Skeleton className="h-72 w-full rounded-lg" />
            </div>
          ) : playbooksQuery.isError ? (
            <ShellQueryError error={playbooksQuery.error} label="playbooks" />
          ) : playbooks.length === 0 ? (
            <EmptyState
              title="No negotiation playbooks yet"
              body="Compile a firm negotiation guide into structured clause rules. Every imported rule must cite a paragraph, section, or table reference from the source guide."
              action={
                <Button
                  type="button"
                  iconStart={<Plus size={16} />}
                  onClick={() => setShowCompileForm(true)}
                >
                  Compile from guide
                </Button>
              }
            />
          ) : (
            <div className="grid items-start gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
              <section
                aria-label="Firm playbooks"
                className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-3"
              >
                <div className="flex items-center justify-between px-1.5 py-1">
                  <h2 className="text-caption font-medium text-muted">
                    Firm playbooks ({playbooks.length})
                  </h2>
                </div>
                <ul className="flex flex-col gap-1.5">
                  {playbooks.map((playbook) => {
                    const selected = playbook.id === activePlaybookId
                    return (
                      <li key={playbook.id}>
                        <div
                          className={cn(
                            'group flex items-start gap-2 rounded-md border px-3 py-2.5 transition-colors',
                            selected
                              ? 'border-line bg-surface-subtle'
                              : 'border-transparent hover:bg-hover',
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(playbook.id)
                              setSeverityFilter('all')
                            }}
                            aria-current={selected ? 'true' : undefined}
                            className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-item font-medium text-ink">
                                {playbook.name}
                              </span>
                              <Badge tone="neutral">
                                {playbook.ruleCount}{' '}
                                {playbook.ruleCount === 1 ? 'rule' : 'rules'}
                              </Badge>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-subtle">
                              {playbook.jurisdiction ? (
                                <span>{playbook.jurisdiction}</span>
                              ) : null}
                              {playbook.sourceFilename ? (
                                <span className="inline-flex min-w-0 items-center gap-1 truncate">
                                  <FileText
                                    size={12}
                                    aria-hidden
                                    className="shrink-0"
                                  />
                                  <span className="truncate">
                                    {playbook.sourceFilename}
                                  </span>
                                </span>
                              ) : null}
                            </div>
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${playbook.name}`}
                            disabled={deleteMutation.isPending}
                            onClick={() => handleDelete(playbook)}
                            className="grid size-7 shrink-0 place-items-center rounded-md text-subtle transition-colors hover:bg-danger-soft hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                          >
                            <Trash size={14} aria-hidden />
                          </button>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </section>

              <section
                aria-label="Playbook rules"
                className="min-w-0 rounded-lg border border-line bg-surface p-5"
              >
                {detailQuery.isPending ? (
                  <div className="flex flex-col gap-3">
                    <Skeleton className="h-6 w-56" />
                    <Skeleton className="h-4 w-96" />
                    <Skeleton className="h-48 w-full rounded-md" />
                  </div>
                ) : detailQuery.isError ? (
                  <ShellQueryError error={detailQuery.error} label="playbook" />
                ) : detailQuery.data ? (
                  <PlaybookDetailPanel
                    playbook={detailQuery.data.playbook}
                    rules={detailQuery.data.rules}
                    severityFilter={severityFilter}
                    onSeverityFilterChange={setSeverityFilter}
                  />
                ) : null}
              </section>
            </div>
          )}
        </div>
      )}
    </PageScaffold>
  )
}

function PlaybookDetailPanel({
  playbook,
  rules,
  severityFilter,
  onSeverityFilterChange,
}: {
  playbook: Playbook
  rules: PlaybookRule[]
  severityFilter: SeverityFilter
  onSeverityFilterChange: (next: SeverityFilter) => void
}) {
  const filteredRules =
    severityFilter === 'all'
      ? rules
      : rules.filter((rule) => rule.severity === severityFilter)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
        <div className="min-w-0">
          <h2 className="text-section text-ink">{playbook.name}</h2>
          {playbook.description ? (
            <p className="mt-1 text-meta text-muted">{playbook.description}</p>
          ) : null}
          <div className="mt-2 flex flex-wrap items-center gap-2 text-caption text-subtle">
            {playbook.jurisdiction ? (
              <Badge tone="neutral">{playbook.jurisdiction}</Badge>
            ) : null}
            {playbook.sourceFilename ? (
              <span className="inline-flex items-center gap-1">
                <FileText size={13} aria-hidden />
                {playbook.sourceFilename}
              </span>
            ) : null}
            <span>
              {rules.length} {rules.length === 1 ? 'rule' : 'rules'}
            </span>
          </div>
        </div>
      </div>

      <div
        role="group"
        aria-label="Filter rules by severity"
        className="flex flex-wrap items-center gap-1.5"
      >
        <Button
          type="button"
          size="sm"
          variant={severityFilter === 'all' ? 'primary' : 'secondary'}
          onClick={() => onSeverityFilterChange('all')}
        >
          All ({rules.length})
        </Button>
        {SEVERITY_ORDER.map((severity) => {
          const count = rules.filter(
            (rule) => rule.severity === severity,
          ).length
          return (
            <Button
              key={severity}
              type="button"
              size="sm"
              variant={severityFilter === severity ? 'primary' : 'secondary'}
              onClick={() => onSeverityFilterChange(severity)}
            >
              {SEVERITY_META[severity].label} ({count})
            </Button>
          )
        })}
      </div>

      {filteredRules.length === 0 ? (
        <EmptyState
          title="No matching rules"
          body="No rules in this playbook match the selected position filter."
        />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <THead>
              <TR>
                <TH>Clause area</TH>
                <TH>Position</TH>
                <TH>Guidance &amp; sample clause</TH>
                <TH>Source citation</TH>
              </TR>
            </THead>
            <TBody>
              {filteredRules.map((rule) => {
                const meta = SEVERITY_META[rule.severity]
                return (
                  <TR key={rule.id}>
                    <TD className="align-top font-medium text-ink">
                      {rule.clauseArea}
                    </TD>
                    <TD className="align-top">
                      <div className="flex flex-col items-start gap-1.5">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                        <span className="text-meta text-ink">
                          {rule.position}
                        </span>
                        {rule.escalationOwner ? (
                          <span className="text-caption text-subtle">
                            Escalate to: {rule.escalationOwner}
                          </span>
                        ) : null}
                      </div>
                    </TD>
                    <TD className="align-top">
                      <p className="text-meta text-muted">{rule.guidance}</p>
                      {rule.sampleClause ? (
                        <blockquote className="mt-2 rounded-md border border-line bg-surface-subtle px-3 py-2 text-caption text-ink">
                          {rule.sampleClause}
                        </blockquote>
                      ) : null}
                    </TD>
                    <TD className="align-top">
                      <Badge tone="brand">
                        <BookOpen size={12} aria-hidden />
                        {rule.sourceReference}
                      </Badge>
                    </TD>
                  </TR>
                )
              })}
            </TBody>
          </Table>
        </div>
      )}
    </div>
  )
}
