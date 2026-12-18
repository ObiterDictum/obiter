import {
  Badge,
  Button,
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Select,
  useToast,
  type ButtonSize,
} from '@obiter/ui'
import { ShieldCheck } from '@obiter/ui/icons'
import type { EthicalWallEntry } from '@obiter/contracts'
import { useState } from 'react'
import { ApiError } from '../api'
import {
  useCreateEthicalWall,
  useLiftEthicalWall,
  useMatterEthicalWalls,
} from '../ethical-walls'
import { formatDateTime } from '../format'
import type { MatterRecord } from '../matters'
import { useOrganisationMembers } from '../organisation-membership'
import { ErrorNotice } from './settings-fields'

export function MatterEthicalWallsControls({
  matter,
  organisationId,
  currentUserId,
  canLift,
  size = 'md',
}: {
  matter: MatterRecord
  organisationId: string | null
  currentUserId: string
  canLift: boolean
  size?: ButtonSize
}) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button
        variant="ghost"
        size={size}
        iconStart={<ShieldCheck size={16} />}
        onClick={() => setOpen(true)}
      >
        Ethical walls
      </Button>
      <MatterEthicalWallsDialog
        matter={matter}
        organisationId={organisationId}
        currentUserId={currentUserId}
        canLift={canLift}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  )
}

function MatterEthicalWallsDialog({
  matter,
  organisationId,
  currentUserId,
  canLift,
  open,
  onOpenChange,
}: {
  matter: MatterRecord
  organisationId: string | null
  currentUserId: string
  canLift: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { toast } = useToast()
  const wallsQuery = useMatterEthicalWalls(matter.id, { enabled: open })
  const membersQuery = useOrganisationMembers(organisationId ?? '', {
    enabled: open && organisationId !== null,
  })
  const createWall = useCreateEthicalWall(matter.id)
  const liftWall = useLiftEthicalWall(matter.id)

  const [selectedUserId, setSelectedUserId] = useState('')
  const [reason, setReason] = useState('')
  const [liftingId, setLiftingId] = useState<string | null>(null)
  const [liftReason, setLiftReason] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const walls = wallsQuery.data?.walls ?? []
  const activeWalls = walls.filter((wall) => wall.liftedAt === null)
  const liftedWalls = walls.filter((wall) => wall.liftedAt !== null)
  const activeBlockedIds = new Set(
    activeWalls.map((wall) => wall.blockedUserId),
  )

  const eligibleMembers = (membersQuery.data ?? []).filter(
    (member) => member.id !== currentUserId && !activeBlockedIds.has(member.id),
  )

  const memberOptions = eligibleMembers.map((member) => ({
    value: member.id,
    label: member.name ? `${member.name} (${member.email})` : member.email,
  }))

  async function handleAddWall(event: React.FormEvent) {
    event.preventDefault()
    if (!selectedUserId || reason.trim().length === 0) return
    setErrorMessage(null)
    try {
      await createWall.mutateAsync({
        blockedUserId: selectedUserId,
        reason: reason.trim(),
      })
      setSelectedUserId('')
      setReason('')
      toast({
        tone: 'success',
        title: 'Ethical wall erected',
        description:
          'Access to this matter has been revoked across documents, search, and agent runs.',
      })
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : 'Could not erect the ethical wall. Please try again.',
      )
    }
  }

  async function handleLiftWall(wallId: string) {
    if (liftReason.trim().length === 0) return
    setErrorMessage(null)
    try {
      await liftWall.mutateAsync({ wallId, reason: liftReason.trim() })
      setLiftingId(null)
      setLiftReason('')
      toast({
        tone: 'success',
        title: 'Ethical wall lifted',
        description:
          'The barrier has been lifted and logged to the audit trail.',
      })
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : 'Could not lift the ethical wall. Please try again.',
      )
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <div className="flex items-start justify-between gap-4">
          <div>
            <DialogTitle>Ethical walls</DialogTitle>
            <DialogDescription>
              Information barriers on {matter.name}. Blocked members are denied
              access across matters, documents, search, and agent runs,
              superseding organisation roles and prior shares.
            </DialogDescription>
          </div>
          <DialogCloseButton />
        </div>

        <div className="mt-4 flex flex-col gap-5">
          {errorMessage ? <ErrorNotice message={errorMessage} /> : null}

          <form
            onSubmit={(event) => void handleAddWall(event)}
            className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-3.5"
          >
            <p className="text-caption font-medium text-ink">
              Add information barrier
            </p>
            <Select
              aria-label="Member to wall off"
              placeholder={
                memberOptions.length === 0
                  ? 'No eligible members available'
                  : 'Select an organisation member'
              }
              options={memberOptions}
              value={selectedUserId}
              onValueChange={(value) => setSelectedUserId(value ?? '')}
              disabled={memberOptions.length === 0 || createWall.isPending}
            />
            <textarea
              aria-label="Reason for ethical wall"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Record the conflict or regulatory reason (required for audit trail)"
              rows={2}
              maxLength={500}
              className="w-full rounded-sm border border-line bg-paper px-3 py-2 text-body text-ink placeholder:text-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            />
            <div className="flex justify-end">
              <Button
                type="submit"
                size="sm"
                loading={createWall.isPending}
                disabled={!selectedUserId || reason.trim().length === 0}
              >
                Erect ethical wall
              </Button>
            </div>
          </form>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h3 className="text-caption font-medium text-ink">
                Active barriers
              </h3>
              <span className="text-caption text-subtle">
                {activeWalls.length} active
              </span>
            </div>

            {wallsQuery.isPending ? (
              <p className="text-meta text-subtle">Loading ethical walls…</p>
            ) : wallsQuery.isError ? (
              <ErrorNotice message="Could not load ethical walls for this matter." />
            ) : activeWalls.length === 0 ? (
              <p className="text-meta text-muted">
                No active ethical walls on this matter.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {activeWalls.map((wall) => (
                  <ActiveWallRow
                    key={wall.id}
                    wall={wall}
                    canLift={canLift}
                    isLifting={liftingId === wall.id}
                    liftReason={liftReason}
                    pending={liftWall.isPending}
                    onStartLift={() => {
                      setLiftingId(wall.id)
                      setLiftReason('')
                    }}
                    onCancelLift={() => {
                      setLiftingId(null)
                      setLiftReason('')
                    }}
                    onLiftReasonChange={setLiftReason}
                    onConfirmLift={() => void handleLiftWall(wall.id)}
                  />
                ))}
              </ul>
            )}
          </div>

          {liftedWalls.length > 0 ? (
            <div className="flex flex-col gap-2 border-t border-line pt-3">
              <h3 className="text-caption font-medium text-subtle">
                Previously lifted ({liftedWalls.length})
              </h3>
              <ul className="flex flex-col gap-1.5">
                {liftedWalls.map((wall) => (
                  <li
                    key={wall.id}
                    className="rounded-sm border border-line bg-surface px-3 py-2 text-caption text-muted"
                  >
                    <span className="font-medium text-ink">
                      {wall.blockedUserName ??
                        wall.blockedUserEmail ??
                        wall.blockedUserId}
                    </span>{' '}
                    — lifted{' '}
                    {wall.liftedAt ? formatDateTime(wall.liftedAt) : ''}
                    {wall.liftReason ? ` (${wall.liftReason})` : ''}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function ActiveWallRow({
  wall,
  canLift,
  isLifting,
  liftReason,
  pending,
  onStartLift,
  onCancelLift,
  onLiftReasonChange,
  onConfirmLift,
}: {
  wall: EthicalWallEntry
  canLift: boolean
  isLifting: boolean
  liftReason: string
  pending: boolean
  onStartLift: () => void
  onCancelLift: () => void
  onLiftReasonChange: (value: string) => void
  onConfirmLift: () => void
}) {
  return (
    <li className="flex flex-col gap-2 rounded-sm border border-line bg-surface px-3.5 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-body font-medium text-ink">
              {wall.blockedUserName ??
                wall.blockedUserEmail ??
                wall.blockedUserId}
            </span>
            <Badge tone="danger">Blocked</Badge>
          </div>
          {wall.blockedUserEmail && wall.blockedUserName ? (
            <p className="text-caption text-subtle">{wall.blockedUserEmail}</p>
          ) : null}
          <p className="mt-1 text-caption text-muted">{wall.reason}</p>
          <p className="mt-0.5 text-caption text-subtle">
            Erected {formatDateTime(wall.createdAt)}
          </p>
        </div>
        {canLift && !isLifting ? (
          <Button variant="secondary" size="sm" onClick={onStartLift}>
            Lift wall
          </Button>
        ) : null}
      </div>

      {isLifting ? (
        <div className="flex flex-col gap-2 border-t border-line pt-2">
          <input
            type="text"
            aria-label="Reason for lifting ethical wall"
            value={liftReason}
            onChange={(event) => onLiftReasonChange(event.target.value)}
            placeholder="Reason for lifting this barrier (required)"
            maxLength={500}
            className="w-full rounded-sm border border-line bg-paper px-2.5 py-1.5 text-caption text-ink placeholder:text-subtle"
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={onCancelLift}>
              Cancel
            </Button>
            <Button
              variant="secondary"
              size="sm"
              loading={pending}
              disabled={liftReason.trim().length === 0}
              onClick={onConfirmLift}
            >
              Confirm lift
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  )
}
