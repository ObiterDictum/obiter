import type { useScriboDrafts } from './use-scribo-drafts'
import { Button } from '@obiter/ui'
import { ApiError } from '../../api'
import { ScriboDraftReview } from './scribo-draft-review'
import { WorkspaceBanner } from './workspace-chrome'

export function ScriboWorkspaceNotices({
  tooLarge,
  memoryOnly,
  isPending,
  error,
  editingLost,
  newer,
  unplaced,
  conflict,
  waiting,
  drafts,
  openDraftId,
  onOpenDraftChange,
  onOpenNewer,
  onReload,
  documentId,
  disabled,
  decisionError,
  notices,
}: {
  tooLarge: boolean
  memoryOnly: boolean
  isPending: boolean
  error: unknown
  editingLost: boolean
  newer: boolean
  unplaced: boolean
  conflict: boolean
  waiting: boolean
  drafts: ReturnType<typeof useScriboDrafts>
  openDraftId: string | undefined
  onOpenDraftChange: (open: boolean, draftId: string) => void
  onOpenNewer: () => void
  onReload: () => void
  documentId: string
  disabled: boolean
  decisionError: string | null
  notices: readonly string[]
}) {
  const recovery = drafts.recovery
  const hasNotice =
    tooLarge ||
    memoryOnly ||
    (!isPending && (newer || conflict)) ||
    waiting ||
    error ||
    editingLost ||
    decisionError ||
    notices.length > 0
  return (
    <>
      {hasNotice ? (
        <div className="flex shrink-0 flex-col gap-2 px-3 py-2">
          {tooLarge ? (
            <WorkspaceBanner
              tone="warning"
              role="alert"
              body="This draft exceeds 10,000 edits. Copy your work and undo some changes before saving in smaller groups."
            />
          ) : null}
          {memoryOnly ? (
            <WorkspaceBanner
              tone="warning"
              role="alert"
              body="This browser cannot store your draft. Keep this tab open until you save."
            />
          ) : null}
          {!isPending && (newer || conflict) ? (
            <WorkspaceBanner
              tone="warning"
              role="alert"
              body={
                unplaced
                  ? 'Your save worked. What you changed during it is still here, but needs review before it can be saved.'
                  : 'Someone saved a newer version. Your edits are still here. Review them before reapplying.'
              }
            >
              {newer ? (
                <Button size="sm" onClick={onOpenNewer}>
                  Open newer version to review
                </Button>
              ) : (
                <Button size="sm" onClick={onReload}>
                  Load newer version
                </Button>
              )}
            </WorkspaceBanner>
          ) : waiting ? (
            <WorkspaceBanner tone="info" body="Saved.">
              <Button size="sm" onClick={onReload}>
                Reload saved version
              </Button>
            </WorkspaceBanner>
          ) : error ? (
            <WorkspaceBanner
              tone="danger"
              role="alert"
              body={saveMessage(error)}
            />
          ) : editingLost ? (
            <WorkspaceBanner
              tone="warning"
              role="alert"
              body="You can no longer edit this document. Your unsaved edits are still here to copy."
            />
          ) : null}
          {decisionError ? (
            <WorkspaceBanner tone="danger" role="alert" body={decisionError} />
          ) : null}
          {notices.map((notice) => (
            <WorkspaceBanner key={notice} tone="info" body={notice} />
          ))}
        </div>
      ) : null}
      {recovery && recovery.items.length > 0 ? (
        <div className="flex shrink-0 flex-col gap-2 px-3 py-2">
          {recovery.items.map((item) => (
            <ScriboDraftReview
              key={item.draftId}
              item={item}
              drafts={drafts}
              documentId={documentId}
              disabled={disabled}
              open={openDraftId === item.draftId}
              onOpenChange={(open) => onOpenDraftChange(open, item.draftId)}
            />
          ))}
        </div>
      ) : null}
    </>
  )
}

function saveMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 'document_read_only')
      return 'This copy is read-only. Make an editable copy to change it.'
    switch (error.status) {
      case 400:
      case 422:
        return 'The document could not accept these edits. Undo the last change or copy your edits before reopening.'
      case 401:
        return 'Your session expired. Sign in again before saving.'
      case 403:
      case 404:
        return 'You no longer have access to edit this document. Ask the matter owner for access.'
      case 413:
        return 'This save is too large. Copy your edits and save them in smaller groups.'
      case 429:
        return 'Too many save requests. Wait a moment, then save again.'
    }
  }
  return 'The save could not be confirmed. Check your connection and save again. Your edits are still here.'
}

export function ScriboHiddenChangesWarning({ show }: { show: boolean }) {
  if (!show) return null
  return (
    <div className="shrink-0 px-3 py-2">
      <WorkspaceBanner
        tone="warning"
        role="status"
        body="Some deleted content is still shown because its change cannot be hidden here."
      />
    </div>
  )
}

export function scriboEditorSaveState({
  saving,
  newer,
  active,
  failed,
  versionNumber,
}: {
  saving: boolean
  newer: boolean
  active: boolean
  failed: boolean
  versionNumber: number
}) {
  const version = `v${String(versionNumber)}`
  if (saving)
    return { versionLabel: `Saving… · ${version}`, statusBarText: undefined }
  if (newer)
    return {
      versionLabel: `Unsaved · ${version}`,
      statusBarText: 'Unsaved changes on an earlier version',
    }
  if (!active)
    return { versionLabel: `Saved · ${version}`, statusBarText: undefined }
  if (failed)
    return {
      versionLabel: `Save failed · ${version}`,
      statusBarText: 'The last save failed. Your edits are still here.',
    }
  return { versionLabel: `Unsaved · ${version}`, statusBarText: undefined }
}

export function scriboCommentReason({
  canEdit,
  changesShown,
  edited,
  hasTarget,
}: {
  canEdit: boolean
  changesShown: boolean
  edited: boolean
  hasTarget: boolean
}) {
  if (!canEdit) return 'This document is read-only.'
  if (!changesShown) return 'Show changes to add a comment.'
  if (edited) return 'Save your edits before commenting on this text.'
  if (!hasTarget) return 'Select text or place the caret in a paragraph first.'
  return undefined
}
