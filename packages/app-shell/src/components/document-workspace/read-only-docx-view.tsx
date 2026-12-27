import { Suspense, lazy, useCallback, useState } from 'react'
import {
  FileArrowDown,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
} from '@obiter/ui/icons'
import { useDownloadOriginal } from './download-workspaces'
import { EditorIconButton } from './editor-controls'
import { useMediaQuery } from '../../use-media-query'
import {
  LoadingBlock,
  WorkspaceRibbon,
  WorkspaceShell,
  type DocumentWorkspaceLayout,
} from './workspace-chrome'

const CopyPages = lazy(() =>
  import('./read-only-copy-pages').then((module) => ({
    default: module.ReadOnlyCopyPages,
  })),
)

const MIN_ZOOM = 25
const MAX_ZOOM = 200
const ZOOM_STEP = 25

export function ReadOnlyDocxView({
  documentId,
  versionId,
  filename,
  layout = 'page',
}: {
  documentId: string
  versionId: string
  filename: string
  layout?: DocumentWorkspaceLayout
}) {
  const [zoom, setZoom] = useState(100)
  const [fitted, setFitted] = useState(false)
  const narrow = useMediaQuery('(max-width: 767px)')
  const { downloadError, download } = useDownloadOriginal(documentId, filename)
  const fit = useCallback((value: number) => {
    setZoom(value)
    setFitted(true)
  }, [])

  return (
    <WorkspaceShell layout={layout}>
      <WorkspaceRibbon>
        <div
          className="flex flex-wrap items-center gap-2 px-3 py-2"
          role="toolbar"
          aria-label="Read-only copy tools"
        >
          <div className="flex items-center gap-1">
            <EditorIconButton
              label="Zoom out"
              disabled={zoom <= MIN_ZOOM}
              onClick={() => {
                setZoom((value) =>
                  Math.max(MIN_ZOOM, Math.round(value) - ZOOM_STEP),
                )
              }}
              icon={<MagnifyingGlassMinus size={16} aria-hidden />}
            />
            <span className="w-10 text-center text-xs text-muted">
              {Math.round(zoom)}%
            </span>
            <EditorIconButton
              label="Zoom in"
              disabled={zoom >= MAX_ZOOM}
              onClick={() => {
                setZoom((value) =>
                  Math.min(MAX_ZOOM, Math.round(value) + ZOOM_STEP),
                )
              }}
              icon={<MagnifyingGlassPlus size={16} aria-hidden />}
            />
          </div>
          <span className="flex-1" />
          <EditorIconButton
            label="Download this copy"
            onClick={download}
            icon={<FileArrowDown size={16} aria-hidden />}
          />
        </div>
        {downloadError ? (
          <p className="px-3 pb-2 text-sm text-danger" role="status">
            {downloadError}
          </p>
        ) : null}
      </WorkspaceRibbon>
      <Suspense fallback={<LoadingBlock label="Loading copy" />}>
        <CopyPages
          documentId={documentId}
          versionId={versionId}
          zoom={zoom}
          fitOnOpen={narrow && !fitted}
          minZoom={MIN_ZOOM}
          onFit={fit}
        />
      </Suspense>
    </WorkspaceShell>
  )
}
