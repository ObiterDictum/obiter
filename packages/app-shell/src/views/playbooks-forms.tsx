import {
  compilePlaybookRequestSchema,
  type CompilePlaybookResponse,
} from '@obiter/contracts'
import { Button, Input } from '@obiter/ui'
import { FileArrowUp, Warning } from '@obiter/ui/icons'
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useCompilePlaybook } from '../playbooks'

export interface CompilePlaybookFormProps {
  onCompiled: (result: CompilePlaybookResponse) => void
  onCancel: () => void
}

export function CompilePlaybookForm({
  onCompiled,
  onCancel,
}: CompilePlaybookFormProps) {
  const [name, setName] = useState('')
  const [jurisdiction, setJurisdiction] = useState('')
  const [sourceFilename, setSourceFilename] = useState('')
  const [sourceText, setSourceText] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const compileMutation = useCompilePlaybook()

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setSourceFilename(file.name)
    if (!name.trim()) {
      setName(file.name.replace(/\.[^.]+$/u, '').replace(/[-_]+/gu, ' '))
    }
    const text = await file.text()
    setSourceText(text)
    setValidationError(null)
    event.target.value = ''
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setValidationError(null)

    const parsed = compilePlaybookRequestSchema.safeParse({
      name,
      jurisdiction: jurisdiction.trim() || null,
      sourceFilename,
      sourceText,
    })

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]
      setValidationError(
        firstIssue?.message ??
          'Provide a playbook name, source filename, and at least 20 characters of guide text.',
      )
      return
    }

    compileMutation.mutate(parsed.data, {
      onSuccess: (result) => {
        onCompiled(result)
      },
    })
  }

  const errorMessage =
    validationError ??
    (compileMutation.error instanceof Error
      ? compileMutation.error.message
      : compileMutation.error
        ? 'Could not compile playbook from the supplied guide.'
        : null)

  return (
    <form
      onSubmit={handleSubmit}
      aria-label="Compile playbook from guide"
      className="rounded-lg border border-line bg-surface p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-section text-ink">Compile from guide</h2>
          <p className="mt-1 text-meta text-muted">
            Extract structured review rules from a firm negotiation guide. Rules
            without a paragraph, section, or table citation are rejected on
            import.
          </p>
        </div>
        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md,.csv,.tsv"
            onChange={(event) => void handleFileChange(event)}
            className="sr-only"
            aria-label="Load guide text file"
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            iconStart={<FileArrowUp size={15} />}
            onClick={() => fileInputRef.current?.click()}
          >
            Load text file
          </Button>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1">
          <span className="text-caption text-muted">Playbook name</span>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Commercial SaaS Guide 2026"
            required
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-caption text-muted">Jurisdiction</span>
          <Input
            value={jurisdiction}
            onChange={(event) => setJurisdiction(event.target.value)}
            placeholder="England & Wales"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-caption text-muted">Source filename</span>
          <Input
            value={sourceFilename}
            onChange={(event) => setSourceFilename(event.target.value)}
            placeholder="Commercial-Negotiation-Guide.pdf"
            required
          />
        </label>
      </div>

      <label className="mt-3 flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-caption text-muted">
            Guide text (with section or table references)
          </span>
          <span className="text-caption text-subtle">
            {sourceText.trim().length.toLocaleString()} characters
          </span>
        </div>
        <textarea
          value={sourceText}
          onChange={(event) => setSourceText(event.target.value)}
          rows={6}
          placeholder="§ 4.2 Limitation of liability | Standard: Cap aggregate liability at 12 months fees. Fallback: 24 months fees for enterprise tiers. Unacceptable: Uncapped consequential loss."
          className="w-full rounded-md border border-line bg-surface-subtle px-3 py-2 text-body text-ink placeholder:text-subtle focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
          required
        />
      </label>

      {errorMessage ? (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-meta text-danger"
        >
          <Warning size={16} aria-hidden className="mt-0.5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      <div className="mt-4 flex items-center justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={compileMutation.isPending}>
          {compileMutation.isPending ? 'Compiling…' : 'Compile playbook'}
        </Button>
      </div>
    </form>
  )
}
