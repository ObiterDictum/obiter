import { useState } from 'react'
import type { CreateTabularMatrixColumn } from '@obiter/contracts'
import { Button, Input, cn } from '@obiter/ui'
import { Plus, Trash } from '@obiter/ui/icons'
import { ApiError } from '../api'
import { useCreateTabularMatrix } from '../tabular-review'
import { ErrorNotice } from './settings-fields'

type MatrixPreset = {
  id: string
  label: string
  name: string
  description: string
  columns: readonly CreateTabularMatrixColumn[]
}

const MATRIX_PRESETS: readonly MatrixPreset[] = [
  {
    id: 'commercial',
    label: 'Commercial Contracts',
    name: 'Commercial Contracts Review',
    description:
      'Compare governing law, liability caps, termination notice, and renewal terms across supplier agreements.',
    columns: [
      {
        label: 'Governing law',
        prompt: 'Which jurisdiction governs the agreement and disputes?',
      },
      {
        label: 'Liability cap',
        prompt: 'What is the aggregate liability cap and any carve-outs?',
      },
      {
        label: 'Termination notice',
        prompt: 'What notice period applies for termination for convenience?',
      },
      {
        label: 'Auto-renewal',
        prompt: 'Does the agreement auto-renew and what is the opt-out window?',
      },
    ],
  },
  {
    id: 'leases',
    label: 'Leases',
    name: 'Commercial Lease Schedule',
    description:
      'Extract term dates, rent review, break clauses, and alienation terms across property leases.',
    columns: [
      {
        label: 'Term & break date',
        prompt: 'What is the lease term and any tenant or landlord break date?',
      },
      {
        label: 'Annual rent',
        prompt: 'What is the headline annual rent and rent review basis?',
      },
      {
        label: 'Repair obligation',
        prompt: 'Is repairing liability full repairing or limited by schedule?',
      },
      {
        label: 'Assignment',
        prompt: 'What conditions apply to assignment or underletting?',
      },
    ],
  },
  {
    id: 'ndas',
    label: 'NDAs',
    name: 'NDA Comparison Matrix',
    description:
      'Check confidentiality survival, permitted disclosures, and governing law across NDAs.',
    columns: [
      {
        label: 'Confidentiality term',
        prompt: 'How long do confidentiality obligations survive?',
      },
      {
        label: 'Permitted disclosures',
        prompt: 'Who may receive confidential information without consent?',
      },
      {
        label: 'Return of materials',
        prompt: 'What obligations apply to returning or destroying copies?',
      },
      {
        label: 'Governing law',
        prompt: 'Which jurisdiction governs the NDA?',
      },
    ],
  },
]

type ColumnDraft = {
  id: string
  label: string
  prompt: string
}

function toColumnDrafts(
  columns: readonly CreateTabularMatrixColumn[],
): ColumnDraft[] {
  return columns.map((column, index) => ({
    id: `col_${index + 1}`,
    label: column.label,
    prompt: column.prompt,
  }))
}

export function MatterTabularReviewForm({
  matterId,
  onCreated,
  onCancel,
}: {
  matterId: string
  onCreated: (matrixId: string) => void
  onCancel: () => void
}) {
  const createMatrix = useCreateTabularMatrix(matterId)
  const initialPreset = MATRIX_PRESETS[0]
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    initialPreset?.id ?? 'commercial',
  )
  const [name, setName] = useState(initialPreset?.name ?? '')
  const [description, setDescription] = useState(
    initialPreset?.description ?? '',
  )
  const [columns, setColumns] = useState<ColumnDraft[]>(() =>
    toColumnDrafts(initialPreset?.columns ?? [{ label: '', prompt: '' }]),
  )
  const [nextId, setNextId] = useState(columns.length + 1)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  function applyPreset(preset: MatrixPreset) {
    setSelectedPresetId(preset.id)
    setName(preset.name)
    setDescription(preset.description)
    const drafts = toColumnDrafts(preset.columns)
    setColumns(drafts)
    setNextId(drafts.length + 1)
    setErrorMessage(null)
  }

  function updateColumn(id: string, field: 'label' | 'prompt', value: string) {
    setSelectedPresetId('custom')
    setColumns((current) =>
      current.map((col) => (col.id === id ? { ...col, [field]: value } : col)),
    )
  }

  function addColumn() {
    if (columns.length >= 12) return
    setSelectedPresetId('custom')
    setColumns((current) => [
      ...current,
      { id: `col_${nextId}`, label: '', prompt: '' },
    ])
    setNextId((value) => value + 1)
  }

  function removeColumn(id: string) {
    if (columns.length <= 1) return
    setSelectedPresetId('custom')
    setColumns((current) => current.filter((col) => col.id !== id))
  }

  const validColumns = columns
    .map((col) => ({
      label: col.label.trim(),
      prompt: col.prompt.trim(),
    }))
    .filter((col) => col.label.length > 0 && col.prompt.length > 0)

  const canSubmit =
    name.trim().length > 0 &&
    validColumns.length > 0 &&
    validColumns.length === columns.length

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!canSubmit) return
    setErrorMessage(null)
    try {
      const result = await createMatrix.mutateAsync({
        name: name.trim(),
        description: description.trim() || null,
        columns: validColumns,
      })
      onCreated(result.matrix.id)
    } catch (cause) {
      setErrorMessage(
        cause instanceof ApiError
          ? cause.message
          : 'Could not create the review matrix. Try again.',
      )
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3.5 rounded-lg border border-line bg-surface-subtle p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-caption font-medium text-ink">
          Start from a template
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {MATRIX_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset)}
              className={cn(
                'rounded-md border px-2.5 py-1 text-caption transition-colors',
                selectedPresetId === preset.id
                  ? 'border-brand bg-raised font-medium text-ink'
                  : 'border-line bg-raised/60 text-muted hover:text-ink',
              )}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-caption text-muted">
          Matrix name
          <Input
            aria-label="Matrix name"
            placeholder="e.g. Commercial Contracts Review"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={160}
            required
          />
        </label>
        <label className="flex flex-col gap-1 text-caption text-muted">
          Description (optional)
          <Input
            aria-label="Matrix description"
            placeholder="Scope or review instructions"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={500}
          />
        </label>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-caption font-medium text-ink">
            Extraction columns ({columns.length}/12)
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={columns.length >= 12}
            onClick={addColumn}
          >
            <Plus size={14} aria-hidden />
            Add column
          </Button>
        </div>

        <div className="flex flex-col gap-2">
          {columns.map((column, index) => (
            <div
              key={column.id}
              className="grid items-center gap-2 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)_auto]"
            >
              <Input
                aria-label={`Column ${index + 1} label`}
                placeholder="Column header"
                value={column.label}
                onChange={(e) =>
                  updateColumn(column.id, 'label', e.target.value)
                }
                maxLength={80}
                required
              />
              <Input
                aria-label={`Column ${index + 1} prompt`}
                placeholder="Question or extraction instruction"
                value={column.prompt}
                onChange={(e) =>
                  updateColumn(column.id, 'prompt', e.target.value)
                }
                maxLength={300}
                required
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Remove column ${index + 1}`}
                disabled={columns.length <= 1}
                onClick={() => removeColumn(column.id)}
              >
                <Trash size={14} aria-hidden />
              </Button>
            </div>
          ))}
        </div>
      </div>

      {errorMessage ? <ErrorNotice message={errorMessage} /> : null}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          loading={createMatrix.isPending}
          disabled={!canSubmit}
        >
          Create matrix
        </Button>
      </div>
    </form>
  )
}
