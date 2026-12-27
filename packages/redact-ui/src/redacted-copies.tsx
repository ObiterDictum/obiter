import { Button, Card, EmptyState, Skeleton } from '@obiter/ui'
import { FileText } from '@obiter/ui/icons'
import type { RedactedCopyListItem } from '@obiter/contracts'
import { workspaceKind } from '@obiter/app-shell'
import { useRedactedCopies } from './hooks'
import { SaveToMatterDialog } from './save-to-matter-dialog'
import { formatDate } from './span-copy'

const fileLabel = {
  docx: 'Word document',
  pdf: 'PDF',
  txt: 'Plain text',
  other: 'File',
} satisfies Record<ReturnType<typeof workspaceKind>, string>

function CopyRow({
  copy,
  onOpenDocument,
  onOpenRun,
}: {
  copy: RedactedCopyListItem
  onOpenDocument?: (target: { matterId: string; documentId: string }) => void
  onOpenRun?: (runId: string) => void
}) {
  const kind = workspaceKind(copy.fileType)
  const name = copy.state === 'filed' ? copy.name : copy.sourceFilename
  const matter =
    copy.state === 'not_filed'
      ? 'Not filed'
      : copy.state === 'returned'
        ? `${copy.matterName} · returned to the original`
        : copy.matterName
  return (
    <li className="flex flex-col gap-2 border-b border-line px-6 py-4 last:border-b-0 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
      <div className="min-w-0">
        <p className="text-item line-clamp-2 break-words text-ink" title={name}>
          {name}
        </p>
        <p className="mt-0.5 text-caption text-subtle">
          {matter} · {fileLabel[kind]} · {formatDate(copy.createdAt)}
        </p>
        <p className="mt-1 text-caption text-muted">
          {copy.disclosureSafe
            ? 'Check every page before you send it'
            : kind === 'docx'
              ? 'Not safe to disclose. Send the PDF instead.'
              : 'Not safe to disclose. Check it before you send it out.'}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {copy.state === 'not_filed' && onOpenRun ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onOpenRun(copy.runId)}
          >
            Open
          </Button>
        ) : null}
        {copy.state === 'not_filed' && copy.canSaveToMatter ? (
          <SaveToMatterDialog
            runId={copy.runId}
            size="sm"
            outputMode="redacted"
            defaultMatter={
              copy.matterId && copy.matterName
                ? { id: copy.matterId, name: copy.matterName }
                : null
            }
          />
        ) : null}
        {onOpenDocument && copy.state !== 'not_filed' ? (
          <Button
            size="sm"
            variant={copy.state === 'filed' ? 'secondary' : 'ghost'}
            onClick={() =>
              onOpenDocument({
                matterId: copy.matterId,
                documentId: copy.documentId,
              })
            }
          >
            Open
          </Button>
        ) : null}
      </div>
    </li>
  )
}

export function RedactedCopiesCard({
  onOpenDocument,
  onOpenRun,
}: {
  onOpenDocument?: (target: { matterId: string; documentId: string }) => void
  onOpenRun?: (runId: string) => void
}) {
  const query = useRedactedCopies()
  const copies = query.data?.copies ?? []
  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line px-6 py-4">
        <div>
          <h2 className="text-section text-ink">Redacted</h2>
          <p className="mt-0.5 text-meta text-muted">
            {copies.length === 0
              ? 'Finished copies you can open, with the matter each one is in.'
              : `${String(copies.length)} finished ${copies.length === 1 ? 'copy' : 'copies'} you can open.`}
          </p>
        </div>
      </div>
      {query.isPending ? (
        <div className="flex flex-col gap-2 p-6">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : query.error ? (
        <div className="p-6">
          <EmptyState
            title="Redacted copies are unavailable"
            body={query.error.message}
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void query.refetch()}
              >
                Try again
              </Button>
            }
          />
        </div>
      ) : copies.length === 0 ? (
        <div className="p-6">
          <EmptyState
            title="No redacted copies yet"
            body="A copy appears here once a redaction is finalised. Saving it to a matter makes a new document and leaves the original alone."
            icon={<FileText size={28} aria-hidden="true" />}
          />
        </div>
      ) : (
        <ul className="flex flex-col">
          {copies.map((copy) => (
            <CopyRow
              key={
                copy.state === 'filed'
                  ? copy.documentId
                  : copy.state === 'not_filed'
                    ? copy.runId
                    : `${copy.runId}:${copy.versionId}`
              }
              copy={copy}
              onOpenDocument={onOpenDocument}
              onOpenRun={onOpenRun}
            />
          ))}
        </ul>
      )}
    </Card>
  )
}
