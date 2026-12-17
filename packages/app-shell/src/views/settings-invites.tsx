import {
  Button,
  Input,
  Select,
  Skeleton,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@obiter/ui'
import { Plus } from '@obiter/ui/icons'
import { useState, type FormEvent } from 'react'
import {
  memberModuleEffectSchema,
  userRoleSchema,
  type MemberModuleEffect,
  type MemberModuleOverride,
  type ModuleId,
  type UserRole,
} from '@obiter/contracts'
import { ApiError } from '../api'
import {
  useCreateOrganisationInvite,
  useOrganisationInvites,
  useRevokeOrganisationInvite,
} from '../organisation-membership'
import { formatDate } from '../format'
import { ErrorNotice, roleLabel } from './settings-fields'
import { MODULE_CATALOGUE, MODULE_ORDER } from './settings-modules'

const INVITE_MODULE_EFFECT_OPTIONS = [
  { value: 'inherit', label: 'Inherit' },
  { value: 'allow', label: 'Allow' },
  { value: 'deny', label: 'Deny' },
]

export function InviteMemberForm({
  organisationId,
  role,
}: {
  organisationId: string
  role: UserRole
}) {
  const invite = useCreateOrganisationInvite(organisationId)
  const [email, setEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<UserRole>('member')
  const [legalRoleAttested, setLegalRoleAttested] = useState(false)
  const [moduleEffects, setModuleEffects] = useState<
    Partial<Record<ModuleId, MemberModuleEffect>>
  >({})
  const [showModulePermissions, setShowModulePermissions] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const modulePermissions: MemberModuleOverride[] = MODULE_ORDER.flatMap(
    (moduleId) => {
      const effect = moduleEffects[moduleId]
      return effect === 'allow' || effect === 'deny'
        ? [{ moduleId, effect }]
        : []
    },
  )

  async function handleInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setActionError(null)
    try {
      await invite.mutateAsync({
        email: email.trim(),
        role: inviteRole,
        legalRoleAttested,
        ...(modulePermissions.length > 0 ? { modulePermissions } : {}),
      })
      setEmail('')
      setLegalRoleAttested(false)
      setModuleEffects({})
      setShowModulePermissions(false)
    } catch (cause) {
      setActionError(
        cause instanceof ApiError
          ? cause.message
          : 'Could not send the invite.',
      )
    }
  }

  return (
    <>
      {actionError ? <ErrorNotice message={actionError} /> : null}
      <form
        className="flex max-w-[480px] flex-col gap-3"
        onSubmit={handleInvite}
        noValidate
      >
        <Input
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => {
            setEmail(event.target.value)
            setActionError(null)
          }}
        />
        <Select
          label="Role"
          options={[
            { value: 'member', label: 'Member' },
            { value: 'admin', label: 'Admin' },
            ...(role === 'owner' ? [{ value: 'owner', label: 'Owner' }] : []),
          ]}
          value={inviteRole}
          onValueChange={(next) => {
            const parsed = userRoleSchema.safeParse(next)
            if (parsed.success) setInviteRole(parsed.data)
          }}
        />
        <p className="text-caption text-muted">
          Use their address on your organisation's verified email domain. Anyone
          else can request access themselves.
        </p>
        <label className="flex items-start gap-3 text-meta text-ink">
          <input
            type="checkbox"
            className="mt-0.5 size-4 shrink-0 accent-brand"
            checked={legalRoleAttested}
            onChange={(event) => {
              setLegalRoleAttested(event.target.checked)
              setActionError(null)
            }}
          />
          <span>
            <span className="block">
              Confirm this person works in a legal role here (optional): a legal
              professional, trainee, pupil, paralegal or other legal staff.
            </span>
            <span className="mt-1 block text-caption text-muted">
              Leave unchecked to invite non-legal staff. They can join your
              organisation without Find Case Law access.
            </span>
          </span>
        </label>
        <div className="flex flex-col gap-2">
          <div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={showModulePermissions}
              aria-controls="invite-module-permissions"
              onClick={() => setShowModulePermissions((open) => !open)}
            >
              {modulePermissions.length > 0
                ? `Module permissions (${modulePermissions.length} customised)`
                : 'Module permissions (optional)'}
            </Button>
          </div>
          {showModulePermissions ? (
            <div
              id="invite-module-permissions"
              className="flex flex-col gap-2 rounded-md border border-line bg-fill/40 p-3"
            >
              <p className="text-caption text-muted">
                Optionally pre-allow or pre-deny specific modules for this
                invite. Untouched modules inherit your organisation's defaults.
              </p>
              <div className="flex flex-col gap-1.5">
                {MODULE_ORDER.map((moduleId) => {
                  const [label] = MODULE_CATALOGUE[moduleId]
                  const currentEffect = moduleEffects[moduleId] ?? 'inherit'
                  return (
                    <div
                      key={moduleId}
                      className="flex items-center justify-between gap-3 rounded-sm border border-line bg-raised px-3 py-1.5"
                    >
                      <span className="text-meta text-ink">{label}</span>
                      <Select
                        ariaLabel={`Initial module access for ${label}`}
                        size="compact"
                        className="w-28"
                        options={INVITE_MODULE_EFFECT_OPTIONS}
                        value={currentEffect}
                        onValueChange={(next) => {
                          const parsed =
                            memberModuleEffectSchema.safeParse(next)
                          if (!parsed.success) return
                          setActionError(null)
                          setModuleEffects((previous) => {
                            if (parsed.data === 'inherit') {
                              const nextEffects = { ...previous }
                              delete nextEffects[moduleId]
                              return nextEffects
                            }
                            return { ...previous, [moduleId]: parsed.data }
                          })
                        }}
                      />
                    </div>
                  )
                })}
              </div>
            </div>
          ) : null}
        </div>
        <div>
          <Button
            type="submit"
            loading={invite.isPending}
            disabled={email.trim().length === 0 || invite.isPending}
            iconStart={<Plus size={16} aria-hidden />}
          >
            Send invite
          </Button>
        </div>
      </form>
    </>
  )
}

export function PendingInvites({
  organisationId,
  active,
}: {
  organisationId: string
  active: boolean
}) {
  const invites = useOrganisationInvites(organisationId, { enabled: active })
  const revoke = useRevokeOrganisationInvite(organisationId)
  const [actionError, setActionError] = useState<string | null>(null)

  async function handleRevoke(inviteId: string) {
    setActionError(null)
    try {
      await revoke.mutateAsync(inviteId)
    } catch (cause) {
      setActionError(
        cause instanceof ApiError
          ? cause.message
          : 'Could not revoke the invite.',
      )
    }
  }

  return (
    <>
      {actionError ? <ErrorNotice message={actionError} /> : null}
      {invites.isPending ? (
        <Skeleton className="h-16" />
      ) : invites.isError ? (
        <ErrorNotice message="Could not load pending invites." />
      ) : invites.data && invites.data.length > 0 ? (
        <div className="overflow-x-auto">
          <Table className="min-w-[32rem]">
            <THead>
              <TR>
                <TH>Email</TH>
                <TH>Role</TH>
                <TH>Sent</TH>
                <TH align="end"> </TH>
              </TR>
            </THead>
            <TBody>
              {invites.data.map((pending) => (
                <TR key={pending.id}>
                  <TD className="truncate">{pending.email}</TD>
                  <TD>{roleLabel(pending.role)}</TD>
                  <TD className="text-muted">
                    {formatDate(pending.createdAt)}
                  </TD>
                  <TD className="text-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      loading={revoke.isPending}
                      onClick={() => void handleRevoke(pending.id)}
                    >
                      Revoke
                    </Button>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      ) : (
        <p className="text-meta text-muted">No pending invites.</p>
      )}
    </>
  )
}
