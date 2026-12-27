import { Suspense, lazy } from 'react'
import {
  LoadingBlock,
  WorkspaceShell,
  type DocumentWorkspaceLayout,
} from './workspace-chrome'

const CopyEditor = lazy(() =>
  import('./read-only-copy-editor').then((module) => ({
    default: module.ReadOnlyCopyEditor,
  })),
)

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
  return (
    <WorkspaceShell layout={layout}>
      <Suspense fallback={<LoadingBlock label="Loading copy" />}>
        <CopyEditor
          documentId={documentId}
          versionId={versionId}
          filename={filename}
        />
      </Suspense>
    </WorkspaceShell>
  )
}
