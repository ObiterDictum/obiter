import {
  Badge,
  Button,
  Select,
  Skeleton,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  type BadgeTone,
} from '@obiter/ui'
import { Fragment, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  memberModuleEffectSchema,
  memberModulePermissionUpdateInputSchema,
  type MeResponse,
  type MemberModuleEffect,
  type MemberModulePermissionUpdateInput,
  type ModuleId,
  type OrganisationMember,
  type UserLicenseStatusKind,
  type UserRole,
} from '@obiter/contracts'
import { ApiError, apiFetch } from '../api'
import {
  useOrganisationMembers,
  useUpdateOrganisationMemberRole,
} from '../organisation-membership'
import { initialsOf } from '../format'
import { ErrorNotice, SectionHeading, roleLabel } from './settings-fields'
import { DepartedMembersSection } from './settings-departed-members'
import { InviteMemberForm, PendingInvites } from './settings-invites'
import { MODULE_CATALOGUE, MODULE_ORDER } from './settings-modules'
import { RemoveMemberDialog } from './remove-member-dialog'

const ROLE_OPTIONS = [
  { value: 'admin', label: 'Admin' },
  { value: 'member', label: 'Member' },
]

const LICENSE_STATUS_BADGES = {
  verified: { label: 'Verified', tone: 'success' },
  pending: { label: 'Pending', tone: 'info' },
  expired: { label: 'Expired', tone: 'warning' },
  revoked: { label: 'Revoked', tone: 'danger' },
  unverified: { label: 'Unverified', tone: 'neutral' },
} satisfies Record<UserLicenseStatusKind, { label: string; tone: BadgeTone }>

const MEMBER_MODULE_EFFECT_OPTIONS = [
  { value: 'inherit', label: 'Inherit' },
  { value: 'allow', label: 'Allow' },
  { value: 'deny', label: 'Deny' },
]

function MemberLicenseBadge({
  status,
}: {
  status: UserLicenseStatusKind | undefined
}) {
  const badge = LICENSE_STATUS_BADGES[status ?? 'unverified']
  return <Badge tone={badge.tone}>{badge.label}</Badge>
}

function formatMemberModuleError(cause: unknown): string {
  if (cause instanceof ApiError) {
    if (cause.code === 'seat_limit_reached') {
      return cause.message.trim().length > 0
        ? cause.message
        : 'Your organisation has reached its seat limit for this module.'
    }
    if (cause.message.trim().length > 0) return cause.message
  }
  return 'Could not update module access for this member.'
}

function overrideCountOf(member: OrganisationMember): number {
  return (
    member.moduleOverrides?.filter((entry) => entry.effect !== 'inherit')
      .length ?? 0
  )
}

function MemberModuleAccessPanel({
  organisationId,
  member,
  panelId,
}: {
  organisationId: string
  member: OrganisationMember
  panelId: string
}) {
  const queryClient = useQueryClient()
  const [actionError, setActionError] = useState<string | null>(null)
  const [pendingModuleId, setPendingModuleId] = useState<ModuleId | null>(null)

  const overrides = new Map<ModuleId, MemberModuleEffect>(
    (member.moduleOverrides ?? []).map((entry) => [
      entry.moduleId,
      entry.effect,
    ]),
  )

  const updateModuleAccess = useMutation({
    mutationFn: async ({
      moduleId,
      input,
    }: {
      moduleId: ModuleId
      input: MemberModulePermissionUpdateInput
    }) => {
      const body = memberModulePermissionUpdateInputSchema.parse(input)
      await apiFetch(
        `/api/organisations/members/${member.id}/modules/${moduleId}`,
        { method: 'PUT', body: JSON.stringify(body) },
      )
    },
    onMutate: ({ moduleId }) => {
      setActionError(null)
      setPendingModuleId(moduleId)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['organisation-members', organisationId],
      })
      void queryClient.invalidateQueries({
        queryKey: ['organisation-modules', organisationId],
      })
      void queryClient.invalidateQueries({ queryKey: ['current-user'] })
    },
    onError: (cause) => {
      setActionError(formatMemberModuleError(cause))
    },
    onSettled: () => setPendingModuleId(null),
  })

  return (
    <div id={panelId} className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <p className="text-item text-ink">Module access for {member.name}</p>
        <p className="text-caption text-muted">
          Override organisation defaults for individual modules. Inherit follows
          your organisation's module settings.
        </p>
      </div>
      {actionError ? <ErrorNotice message={actionError} /> : null}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {MODULE_ORDER.map((moduleId) => {
          const [label] = MODULE_CATALOGUE[moduleId]
          const currentEffect = overrides.get(moduleId) ?? 'inherit'
          const isBusy =
            updateModuleAccess.isPending && pendingModuleId === moduleId
          return (
            <div
              key={moduleId}
              className="flex items-center justify-between gap-3 rounded-sm border border-line bg-raised px-3 py-2"
            >
              <span className="text-meta text-ink">{label}</span>
              <Select
                ariaLabel={`Module access for ${member.name}: ${label}`}
                size="compact"
                className="w-28"
                options={MEMBER_MODULE_EFFECT_OPTIONS}
                value={currentEffect}
                disabled={isBusy}
                onValueChange={(next) => {
                  const parsed = memberModuleEffectSchema.safeParse(next)
                  if (parsed.success && parsed.data !== currentEffect) {
                    updateModuleAccess.mutate({
                      moduleId,
                      input: { effect: parsed.data },
                    })
                  }
                }}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function MembersSection({
  me,
  active,
}: {
  me: MeResponse
  active: boolean
}) {
  const organisation = me.organisation
  const role = me.user.role
  if (!organisation || !role) return null
  return (
    <MembersPanel
      organisationId={organisation.id}
      role={role}
      selfId={me.user.id}
      active={active}
    />
  )
}

function MembersPanel({
  organisationId,
  role,
  selfId,
  active,
}: {
  organisationId: string
  role: UserRole
  selfId: string
  active: boolean
}) {
  const isOwner = role === 'owner'
  const canManage = isOwner || role === 'admin'
  const members = useOrganisationMembers(organisationId, { enabled: active })
  const updateRole = useUpdateOrganisationMemberRole(organisationId)
  const [removing, setRemoving] = useState<OrganisationMember | null>(null)
  const [expandedMemberId, setExpandedMemberId] = useState<string | null>(null)
  const columnCount = 3 + (canManage ? 1 : 0) + (isOwner ? 1 : 0)

  return (
    <section
      hidden={!active}
      aria-label="Members"
      className="flex flex-col gap-8"
    >
      {removing ? (
        <RemoveMemberDialog
          organisationId={organisationId}
          member={removing}
          selfId={selfId}
          onClose={() => setRemoving(null)}
        />
      ) : null}

      <div className="flex flex-col gap-6">
        <SectionHeading
          id="settings-members-heading"
          level="h3"
          title="People"
          description={
            canManage
              ? 'Everyone who can sign in to your organisation.'
              : 'Everyone who can sign in to your organisation. Only owners and admins can manage members.'
          }
        />
        {members.isPending ? (
          <Skeleton className="h-24" />
        ) : members.isError ? (
          <ErrorNotice message="Could not load your organisation's members." />
        ) : members.data && members.data.length > 0 ? (
          <div className="flex flex-col gap-3">
            {updateRole.isError ? (
              <ErrorNotice
                message={
                  updateRole.error instanceof Error
                    ? updateRole.error.message
                    : 'Could not update that role.'
                }
              />
            ) : null}
            <div className="overflow-x-auto">
              <Table className="min-w-[40rem]">
                <THead>
                  <TR>
                    <TH>Member</TH>
                    <TH>Licence</TH>
                    <TH>Role</TH>
                    {canManage ? <TH>Module access</TH> : null}
                    {isOwner ? <TH align="end">Remove</TH> : null}
                  </TR>
                </THead>
                <TBody>
                  {members.data.map((member) => {
                    const isExpanded = expandedMemberId === member.id
                    const panelId = `member-modules-${member.id}`
                    const overridesCount = overrideCountOf(member)
                    return (
                      <Fragment key={member.id}>
                        <TR>
                          <TD>
                            <span className="flex items-center gap-3">
                              <span
                                aria-hidden="true"
                                className="grid size-7 shrink-0 place-items-center rounded-pill bg-fill text-caption text-muted"
                              >
                                {initialsOf(member.name)}
                              </span>
                              <span className="min-w-0">
                                <span className="block truncate text-item text-ink">
                                  {member.name}
                                </span>
                                <span className="block truncate text-caption text-subtle">
                                  {member.email}
                                </span>
                              </span>
                            </span>
                          </TD>
                          <TD>
                            <MemberLicenseBadge
                              status={member.licenseStatus?.status}
                            />
                          </TD>
                          <TD>
                            {isOwner &&
                            (member.role === 'admin' ||
                              member.role === 'member') ? (
                              <Select
                                ariaLabel={`Role for ${member.name}`}
                                size="compact"
                                className="w-32"
                                options={ROLE_OPTIONS}
                                value={member.role}
                                disabled={updateRole.isPending}
                                onValueChange={(value) => {
                                  if (value === 'admin' || value === 'member') {
                                    updateRole.mutate({
                                      userId: member.id,
                                      role: value,
                                    })
                                  }
                                }}
                              />
                            ) : (
                              roleLabel(member.role)
                            )}
                          </TD>
                          {canManage ? (
                            <TD>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                aria-expanded={isExpanded}
                                aria-controls={panelId}
                                aria-label={`Module access for ${member.name}`}
                                onClick={() =>
                                  setExpandedMemberId((current) =>
                                    current === member.id ? null : member.id,
                                  )
                                }
                              >
                                {isExpanded
                                  ? 'Hide'
                                  : overridesCount > 0
                                    ? `Manage (${overridesCount})`
                                    : 'Manage'}
                              </Button>
                            </TD>
                          ) : null}
                          {isOwner ? (
                            <TD className="text-end">
                              {member.id === selfId ||
                              member.role === 'owner' ? (
                                <span className="text-subtle">—</span>
                              ) : (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setRemoving(member)}
                                >
                                  Remove
                                </Button>
                              )}
                            </TD>
                          ) : null}
                        </TR>
                        {canManage && isExpanded ? (
                          <TR className="h-auto bg-fill/40 hover:bg-fill/40">
                            <TD colSpan={columnCount}>
                              <MemberModuleAccessPanel
                                organisationId={organisationId}
                                member={member}
                                panelId={panelId}
                              />
                            </TD>
                          </TR>
                        ) : null}
                      </Fragment>
                    )
                  })}
                </TBody>
              </Table>
            </div>
          </div>
        ) : (
          <p className="text-meta text-muted">No members to show.</p>
        )}
      </div>

      {canManage ? (
        <>
          <div className="flex flex-col gap-6 border-t border-line pt-8">
            <SectionHeading
              id="settings-invite-heading"
              level="h3"
              title="Invite a member"
              description="Send an email invitation to join your organisation."
            />
            <InviteMemberForm organisationId={organisationId} role={role} />
          </div>

          <div className="flex flex-col gap-6 border-t border-line pt-8">
            <SectionHeading
              id="settings-invites-heading"
              level="h3"
              title="Pending invites"
              description="Invitations sent but not yet accepted."
            />
            <PendingInvites organisationId={organisationId} active={active} />
          </div>

          {role === 'owner' ? (
            <DepartedMembersSection
              organisationId={organisationId}
              selfId={selfId}
              active={active}
            />
          ) : null}
        </>
      ) : null}
    </section>
  )
}
