import '@scribo/react/editor.css'
import { useEffect, useMemo, useRef } from 'react'
import {
  DocumentDesk,
  DocumentModelPage,
  DocumentPage,
  computeFitZoom,
} from '@scribo/react'
import {
  documentDefaultFace,
  documentImagePartNames,
  layoutDocument,
  pageReferenceMap,
} from '@scribo/core'
import {
  useDocumentImageUrls,
  useDocumentModel,
} from '../../document-workspace-api'
import { LoadingBlock, QueryError } from './workspace-chrome'

const CHROME_WIDTH = 20

export function ReadOnlyCopyPages({
  documentId,
  versionId,
  zoom,
  fitOnOpen,
  minZoom,
  onFit,
}: {
  documentId: string
  versionId: string
  zoom: number
  fitOnOpen: boolean
  minZoom: number
  onFit: (zoom: number) => void
}) {
  const modelQuery = useDocumentModel(documentId, { versionId })
  const model = modelQuery.data?.model
  const pages = useMemo(() => (model ? layoutDocument(model) : []), [model])
  const imageParts = useMemo(
    () => (model ? documentImagePartNames(model) : []),
    [model],
  )
  const imageUrls = useDocumentImageUrls(documentId, imageParts, versionId)
  const pageReferences = useMemo(
    () => (model ? pageReferenceMap(model, pages) : new Map()),
    [model, pages],
  )
  const pageWidth = pages[0]?.box.widthPx ?? 0
  const fontFamily = model
    ? documentDefaultFace(model.styles).fontFamily
    : undefined
  const deskRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!fitOnOpen || pageWidth <= 0) return
    const desk = deskRef.current
    if (!desk) return
    const fit = (availableWidth: number) => {
      if (availableWidth <= 0) return
      onFit(
        computeFitZoom({
          availableWidth,
          pageWidth,
          chromeWidth: CHROME_WIDTH,
          minZoom,
        }),
      )
    }
    fit(desk.clientWidth)
    const observer = new ResizeObserver(() => {
      fit(desk.clientWidth)
      observer.disconnect()
    })
    observer.observe(desk)
    return () => {
      observer.disconnect()
    }
  }, [fitOnOpen, pageWidth, minZoom, onFit])

  if (modelQuery.isLoading) return <LoadingBlock label="Loading copy" />
  if (modelQuery.isError || !model) {
    return (
      <QueryError
        error={modelQuery.error}
        fallback="This copy could not be loaded."
      />
    )
  }
  return (
    <DocumentDesk deskRef={deskRef} paperWidth={pageWidth || null}>
      {pages.map((laid, index) => (
        <DocumentPage
          key={`page-${String(index + 1)}`}
          zoom={zoom}
          width={laid.box.widthPx}
          height={laid.box.heightPx}
          fontFamily={fontFamily}
          pageIndex={index + 1}
        >
          <DocumentModelPage
            model={model}
            selectedParagraphId={null}
            onSelectParagraph={() => undefined}
            imageUrls={imageUrls}
            pageBlocks={laid.blocks}
            pageFloats={laid.floats}
            pageTextBoxes={laid.textBoxes}
            pageLayout={laid}
            pageNumber={index + 1}
            pageReferences={pageReferences}
          />
        </DocumentPage>
      ))}
    </DocumentDesk>
  )
}
