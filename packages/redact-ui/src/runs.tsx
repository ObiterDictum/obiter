import { useRef, useState } from 'react'
import { Button, Card, EmptyState, Input, Skeleton } from '@obiter/ui'
import { FileText, Plus, UploadSimple } from '@obiter/ui/icons'
import { PageScaffold, useCurrentUser } from '@obiter/app-shell'
import type { RedactionModelId } from '@obiter/litura-inference/models'
import {
  useCreateRedactionRun,
  useCreateUploadedRedactionRun,
  useRedactionRuns,
} from './hooks'
import {
  readStoredRedactionModel,
  RedactionModelPicker,
  storeRedactionModel,
} from './model-picker'
import { RunRow } from './run-row'
import { RedactedCopiesCard } from './redacted-copies'
import { DETECTION_COVERAGE_CAVEAT, categoryLabel } from './span-copy'

const ACCEPTED_TYPES =
  '.docx,.pdf,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document'

const detectedThings = [
  'person_name',
  'address',
  'date',
  'email',
  'phone',
  'account_number',
  'government_id',
  'national_insurance',
  'organisation_name',
  'case_reference',
] as const satisfies ReadonlyArray<keyof typeof categoryLabel>

export function RedactionRunsView({
  onOpenRun,
  onOpenDocument,
}: {
  onOpenRun: (runId: string) => void
  onOpenDocument?: (target: { matterId: string; documentId: string }) => void
}) {
  const { data: me } = useCurrentUser()
  const query = useRedactionRuns()
  const create = useCreateRedactionRun()
  const upload = useCreateUploadedRedactionRun()
  const canManage = me?.user.role === 'owner' || me?.user.role === 'admin'
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [pasting, setPasting] = useState(false)
  const [filename, setFilename] = useState('')
  const [text, setText] = useState('')
  const [dragging, setDragging] = useState(false)
  const [modelId, setModelId] = useState<RedactionModelId>(
    readStoredRedactionModel,
  )
  const busy = create.isPending || upload.isPending

  const selectModel = (next: RedactionModelId) => {
    setModelId(next)
    storeRedactionModel(next)
  }

  const submitUpload = (file: File) => {
    if (busy) return
    upload.mutate(
      { file, modelId },
      { onSuccess: ({ run }) => onOpenRun(run.id) },
    )
  }

  const submitPaste = () => {
    if (busy || !filename.trim() || !text) return
    create.mutate(
      { filename, text, modelId },
      {
        onSuccess: ({ run }) => {
          setFilename('')
          setText('')
          setPasting(false)
          onOpenRun(run.id)
        },
      },
    )
  }

  return (
    <PageScaffold
      title="Start a redaction"
      description="Choose a document, review every detected span, then finalise a redacted copy."
    >
      <div className="flex flex-col gap-6">
        <div className="grid items-start gap-6 @pane-wide:grid-cols-[minmax(0,1fr)_360px]">
          <Card>
            <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line px-6 py-4">
              <div>
                <h2 className="text-section text-ink">New redaction run</h2>
                <p className="mt-0.5 text-meta text-muted">
                  Detection starts as soon as the document is uploaded.
                </p>
              </div>
            </div>
            <div className="flex flex-col gap-4 p-6">
              <RedactionModelPicker
                value={modelId}
                onChange={selectModel}
                disabled={busy}
              />
              <div
                className={`flex flex-col items-center gap-2 rounded-lg border border-dashed p-6 text-center ${
                  dragging ? 'border-brand bg-raised' : 'border-line-strong'
                }`}
                onDragOver={(event) => {
                  event.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                  event.preventDefault()
                  setDragging(false)
                  const file = event.dataTransfer.files?.[0]
                  if (file) submitUpload(file)
                }}
              >
                <UploadSimple
                  size={20}
                  aria-hidden="true"
                  className="text-muted"
                />
                <p className="text-item text-ink">Drop the document here</p>
                <p className="max-w-[46ch] text-meta text-muted">
                  Word documents, PDFs with a text layer, or plain text. The
                  document stays where it is; Obiter works on a copy.
                </p>
                <Button
                  variant="primary"
                  loading={upload.isPending}
                  disabled={busy}
                  onClick={() => fileRef.current?.click()}
                >
                  Choose file
                </Button>
                <input
                  ref={fileRef}
                  type="file"
                  aria-label="Upload a document to redact"
                  accept={ACCEPTED_TYPES}
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    if (file) submitUpload(file)
                    event.target.value = ''
                  }}
                />
                <p className="text-caption text-subtle">
                  Up to 25 MB · one document at a time
                </p>
              </div>
              {upload.error ? (
                <p className="text-meta text-danger" role="alert">
                  The document was not uploaded, so no run was started.{' '}
                  {upload.error.message}
                </p>
              ) : null}

              {pasting ? (
                <div className="flex flex-col gap-3 rounded-lg bg-fill p-4">
                  <Input
                    label="Source filename"
                    value={filename}
                    onChange={(event) => setFilename(event.target.value)}
                    placeholder="submission.txt"
                  />
                  <label className="flex flex-col gap-2 text-item text-ink">
                    Document text
                    <textarea
                      value={text}
                      onChange={(event) => setText(event.target.value)}
                      rows={8}
                      placeholder="Paste the text to redact…"
                      className="rounded-md border border-line bg-surface px-3 py-2 font-mono text-meta text-ink"
                    />
                  </label>
                  {create.error ? (
                    <p className="text-meta text-danger" role="alert">
                      The run was not created. {create.error.message}
                    </p>
                  ) : null}
                  <div className="flex items-center gap-2">
                    <Button
                      variant="primary"
                      loading={create.isPending}
                      disabled={busy || !filename.trim() || !text}
                      onClick={submitPaste}
                      iconStart={<Plus size={16} aria-hidden="true" />}
                    >
                      Start run from text
                    </Button>
                    <Button variant="ghost" onClick={() => setPasting(false)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setPasting(true)}
                    iconStart={<FileText size={14} aria-hidden="true" />}
                  >
                    Paste text instead
                  </Button>
                  <span className="text-caption text-subtle">
                    For a short extract; formatting is not carried across.
                  </span>
                </div>
              )}

              <div className="border-t border-line pt-4">
                <h3 className="text-item text-ink">What Obiter looks for</h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  {detectedThings.map((category) => (
                    <span
                      key={category}
                      className="rounded-sm bg-fill px-2 py-1 text-caption text-muted"
                    >
                      {categoryLabel[category]}
                    </span>
                  ))}
                </div>
                <p className="mt-3 text-caption text-subtle">
                  {DETECTION_COVERAGE_CAVEAT} Scanned PDFs without a text layer
                  cannot be redacted reliably, and Obiter tells you before a run
                  starts.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-line px-6 py-3">
              <span className="text-caption text-subtle">
                The original is never changed.
              </span>
            </div>
          </Card>

          <div className="flex flex-col gap-6">
            <Card>
              <div className="border-b border-line px-6 py-4">
                <h2 className="text-section text-ink">Recent runs</h2>
              </div>
              {query.isPending ? (
                <div className="flex flex-col gap-2 p-6">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : query.error ? (
                <div className="p-6">
                  <EmptyState
                    title="Redaction runs are unavailable"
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
              ) : !query.data?.runs.length ? (
                <div className="p-6">
                  <EmptyState
                    title="No redaction runs yet"
                    body="Redact finds the personal details in a document and asks you to decide on each one before it writes a redacted copy. Upload a document here, or open one in a matter and redact it there."
                    icon={<FileText size={28} aria-hidden="true" />}
                    action={
                      <Button
                        variant="primary"
                        size="sm"
                        loading={upload.isPending}
                        disabled={busy}
                        onClick={() => fileRef.current?.click()}
                      >
                        Choose a document
                      </Button>
                    }
                  />
                </div>
              ) : (
                <ul className="flex flex-col">
                  {query.data.runs.map((run) => (
                    <RunRow
                      key={run.id}
                      run={run}
                      canManage={canManage}
                      onOpenRun={onOpenRun}
                    />
                  ))}
                </ul>
              )}
            </Card>

            <RedactedCopiesCard
              onOpenDocument={onOpenDocument}
              onOpenRun={onOpenRun}
            />

            <Card>
              <div className="border-b border-line px-6 py-4">
                <h2 className="text-section text-ink">Before you start</h2>
              </div>
              <dl className="flex flex-col gap-4 p-6">
                {[
                  ['Original', 'Never overwritten.'],
                  [
                    'Decisions',
                    'Each one is recorded with the reviewer and the time.',
                  ],
                  ['Output', 'Redacted PDF or pseudonymised Word.'],
                  [
                    'Schedule',
                    'A separate, access-controlled file. It lists each decision, not the words removed.',
                  ],
                ].map(([term, detail]) => (
                  <div key={term}>
                    <dt className="text-caption text-subtle">{term}</dt>
                    <dd className="mt-0.5 text-meta text-ink">{detail}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          </div>
        </div>
      </div>
    </PageScaffold>
  )
}
