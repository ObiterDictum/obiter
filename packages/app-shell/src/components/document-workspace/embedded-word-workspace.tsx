import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { DocxEditor, type Editor } from '@docx-editor.dev/react'
import '@docx-editor.dev/react/styles.css'
import { packagedFonts } from '@docx-editor.dev/fonts'
import { Button, EmptyState, useToast } from '@obiter/ui'
import { apiFetchBlob } from '../../api'
import { useCurrentUser } from '../../current-user'
import { documentsKeys, uploadMatterDocumentRequest } from '../../documents'
import { setPreferredEditor } from '../../preferred-editor'
import { usePublishDocumentDirty } from './document-draft-status'
import {
  LoadingBlock,
  QueryError,
  WorkspaceShell,
  type DocumentWorkspaceLayout,
} from './workspace-chrome'

const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const PACKAGED_FONTS = packagedFonts()
const EDITOR_MENU = { reportIssue: false } as const

export default function EmbeddedWordWorkspace({
  documentId,
  versionId,
  matterId,
  filename,
  layout = 'page',
  onDocumentEdited,
}: {
  documentId: string
  versionId: string
  versionNumber?: number
  matterId: string
  filename: string
  layout?: DocumentWorkspaceLayout
  onDocumentEdited?: () => void
}) {
  const { data: me } = useCurrentUser()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const editorRef = useRef<Editor | null>(null)
  const readyRef = useRef(false)
  const [dirty, setDirty] = useState(false)
  const [renderError, setRenderError] = useState<string | null>(null)
  usePublishDocumentDirty(dirty)

  const bytesQuery = useQuery({
    queryKey: ['documents', documentId, 'docx-bytes', versionId],
    queryFn: async () => {
      const blob = await apiFetchBlob(
        `/api/documents/${documentId}/download?versionId=${encodeURIComponent(versionId)}`,
      )
      return new Uint8Array(await blob.arrayBuffer())
    },
    staleTime: Number.POSITIVE_INFINITY,
  })

  const saveMutation = useMutation({
    mutationFn: async () => {
      const editor = editorRef.current
      if (!editor) throw new Error('The Word editor is not ready yet.')
      const savedBytes = await editor.save()
      const docxName = /\.docx$/i.test(filename) ? filename : `${filename}.docx`
      const file = new File([savedBytes], docxName, { type: DOCX_MIME })
      return uploadMatterDocumentRequest(matterId, file)
    },
    onSuccess: async (uploaded) => {
      setDirty(false)
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: documentsKeys.detail(documentId),
        }),
        queryClient.invalidateQueries({
          queryKey: documentsKeys.byMatter(matterId),
        }),
      ])
      toast({
        title: `Saved as immutable version v${uploaded.version.versionNumber}.`,
        tone: 'success',
      })
      onDocumentEdited?.()
    },
    onError: (error) => {
      toast({
        title: 'Could not save new document version',
        description:
          error instanceof Error ? error.message : 'Save failed unexpectedly.',
        tone: 'danger',
      })
    },
  })

  const author = me?.user.name?.trim() || me?.user.email || 'Obiter User'

  return (
    <WorkspaceShell layout={layout}>
      {bytesQuery.isLoading ? (
        <LoadingBlock label="Loading Word document" />
      ) : bytesQuery.isError ? (
        <QueryError
          error={bytesQuery.error}
          fallback="The Word document could not be downloaded."
        />
      ) : renderError ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <EmptyState
            title="Could not display this document in the Word editor"
            body={renderError}
            action={
              <Button
                variant="secondary"
                onClick={() => setPreferredEditor('obiter')}
              >
                Open in Obiter Editor
              </Button>
            }
          />
        </div>
      ) : bytesQuery.data ? (
        <div
          className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
          data-docx-renderer="embedded-word"
        >
          <DocxEditor
            key={versionId}
            document={bytesQuery.data}
            fonts={PACKAGED_FONTS}
            menu={EDITOR_MENU}
            mode="edit"
            author={author}
            chrome
            title={filename}
            rulers
            contextMenu
            className="min-h-0 flex-1"
            zoomMode={{
              type: 'fit',
              fit: 'pageWidth',
              minZoom: 0.25,
              maxZoom: 1.5,
            }}
            onChange={() => {
              if (readyRef.current) setDirty(true)
            }}
            onSave={() => {
              if (!saveMutation.isPending) saveMutation.mutate()
            }}
            onReady={(editor) => {
              editorRef.current = editor
              readyRef.current = true
              if (editor.snapshot().parseError) {
                setRenderError(
                  'The file could not be parsed as a valid .docx package.',
                )
              }
            }}
          />
        </div>
      ) : null}
    </WorkspaceShell>
  )
}
