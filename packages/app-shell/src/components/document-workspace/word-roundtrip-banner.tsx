import { Button } from '@obiter/ui'
import type { DocumentVersionRecord } from '../../documents'
import { usePreferredEditor } from '../../preferred-editor'
import { useWordRoundtrip } from './use-word-roundtrip'

export function WordRoundtripBanner({
  matterId,
  documentId,
  currentVersion,
  onVersionIngested,
}: {
  matterId: string
  documentId: string
  currentVersion: DocumentVersionRecord | null | undefined
  onVersionIngested?: () => void
}) {
  const preferredEditor = usePreferredEditor()
  const {
    supported,
    state,
    openInWord,
    closeSession,
    resolveConflictSaveAsNewVersion,
  } = useWordRoundtrip({
    matterId,
    documentId,
    currentVersion,
    onVersionIngested,
  })

  if (!supported || !currentVersion) return null
  if (preferredEditor !== 'word' && state.status === 'idle') return null

  return (
    <div
      role="status"
      aria-label="Microsoft Word round-trip"
      className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-surface-subtle px-5 py-2.5 text-meta"
    >
      {state.status === 'idle' ? (
        <>
          <p className="text-ink">
            Microsoft Word is your preferred editor. Saves in Word are captured
            back as new immutable document versions.
          </p>
          <Button size="sm" variant="primary" onClick={() => void openInWord()}>
            Open in Microsoft Word
          </Button>
        </>
      ) : null}

      {state.status === 'opening' ? (
        <p className="text-subtle">Opening document in Microsoft Word…</p>
      ) : null}

      {state.status === 'watching' ? (
        <>
          <p className="text-ink">
            Editing in Microsoft Word — watching for saves
            {state.lastSavedVersion !== undefined
              ? ` (last saved as v${state.lastSavedVersion})`
              : ''}
            .
          </p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void closeSession()}
          >
            Stop watching
          </Button>
        </>
      ) : null}

      {state.status === 'ingesting' ? (
        <p className="text-subtle">
          Saving Word changes as a new immutable version…
        </p>
      ) : null}

      {state.status === 'conflict' ? (
        <>
          <p className="font-medium text-danger">
            Version conflict detected: v{state.latestVersionNumber} was saved in
            Obiter while this document was open in Microsoft Word. Nothing has
            been overwritten.
          </p>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="primary"
              onClick={() => void resolveConflictSaveAsNewVersion()}
            >
              Save as new version anyway
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void closeSession()}
            >
              Discard Word session
            </Button>
          </div>
        </>
      ) : null}

      {state.status === 'error' ? (
        <>
          <p className="text-danger">{state.message}</p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void openInWord()}
          >
            Retry
          </Button>
        </>
      ) : null}
    </div>
  )
}
