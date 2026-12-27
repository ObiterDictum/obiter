import { useState } from 'react'
import type { OutputMode } from '@obiter/contracts'
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
  Select,
} from '@obiter/ui'
import { ApiError, useMattersList } from '@obiter/app-shell'
import { FolderOpen } from '@obiter/ui/icons'
import { useSaveToMatter } from './hooks'

function defaultName(outputMode: OutputMode) {
  return outputMode === 'pseudonymised'
    ? 'Pseudonymised document'
    : 'Redacted document'
}

function saveFailure(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 'conflict_detected')
      return 'This copy was returned to its original document, so it cannot be filed. Redact the document again to make a copy you can file.'
    if (error.code === 'redaction_return_unavailable')
      return 'This run is too old to file. Redact the document again to make a copy you can file.'
    if (error.status === 403)
      return 'You cannot save into that matter. Choose a matter you can edit.'
    if (error.status === 404)
      return 'This copy is no longer available. Redact the document again.'
    if (error.status === 400) return 'Choose a matter to save this copy into.'
  }
  return null
}

export function SaveToMatterDialog({
  runId,
  defaultMatter,
  outputMode,
  onOpenDocument,
  size,
}: {
  runId: string
  defaultMatter: { id: string; name: string } | null
  outputMode: OutputMode
  onOpenDocument?: (target: { matterId: string; documentId: string }) => void
  size?: 'sm'
}) {
  const [open, setOpen] = useState(false)
  const [matterId, setMatterId] = useState(defaultMatter?.id ?? '')
  const [name, setName] = useState(defaultName(outputMode))
  const matters = useMattersList({ enabled: open })
  const save = useSaveToMatter(runId)
  const saved = save.data
  const options = (matters.data ?? []).map((matter) => ({
    value: matter.id,
    label: matter.name,
  }))
  const elsewhere =
    defaultMatter !== null && matterId !== '' && matterId !== defaultMatter.id

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) save.reset()
      }}
    >
      <Button
        variant="secondary"
        size={size}
        onClick={() => setOpen(true)}
        iconStart={<FolderOpen size={16} aria-hidden="true" />}
      >
        Save to matter
      </Button>
      <DialogContent size="md">
        <DialogTitle>Save this copy to a matter</DialogTitle>
        <DialogDescription>
          The copy becomes a new document in the matter you choose. The original
          document and its versions are unchanged, and saving is recorded in the
          audit log.
        </DialogDescription>
        {saved ? (
          <div className="flex flex-col gap-3">
            <p
              className="rounded-lg bg-success-soft p-4 text-meta text-ink"
              role="status"
            >
              {saved.status === 'already_saved'
                ? 'This copy is already saved in that matter.'
                : `Saved as version ${String(saved.versionNumber)} of a new document in the matter.`}
            </p>
            <div className="flex justify-end gap-2">
              {onOpenDocument ? (
                <Button
                  variant="primary"
                  onClick={() =>
                    onOpenDocument({
                      matterId: saved.matterId,
                      documentId: saved.documentId,
                    })
                  }
                  iconStart={<FolderOpen size={16} aria-hidden="true" />}
                >
                  Open document
                </Button>
              ) : null}
              <DialogClose render={<Button variant="secondary">Done</Button>} />
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <Input
              label="Name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            {matters.isPending ? (
              <p className="text-meta text-muted">Loading matters…</p>
            ) : matters.error ? (
              <p className="text-meta text-danger" role="alert">
                Matters are unavailable, so this copy cannot be saved yet.{' '}
                {matters.error.message}
              </p>
            ) : options.length === 0 ? (
              <p className="text-meta text-muted">
                You have no matter to save this copy into yet. Create one first.
              </p>
            ) : (
              <Select
                label="Matter"
                placeholder="Choose a matter"
                value={matterId}
                onValueChange={(value) => setMatterId(value ?? '')}
                options={options}
              />
            )}
            {elsewhere ? (
              <p className="text-meta text-muted">
                People with access to that matter may be different.
              </p>
            ) : null}
            {save.error ? (
              <p className="text-meta text-danger" role="alert">
                {saveFailure(save.error) ??
                  `The copy was not saved. ${save.error.message}`}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <DialogClose render={<Button variant="ghost">Cancel</Button>} />
              <Button
                variant="primary"
                loading={save.isPending}
                disabled={!matterId || !name.trim() || save.isPending}
                onClick={() =>
                  save.mutate({
                    ...(matterId ? { matterId } : {}),
                    ...(name.trim() ? { name: name.trim() } : {}),
                  })
                }
              >
                Save to matter
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
