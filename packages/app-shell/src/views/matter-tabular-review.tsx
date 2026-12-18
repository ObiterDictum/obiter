import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import type {
  TabularCell,
  TabularColumn,
  TabularMatrix,
} from '@obiter/contracts'
import { Badge, Button, EmptyState, Skeleton, cn, useToast } from '@obiter/ui'
import {
  ArrowsClockwise,
  DownloadSimple,
  FileText,
  Plus,
  Table,
  Trash,
  Warning,
} from '@obiter/ui/icons'
import { ApiError, isApiNotFound } from '../api'
import {
  useDeleteTabularMatrix,
  useRunTabularMatrix,
  useTabularMatricesList,
  useTabularMatrixDetail,
} from '../tabular-review'
import { MatterTabularReviewForm } from './matter-tabular-review-form'
import { ErrorNotice } from './settings-fields'

type MatrixRow = {
  documentId: string
  documentName: string
  cellsByColumnKey: Map<string, TabularCell>
}

function buildMatrixRows(cells: readonly TabularCell[]): MatrixRow[] {
  const byDoc = new Map<string, MatrixRow>()
  for (const cell of cells) {
    let row = byDoc.get(cell.documentId)
    if (!row) {
      row = {
        documentId: cell.documentId,
        documentName: cell.documentName,
        cellsByColumnKey: new Map(),
      }
      byDoc.set(cell.documentId, row)
    }
    row.cellsByColumnKey.set(cell.columnKey, cell)
  }
  return Array.from(byDoc.values())
}

function csvEscape(value: string): string {
  if (/[",\r\n]/u.test(value)) {
    return `"${value.replaceAll('"', '""')}"`
  }
  return value
}

function downloadMatrixCsv(
  matrix: TabularMatrix,
  rows: readonly MatrixRow[],
): void {
  const header = [
    'Document',
    ...matrix.columns.flatMap((column) => [
      column.label,
      `${column.label} (Source)`,
    ]),
  ]
    .map(csvEscape)
    .join(',')

  const body = rows.map((row) =>
    [
      csvEscape(row.documentName),
      ...matrix.columns.flatMap((column) => {
        const cell = row.cellsByColumnKey.get(column.key)
        const value =
          !cell || cell.status === 'not_found' || !cell.value
            ? 'Not stated'
            : cell.status === 'uncertain'
              ? `${cell.value} (Uncertain)`
              : cell.value
        const source = cell?.sourceReference ?? ''
        return [csvEscape(value), csvEscape(source)]
      }),
    ].join(','),
  )

  const blob = new Blob([[header, ...body].join('\n')], {
    type: 'text/csv;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${matrix.name.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}-matrix.csv`
  link.click()
  URL.revokeObjectURL(url)
}

function MatrixCellView({
  matterId,
  cell,
  expanded,
  onToggleExcerpt,
}: {
  matterId: string
  cell: TabularCell | undefined
  expanded: boolean
  onToggleExcerpt: () => void
}) {
  if (!cell || cell.status === 'not_found' || !cell.value) {
    return <span className="text-[11px] italic text-subtle">Not stated</span>
  }

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex flex-wrap items-start gap-1.5">
        <span className="break-words text-[13px] font-medium leading-snug text-ink">
          {cell.value}
        </span>
        {cell.status === 'uncertain' ? (
          <Badge tone="warning">
            <Warning size={11} aria-hidden />
            Uncertain
          </Badge>
        ) : null}
      </div>

      {cell.sourceExcerpt ? (
        <div className="flex min-w-0 flex-col gap-1">
          <p
            className={cn(
              'break-words border-l-2 border-line pl-2 text-[11px] italic leading-relaxed text-muted',
              expanded ? null : 'line-clamp-2',
            )}
          >
            “{cell.sourceExcerpt}”
          </p>
          {cell.sourceExcerpt.length > 90 ? (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={onToggleExcerpt}
              className="w-fit text-[11px] text-subtle underline-offset-2 hover:text-ink hover:underline"
            >
              {expanded ? 'Show less' : 'Expand excerpt'}
            </button>
          ) : null}
        </div>
      ) : null}

      <Link
        to="/matters/$matterId/documents/$documentId"
        params={{ matterId, documentId: cell.documentId }}
        className="inline-flex w-fit max-w-full items-center gap-1 text-[11px] text-brand hover:underline"
      >
        <FileText size={11} className="shrink-0" aria-hidden />
        <span className="break-words">
          {cell.sourceReference ?? 'View source'}
        </span>
      </Link>
    </div>
  )
}

function MatrixGrid({
  matterId,
  columns,
  rows,
}: {
  matterId: string
  columns: readonly TabularColumn[]
  rows: readonly MatrixRow[]
}) {
  const [expandedCells, setExpandedCells] = useState<ReadonlySet<string>>(
    () => new Set(),
  )

  function toggleCell(cellId: string) {
    setExpandedCells((current) => {
      const next = new Set(current)
      if (next.has(cellId)) next.delete(cellId)
      else next.add(cellId)
      return next
    })
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        title="No extracted rows yet"
        body="Run extraction to scan the matter documents against these columns and populate cited answers."
      />
    )
  }

  const fitToPanel = columns.length <= 5

  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-raised">
      <table
        className={cn(
          'w-full border-collapse text-left',
          fitToPanel ? 'table-fixed' : 'min-w-[960px]',
        )}
      >
        <thead>
          <tr className="border-b border-line bg-surface-subtle">
            <th
              scope="col"
              className={cn(
                'px-3 py-2.5 align-top text-[11px] font-medium text-muted',
                fitToPanel ? 'w-[19%]' : 'w-44 min-w-[140px]',
              )}
            >
              Document
            </th>
            {columns.map((column) => (
              <th
                key={column.id}
                scope="col"
                className={cn(
                  'border-l border-line px-3 py-2.5 align-top',
                  fitToPanel ? null : 'min-w-[180px]',
                )}
              >
                <div className="break-words text-[13px] font-medium leading-snug text-ink">
                  {column.label}
                </div>
                <div className="mt-0.5 break-words text-[11px] font-normal leading-snug text-subtle">
                  {column.prompt}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => (
            <tr key={row.documentId} className="align-top">
              <th
                scope="row"
                className="px-3 py-2.5 text-left font-normal text-ink"
              >
                <Link
                  to="/matters/$matterId/documents/$documentId"
                  params={{ matterId, documentId: row.documentId }}
                  className="inline-flex max-w-full items-start gap-1.5 text-[13px] font-medium leading-snug text-ink hover:text-brand hover:underline"
                >
                  <FileText
                    size={13}
                    className="mt-0.5 shrink-0 text-muted"
                    aria-hidden
                  />
                  <span className="min-w-0 break-words">
                    {row.documentName}
                  </span>
                </Link>
              </th>
              {columns.map((column) => {
                const cell = row.cellsByColumnKey.get(column.key)
                const cellId = cell?.id ?? `${row.documentId}:${column.key}`
                return (
                  <td
                    key={column.id}
                    className="border-l border-line px-3 py-2.5 align-top"
                  >
                    <MatrixCellView
                      matterId={matterId}
                      cell={cell}
                      expanded={expandedCells.has(cellId)}
                      onToggleExcerpt={() => toggleCell(cellId)}
                    />
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function MatterTabularReviewSection({ matterId }: { matterId: string }) {
  const [selectedMatrixId, setSelectedMatrixId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const { toast } = useToast()

  const listQuery = useTabularMatricesList(matterId)
  const matrices = listQuery.data?.matrices ?? []
  const activeMatrixId =
    selectedMatrixId && matrices.some((item) => item.id === selectedMatrixId)
      ? selectedMatrixId
      : (matrices[0]?.id ?? null)

  const detailQuery = useTabularMatrixDetail(matterId, activeMatrixId)
  const runMatrix = useRunTabularMatrix(matterId)
  const deleteMatrix = useDeleteTabularMatrix(matterId)

  const activeMatrix =
    detailQuery.data?.matrix ??
    matrices.find((item) => item.id === activeMatrixId) ??
    null
  const cells = detailQuery.data?.cells ?? []
  const rows = buildMatrixRows(cells)
  const unavailable = listQuery.isError && isApiNotFound(listQuery.error)

  async function handleRunExtraction() {
    if (!activeMatrixId) return
    try {
      const result = await runMatrix.mutateAsync(activeMatrixId)
      toast({
        title: 'Matrix extraction complete',
        description: `Scanned ${result.documentsScanned} ${result.documentsScanned === 1 ? 'document' : 'documents'} across ${result.matrix.columns.length} ${result.matrix.columns.length === 1 ? 'column' : 'columns'}.`,
      })
    } catch (cause) {
      toast({
        title: 'Extraction failed',
        description:
          cause instanceof ApiError
            ? cause.message
            : 'Could not extract matrix values from matter documents.',
        tone: 'danger',
      })
    }
  }

  async function handleDeleteMatrix(matrix: TabularMatrix) {
    setDeletingId(matrix.id)
    try {
      await deleteMatrix.mutateAsync(matrix.id)
      if (selectedMatrixId === matrix.id) {
        setSelectedMatrixId(null)
      }
      toast({ title: `Deleted ${matrix.name}` })
    } catch (cause) {
      toast({
        title: 'Delete failed',
        description:
          cause instanceof ApiError
            ? cause.message
            : 'Could not delete this review matrix.',
        tone: 'danger',
      })
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <section
      aria-labelledby="matter-tabular-review"
      className="mt-4 min-w-0 space-y-4 pt-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Table size={18} className="text-muted" aria-hidden />
          <h2 id="matter-tabular-review" className="text-section text-ink">
            Matrix review
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={runMatrix.isPending}
            disabled={!activeMatrixId || listQuery.isPending || unavailable}
            onClick={handleRunExtraction}
          >
            <ArrowsClockwise size={14} aria-hidden />
            Run extraction
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!activeMatrix || rows.length === 0}
            onClick={() => {
              if (activeMatrix) downloadMatrixCsv(activeMatrix, rows)
            }}
          >
            <DownloadSimple size={14} aria-hidden />
            Export CSV
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={listQuery.isPending || unavailable}
            onClick={() => setCreating((current) => !current)}
          >
            <Plus size={14} aria-hidden />
            New matrix
          </Button>
        </div>
      </div>

      {creating ? (
        <MatterTabularReviewForm
          matterId={matterId}
          onCreated={(matrixId) => {
            setSelectedMatrixId(matrixId)
            setCreating(false)
          }}
          onCancel={() => setCreating(false)}
        />
      ) : null}

      {listQuery.isPending ? (
        <Skeleton className="h-40" />
      ) : unavailable ? (
        <EmptyState
          title="Matrix review is not enabled on this server yet"
          body="Structured document comparison matrices will appear here once enabled."
        />
      ) : listQuery.isError ? (
        <ErrorNotice
          message={
            listQuery.error instanceof ApiError
              ? listQuery.error.message
              : 'Matrix reviews could not be loaded.'
          }
        />
      ) : matrices.length === 0 ? (
        <EmptyState
          title="No review matrices yet"
          body="Create a matrix to compare key clauses across matter documents with linked source citations."
        />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {matrices.map((matrix) => {
                const selected = matrix.id === activeMatrixId
                return (
                  <button
                    key={matrix.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setSelectedMatrixId(matrix.id)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-caption transition-colors',
                      selected
                        ? 'border-brand bg-raised font-medium text-ink shadow-xs'
                        : 'border-line bg-surface-subtle text-muted hover:text-ink',
                    )}
                  >
                    <span>{matrix.name}</span>
                    <span className="text-subtle">
                      ({matrix.documentCount}{' '}
                      {matrix.documentCount === 1 ? 'doc' : 'docs'})
                    </span>
                  </button>
                )
              })}
            </div>
            {activeMatrix ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Delete ${activeMatrix.name}`}
                disabled={deletingId === activeMatrix.id}
                onClick={() => handleDeleteMatrix(activeMatrix)}
              >
                <Trash size={14} aria-hidden />
                Delete
              </Button>
            ) : null}
          </div>

          {activeMatrix?.description ? (
            <p className="text-meta text-muted">{activeMatrix.description}</p>
          ) : null}

          {detailQuery.isPending ? (
            <Skeleton className="h-44" />
          ) : detailQuery.isError ? (
            <ErrorNotice
              message={
                detailQuery.error instanceof ApiError
                  ? detailQuery.error.message
                  : 'Matrix results could not be loaded.'
              }
            />
          ) : activeMatrix ? (
            <MatrixGrid
              matterId={matterId}
              columns={activeMatrix.columns}
              rows={rows}
            />
          ) : null}
        </div>
      )}
    </section>
  )
}
