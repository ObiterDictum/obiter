import { useEffect, useState } from 'react'
import { Button } from '@obiter/ui'
import {
  detectWordRedactions,
  fetchWordAddinMatterDocuments,
  verifyWordSelection,
  type WordAddinDocument,
  type WordAddinRedactionSpan,
  type WordAddinVerifyFinding,
} from '../api/client'
import type { WordHostAdapter } from '../office/word-adapter'

const VERIFY_STATUS_LABEL = {
  verified: 'Verified',
  uncertain: 'Uncertain — review source',
  not_found: 'Not found in authority corpus',
} as const satisfies Record<WordAddinVerifyFinding['status'], string>

export function VerifyTab({
  matterId,
  word,
}: {
  matterId: string
  word: WordHostAdapter
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [findings, setFindings] = useState<WordAddinVerifyFinding[]>([])

  async function handleVerify() {
    if (!matterId) return
    setBusy(true)
    setError(null)
    try {
      const text = word.isAvailable()
        ? (await word.readSelection()).text || (await word.readDocumentText())
        : ''
      setFindings(await verifyWordSelection(matterId, text))
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not run citation check.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="flex flex-col gap-3" aria-label="Verify">
      <Button
        size="sm"
        variant="primary"
        disabled={busy || !matterId}
        onClick={() => void handleVerify()}
      >
        {busy ? 'Checking citations…' : 'Verify document citations'}
      </Button>
      {error ? (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      ) : null}
      {findings.length === 0 ? (
        <p className="text-meta text-muted">
          Run Verify to check citations in the active Word document. Uncertain
          matches are surfaced explicitly.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {findings.map((finding) => (
            <li
              key={finding.citation}
              className="flex flex-col gap-1 rounded-lg border border-hairline bg-surface p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-ink">{finding.citation}</span>
                <span className="text-caption text-subtle">
                  {VERIFY_STATUS_LABEL[finding.status]}
                </span>
              </div>
              <p className="text-caption text-muted">{finding.summary}</p>
              <div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!word.isAvailable()}
                  onClick={() => void word.selectText(finding.citation)}
                >
                  Jump to citation
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function RedactTab({
  matterId,
  word,
  onAppliedChange,
}: {
  matterId: string
  word: WordHostAdapter
  onAppliedChange: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [spans, setSpans] = useState<WordAddinRedactionSpan[]>([])

  async function handleDetect() {
    if (!matterId) return
    setBusy(true)
    setError(null)
    try {
      const text = word.isAvailable()
        ? (await word.readSelection()).text || (await word.readDocumentText())
        : ''
      setSpans(await detectWordRedactions(matterId, text))
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not scan for sensitive spans.',
      )
    } finally {
      setBusy(false)
    }
  }

  async function handleApplyRedaction(span: WordAddinRedactionSpan) {
    setError(null)
    try {
      await word.applyTrackedChange({
        searchText: span.text,
        replacementText: span.replacement,
        comment: `Redacted (${span.label})`,
      })
      onAppliedChange()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not apply redaction.',
      )
    }
  }

  return (
    <section className="flex flex-col gap-3" aria-label="Redact">
      <Button
        size="sm"
        variant="primary"
        disabled={busy || !matterId}
        onClick={() => void handleDetect()}
      >
        {busy ? 'Scanning for PII…' : 'Detect sensitive spans'}
      </Button>
      {error ? (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      ) : null}
      {spans.length === 0 ? (
        <p className="text-meta text-muted">
          Scan the active Word document to review and apply redactions as
          tracked changes.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {spans.map((span) => (
            <li
              key={`${span.label}:${span.text}`}
              className="flex flex-col gap-2 rounded-lg border border-hairline bg-surface p-3"
            >
              <div className="flex items-center justify-between text-caption">
                <span className="font-medium text-ink">{span.label}</span>
                <span className="text-subtle">{span.replacement}</span>
              </div>
              <p className="text-meta text-ink">{span.text}</p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!word.isAvailable()}
                  onClick={() => void handleApplyRedaction(span)}
                >
                  Redact as tracked change
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!word.isAvailable()}
                  onClick={() => void word.selectText(span.text)}
                >
                  Jump to span
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function MatterArtefactsTab({ matterId }: { matterId: string }) {
  const [documents, setDocuments] = useState<WordAddinDocument[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!matterId) {
      setDocuments([])
      return
    }
    let cancelled = false
    setError(null)
    void fetchWordAddinMatterDocuments(matterId)
      .then((docs) => {
        if (!cancelled) setDocuments(docs)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Could not load matter documents.',
          )
        }
      })
    return () => {
      cancelled = true
    }
  }, [matterId])

  return (
    <section className="flex flex-col gap-3" aria-label="Matter artefacts">
      {error ? (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      ) : null}
      {documents.length === 0 ? (
        <p className="text-meta text-muted">
          No documents recorded in this matter yet.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {documents.map((doc) => (
            <li
              key={doc.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-hairline bg-surface px-3 py-2.5"
            >
              <span className="truncate text-meta text-ink">
                {doc.name ?? doc.currentVersion?.filename ?? doc.logicalKey}
              </span>
              {doc.currentVersion ? (
                <span className="shrink-0 text-caption text-subtle">
                  v{doc.currentVersion.versionNumber}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
