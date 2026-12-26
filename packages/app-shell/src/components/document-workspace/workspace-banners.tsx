import { DocumentSaveBanners } from './save-banners'
import { ConflictBanner } from './workspace-chrome'
import type { ChromeSave } from './use-document-save'
import type { ChromeDrafts } from './use-workspace-drafts'

export function WorkspaceBanners({
  save,
  drafts,
  remoteChange,
  transientNotices,
  selectionNoticeVisible,
  selectionNotice,
  onReload,
}: {
  save: ChromeSave
  drafts: ChromeDrafts
  remoteChange: boolean
  transientNotices: readonly string[]
  selectionNoticeVisible?: boolean
  selectionNotice: string
  onReload: () => void
}) {
  return (
    <>
      <DocumentSaveBanners save={save} drafts={drafts} />
      {save.stale ? (
        <div className="px-3 pb-2">
          <ConflictBanner
            body="The document has changed since editing began."
            actionLabel="Reload"
            onAction={onReload}
          />
        </div>
      ) : null}
      {remoteChange && save.dirty && !save.stale ? (
        <div className="px-3 pb-2">
          <ConflictBanner
            body="A colleague saved a newer version. Reload before saving, or save to merge disjoint edits."
            actionLabel="Reload"
            onAction={onReload}
          />
        </div>
      ) : null}
      {transientNotices.map((notice) => (
        <p key={notice} className="px-3 pb-2 text-sm text-ink" role="status">
          {notice}
        </p>
      ))}

      <p
        className={
          selectionNoticeVisible ? 'px-3 pb-2 text-sm text-ink' : 'sr-only'
        }
        aria-live="polite"
        data-selection-status
      >
        {selectionNotice}
      </p>
    </>
  )
}
