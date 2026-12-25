import {
  Button,
  Dialog,
  DialogClose,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Select,
} from '@obiter/ui'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  restoreArchivedPrivateItemRequestSchema,
  type ArchivedPrivateItem,
} from '@obiter/contracts'
import { useState } from 'react'
import { ApiError, apiFetch } from '../api'
import { mattersKeys } from '../matters'
import { useOrganisationMembers } from '../organisation-membership'
import { ErrorNotice } from './settings-fields'

export function RestoreArchivedItemDialog({
  organisationId,
  selfId,
  archive,
  departedUserId,
  onClose,
  onRestored,
}: {
  organisationId: string
  selfId: string
  archive: ArchivedPrivateItem
  departedUserId: string
  onClose: () => void
  onRestored: (message: string) => void
}) {
  const queryClient = useQueryClient()
  const members = useOrganisationMembers(organisationId)
  const [targetUserId, setTargetUserId] = useState('')
  const [error, setError] = useState<string | null>(null)

  const restore = useMutation({
    mutationFn: async (input: { archiveId: string; targetUserId: string }) => {
      const body = restoreArchivedPrivateItemRequestSchema.parse({
        targetUserId: input.targetUserId,
      })
      await apiFetch(
        `/api/organisations/departed-members/archives/${input.archiveId}/restore`,
        {
          method: 'POST',
          body: JSON.stringify(body),
        },
      )
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['organisation-departed-members', organisationId],
        }),
        queryClient.invalidateQueries({ queryKey: mattersKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['matter-shares'] }),
        queryClient.invalidateQueries({ queryKey: ['member-owned-matters'] }),
      ])
    },
  })

  const candidates = (members.data ?? []).filter(
    (member) => member.id !== departedUserId && member.id !== selfId,
  )
  const selected =
    candidates.find((member) => member.id === targetUserId) ?? null
  const ready = members.isSuccess && selected !== null && !restore.isPending

  async function confirm() {
    if (!ready || !selected || restore.isPending) return
    setError(null)
    try {
      await restore.mutateAsync({
        archiveId: archive.id,
        targetUserId: selected.id,
      })
      onRestored(`Archived item restored to ${selected.name}.`)
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : 'Could not restore archived item.',
      )
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !restore.isPending) onClose()
      }}
    >
      <DialogContent size="md">
        <div className="flex items-start justify-between gap-4">
          <div>
            <DialogTitle>Restore archived item</DialogTitle>
            <DialogDescription>
              Choose an active member to receive “{archive.itemLabel}”. The item
              will be restored into their workspace.
            </DialogDescription>
          </div>
          <DialogCloseButton />
        </div>

        {error ? <ErrorNotice message={error} /> : null}

        {members.isPending ? <p>Loading active members…</p> : null}

        {members.isError ? (
          <>
            <ErrorNotice message="Could not load active members." />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void members.refetch()}
            >
              Retry
            </Button>
          </>
        ) : null}

        {members.isSuccess && candidates.length > 0 ? (
          <div className="mt-4">
            <Select
              label="Restore recipient"
              placeholder="Choose a recipient"
              value={selected?.id}
              disabled={restore.isPending}
              options={candidates.map((member) => ({
                value: member.id,
                label: `${member.name} · ${member.email}`,
              }))}
              onValueChange={(value) => setTargetUserId(value ?? '')}
            />
            <p className="mt-1 text-caption text-subtle">
              Only active members can receive archived work.
            </p>
          </div>
        ) : null}

        {members.isSuccess && candidates.length === 0 ? (
          <p className="mt-4 text-meta text-muted">
            No active members are available to receive archived work.
          </p>
        ) : null}

        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <DialogClose
            render={
              <Button variant="ghost" disabled={restore.isPending}>
                Cancel
              </Button>
            }
          />
          <Button
            type="button"
            disabled={!ready}
            loading={restore.isPending}
            onClick={() => void confirm()}
          >
            Restore to recipient
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
