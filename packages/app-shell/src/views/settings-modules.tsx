import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  LICENSE_BOUND_MODULE_IDS,
  defaultMemberAccessSchema,
  organisationModuleUpdateInputSchema,
  organisationModulesListResponseSchema,
  type MeResponse,
  type ModuleId,
  type ModuleInstallStatus,
  type OrganisationModule,
  type OrganisationModuleUpdateInput,
} from '@obiter/contracts'
import {
  Badge,
  EmptyState,
  Select,
  Skeleton,
  Switch,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  type BadgeTone,
} from '@obiter/ui'
import { ApiError, apiFetch, apiFetchValidated, isApiNotFound } from '../api'
import { ErrorNotice, SectionHeading } from './settings-fields'

export const MODULE_ORDER: readonly ModuleId[] = [
  'matters',
  'legislation',
  'case_law',
  'authority_map',
  'verify',
  'redact',
  'agent',
  'word_addin',
  'inbox',
  'playbooks',
  'tabular_review',
]

export const MODULE_CATALOGUE = {
  matters: ['Matters', 'Workspaces, documents and matter collaboration.'],
  legislation: ['Legislation', 'UK statutory law search and reader.'],
  case_law: ['Case law', 'Find Case Law search and judgment reader.'],
  authority_map: [
    'Authority map',
    'Citation graph and judicial treatment analysis.',
  ],
  verify: ['Verify', 'Citation and proposition verification for drafts.'],
  redact: ['Redact', 'Document redaction and pseudonymisation.'],
  agent: ['Agent', 'AI assistant and connected tool integrations.'],
  word_addin: [
    'Word add-in',
    'Microsoft Word integration for drafting and verification.',
  ],
  inbox: ['Inbox', 'Incoming matter messages and triage.'],
  playbooks: [
    'Playbooks',
    'Reusable review checklists and drafting standards.',
  ],
  tabular_review: [
    'Tabular review',
    'Structured multi-document extraction tables.',
  ],
} satisfies Record<ModuleId, readonly [label: string, description: string]>

const STATUS_BADGES = {
  active: { label: 'Active', tone: 'success' },
  trialing: { label: 'Trial', tone: 'info' },
  past_due: { label: 'Past due', tone: 'warning' },
  grace: { label: 'Grace period', tone: 'warning' },
  disabled: { label: 'Disabled', tone: 'neutral' },
} satisfies Record<ModuleInstallStatus, { label: string; tone: BadgeTone }>

const DEFAULT_ACCESS_OPTIONS = [
  { value: 'allow', label: 'Allow by default' },
  { value: 'deny', label: 'Deny by default' },
]

const LICENSE_BOUND_SET = new Set<ModuleId>(LICENSE_BOUND_MODULE_IDS)

function organisationModulesKey(organisationId: string) {
  return ['organisation-modules', organisationId] as const
}

function sortModules(modules: OrganisationModule[]): OrganisationModule[] {
  const rank = new Map<ModuleId, number>(
    MODULE_ORDER.map((id, index) => [id, index]),
  )
  return [...modules].sort(
    (left, right) =>
      (rank.get(left.moduleId) ?? MODULE_ORDER.length) -
      (rank.get(right.moduleId) ?? MODULE_ORDER.length),
  )
}

function formatSeatUsage(module: OrganisationModule): string {
  return module.seatLimit === null
    ? `${module.seatsUsed} / Unlimited`
    : `${module.seatsUsed} / ${module.seatLimit}`
}

export function ModulesSection({
  me,
  active,
}: {
  me: MeResponse
  active: boolean
}) {
  const organisation = me.organisation
  const role = me.user.role
  if (!organisation || (role !== 'owner' && role !== 'admin')) return null
  return <ModulesPanel organisationId={organisation.id} active={active} />
}

function ModulesPanel({
  organisationId,
  active,
}: {
  organisationId: string
  active: boolean
}) {
  const queryClient = useQueryClient()
  const [actionError, setActionError] = useState<string | null>(null)
  const [pendingModuleId, setPendingModuleId] = useState<ModuleId | null>(null)

  const modulesQuery = useQuery({
    queryKey: organisationModulesKey(organisationId),
    queryFn: async () => {
      const response = await apiFetchValidated(
        `/api/organisations/${organisationId}/modules`,
        organisationModulesListResponseSchema,
      )
      return sortModules(response.modules)
    },
    enabled: active,
    retry: (count, error) => !isApiNotFound(error) && count < 1,
  })

  const updateModule = useMutation({
    mutationFn: async ({
      moduleId,
      input,
    }: {
      moduleId: ModuleId
      input: OrganisationModuleUpdateInput
    }) => {
      const body = organisationModuleUpdateInputSchema.parse(input)
      await apiFetch(
        `/api/organisations/${organisationId}/modules/${moduleId}`,
        { method: 'PATCH', body: JSON.stringify(body) },
      )
    },
    onMutate: ({ moduleId }) => {
      setActionError(null)
      setPendingModuleId(moduleId)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: organisationModulesKey(organisationId),
      })
      void queryClient.invalidateQueries({ queryKey: ['current-user'] })
    },
    onError: (cause) => {
      setActionError(
        cause instanceof ApiError
          ? cause.message
          : 'Could not update module settings.',
      )
    },
    onSettled: () => setPendingModuleId(null),
  })

  return (
    <section
      hidden={!active}
      aria-label="Modules"
      className="flex flex-col gap-6"
    >
      <SectionHeading
        id="settings-modules-heading"
        level="h3"
        title="Organisation modules"
        description="Enable or disable modules for your organisation, set default member access, and review seat usage. License-bound modules still require verified legal-professional eligibility for each member."
      />

      {actionError ? <ErrorNotice message={actionError} /> : null}

      {modulesQuery.isPending ? (
        <Skeleton className="h-40" />
      ) : modulesQuery.isError && isApiNotFound(modulesQuery.error) ? (
        <EmptyState
          title="Module controls are not available yet"
          body="Organisation module management is not enabled on this server yet. Controls will appear here once the update is deployed."
        />
      ) : modulesQuery.isError ? (
        <ErrorNotice
          message={
            modulesQuery.error instanceof ApiError
              ? modulesQuery.error.message
              : 'Could not load organisation modules.'
          }
        />
      ) : modulesQuery.data.length === 0 ? (
        <EmptyState
          title="No modules configured"
          body="No modules are currently registered for your organisation."
        />
      ) : (
        <div className="overflow-x-auto">
          <Table className="min-w-[46rem]">
            <THead>
              <TR>
                <TH>Module</TH>
                <TH>Status</TH>
                <TH>Seats</TH>
                <TH>Default member access</TH>
                <TH align="end">Enabled</TH>
              </TR>
            </THead>
            <TBody>
              {modulesQuery.data.map((item) => {
                const [label, description] = MODULE_CATALOGUE[item.moduleId]
                const statusBadge = STATUS_BADGES[item.status]
                const isBusy =
                  updateModule.isPending && pendingModuleId === item.moduleId
                return (
                  <TR key={item.moduleId}>
                    <TD>
                      <div className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-item text-ink">{label}</span>
                          {LICENSE_BOUND_SET.has(item.moduleId) ? (
                            <Badge tone="warning">
                              Verified legal-professional eligibility required
                            </Badge>
                          ) : null}
                        </div>
                        <span className="text-caption text-subtle">
                          {description}
                        </span>
                      </div>
                    </TD>
                    <TD>
                      <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
                    </TD>
                    <TD className="whitespace-nowrap text-muted">
                      {formatSeatUsage(item)}
                    </TD>
                    <TD>
                      <Select
                        ariaLabel={`Default member access for ${label}`}
                        size="compact"
                        className="w-40"
                        options={DEFAULT_ACCESS_OPTIONS}
                        value={item.defaultMemberAccess}
                        disabled={isBusy}
                        onValueChange={(next) => {
                          const parsed =
                            defaultMemberAccessSchema.safeParse(next)
                          if (parsed.success) {
                            updateModule.mutate({
                              moduleId: item.moduleId,
                              input: { defaultMemberAccess: parsed.data },
                            })
                          }
                        }}
                      />
                    </TD>
                    <TD className="text-end">
                      <Switch
                        label={`Enable ${label}`}
                        checked={item.status !== 'disabled'}
                        disabled={isBusy}
                        onCheckedChange={(checked) =>
                          updateModule.mutate({
                            moduleId: item.moduleId,
                            input: { enabled: checked },
                          })
                        }
                      />
                    </TD>
                  </TR>
                )
              })}
            </TBody>
          </Table>
        </div>
      )}
    </section>
  )
}
