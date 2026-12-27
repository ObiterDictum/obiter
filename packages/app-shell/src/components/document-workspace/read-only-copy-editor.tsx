import '@scribo/react/editor.css'
import { useState } from 'react'
import { ScriboEditor } from '@scribo/react'
import { useDocumentModel } from '../../document-workspace-api'
import { useMediaQuery } from '../../use-media-query'
import { useDownloadOriginal } from './download-workspaces'
import { DocumentLoadError, LoadingBlock } from './workspace-chrome'

export function ReadOnlyCopyEditor({
  documentId,
  versionId,
  filename,
}: {
  documentId: string
  versionId: string
  filename: string
}) {
  const modelQuery = useDocumentModel(documentId, { versionId })
  const model = modelQuery.data?.model
  const narrow = useMediaQuery('(max-width: 767px)')
  const [zoom, setZoom] = useState(100)
  const [chosenZoomMode, setChosenZoomMode] = useState<
    'fit-width' | 'fixed' | null
  >(null)
  const zoomMode = chosenZoomMode ?? (narrow ? 'fit-width' : 'fixed')
  const { downloadError, download } = useDownloadOriginal(documentId, filename)

  if (modelQuery.isLoading) return <LoadingBlock label="Loading copy" />
  if (!model) {
    return (
      <DocumentLoadError
        error={modelQuery.error}
        onRetry={() => void modelQuery.refetch()}
      />
    )
  }
  return (
    <div className="flex h-full min-h-0 flex-col">
      {downloadError ? (
        <p className="px-3 py-2 text-sm text-danger" role="status">
          {downloadError}
        </p>
      ) : null}
      <ScriboEditor
        model={model}
        title={filename}
        showTitle={false}
        readOnly
        viewerToolbar
        zoom={zoom}
        onZoomChange={setZoom}
        zoomMode={zoomMode}
        onZoomModeChange={setChosenZoomMode}
        onDownload={download}
      />
    </div>
  )
}
