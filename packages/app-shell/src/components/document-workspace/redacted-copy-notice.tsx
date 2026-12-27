import { useNavigate, Link } from '@tanstack/react-router'
import type { RedactedCopy } from '@obiter/contracts'
import { Badge, Button } from '@obiter/ui'
import { ApiError } from '../../api'
import { workspaceKind } from '../../document-kind'
import { useMakeEditableCopy } from '../../documents'

export function RedactedCopyNotice({
  documentId,
  fileType,
  copy,
  canMakeEditableCopy,
}: {
  documentId: string
  fileType: string | null | undefined
  copy: RedactedCopy
  canMakeEditableCopy: boolean
}) {
  const navigate = useNavigate()
  const editable = useMakeEditableCopy(documentId)
  const pseudonymised = copy.kind === 'pseudonymised'
  const title = pseudonymised ? 'Pseudonymised copy' : 'Redacted copy'
  const warning = pseudonymised
    ? 'Reversible: the token map puts every name back, so never send this copy out.'
    : copy.disclosureSafe
      ? null
      : workspaceKind(fileType) === 'docx'
        ? 'A Word copy is not safe to disclose. Send the PDF instead.'
        : 'This copy is not safe to disclose. Redact again to make a PDF you can send out.'
  return (
    <section
      aria-labelledby="redacted-copy-title"
      className="shrink-0 border-b border-line bg-raised px-4 py-3"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id="redacted-copy-title" className="text-item text-ink">
          {title}
        </h2>
        {copy.readOnly ? <Badge tone="info">Read-only</Badge> : null}
        {pseudonymised ? (
          <Badge tone="warning">Reversible, not disclosure-safe</Badge>
        ) : null}
        {copy.source ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta">
            {copy.source.document ? (
              <Link
                to="/matters/$matterId/documents/$documentId"
                params={{
                  matterId: copy.source.document.matterId,
                  documentId: copy.source.document.documentId,
                }}
                className="text-brand hover:text-brand-pressed"
              >
                Original document
              </Link>
            ) : null}
            <Link
              to="/redact/$runId"
              params={{ runId: copy.source.runId }}
              className="text-brand hover:text-brand-pressed"
            >
              Redaction run
            </Link>
          </div>
        ) : null}
        {canMakeEditableCopy ? (
          <div className="ms-auto">
            <Button
              size="sm"
              variant="secondary"
              loading={editable.isPending}
              onClick={() =>
                editable.mutate(
                  {},
                  {
                    onSuccess: (result) => {
                      void navigate({
                        to: '/matters/$matterId/documents/$documentId',
                        params: {
                          matterId: result.matterId,
                          documentId: result.documentId,
                        },
                      })
                    },
                  },
                )
              }
            >
              Make an editable copy
            </Button>
          </div>
        ) : null}
      </div>
      {warning ? (
        <p className="mt-1 text-caption text-muted">{warning}</p>
      ) : null}
      {editable.error ? (
        <p className="mt-2 text-meta text-danger" role="alert">
          {editable.error instanceof ApiError && editable.error.status === 403
            ? 'You no longer have access to make an editable copy of this document.'
            : `The editable copy could not be made. ${editable.error.message}`}
        </p>
      ) : null}
    </section>
  )
}
