import { describe, expect, it } from 'bun:test'
import {
  createTabularMatrixRequestSchema,
  runTabularMatrixResponseSchema,
  tabularCellSchema,
  tabularCellStatusSchema,
  tabularColumnSchema,
  tabularMatrixDetailResponseSchema,
  tabularMatrixListResponseSchema,
  tabularMatrixSchema,
} from './index'

const sampleColumn = {
  id: 'col_1',
  key: 'governing_law',
  label: 'Governing law',
  prompt: 'Which jurisdiction governs the agreement and disputes?',
}

const sampleMatrix = {
  id: 'mat_1',
  matterId: 'mtr_1',
  name: 'Commercial Contracts Review',
  description: 'Core risk terms across active supplier agreements.',
  columns: [sampleColumn],
  documentCount: 3,
  createdAt: '2026-06-18T10:00:00.000Z',
  updatedAt: '2026-06-18T10:05:00.000Z',
}

const sampleCell = {
  id: 'cell_1',
  columnKey: 'governing_law',
  documentId: 'doc_1',
  versionId: 'ver_1',
  documentName: 'Master Services Agreement - Apex Cloud.docx',
  value: 'England and Wales',
  status: 'extracted' as const,
  sourceExcerpt:
    'This Agreement shall be governed by and construed in accordance with the laws of England and Wales.',
  sourceReference: 'Clause 18.1',
}

describe('tabular review contracts', () => {
  it('parses valid columns, cells, matrices, list, detail, and run responses', () => {
    expect(tabularColumnSchema.parse(sampleColumn)).toEqual(sampleColumn)
    expect(tabularCellStatusSchema.parse('extracted')).toBe('extracted')
    expect(tabularCellStatusSchema.parse('not_found')).toBe('not_found')
    expect(tabularCellStatusSchema.parse('uncertain')).toBe('uncertain')
    expect(tabularCellSchema.parse(sampleCell)).toEqual(sampleCell)
    expect(tabularMatrixSchema.parse(sampleMatrix)).toEqual(sampleMatrix)
    expect(
      tabularMatrixListResponseSchema.parse({ matrices: [sampleMatrix] }),
    ).toEqual({ matrices: [sampleMatrix] })
    expect(
      tabularMatrixDetailResponseSchema.parse({
        matrix: sampleMatrix,
        cells: [sampleCell],
      }),
    ).toEqual({ matrix: sampleMatrix, cells: [sampleCell] })
    expect(
      runTabularMatrixResponseSchema.parse({
        matrix: sampleMatrix,
        cells: [sampleCell],
        documentsScanned: 3,
      }),
    ).toEqual({
      matrix: sampleMatrix,
      cells: [sampleCell],
      documentsScanned: 3,
    })
  })

  it('accepts nullable fields on cells and matrices', () => {
    const notFoundCell = {
      ...sampleCell,
      id: 'cell_2',
      versionId: null,
      value: null,
      status: 'not_found' as const,
      sourceExcerpt: null,
      sourceReference: null,
    }
    expect(tabularCellSchema.parse(notFoundCell)).toEqual(notFoundCell)
    expect(
      tabularMatrixSchema.parse({ ...sampleMatrix, description: null })
        .description,
    ).toBeNull()
  })

  it('rejects unknown fields in strict schemas and invalid cell statuses', () => {
    expect(
      tabularColumnSchema.safeParse({ ...sampleColumn, extra: true }).success,
    ).toBe(false)
    expect(
      tabularCellSchema.safeParse({ ...sampleCell, extra: 'nope' }).success,
    ).toBe(false)
    expect(
      tabularCellSchema.safeParse({ ...sampleCell, status: 'pending' }).success,
    ).toBe(false)
    expect(
      tabularMatrixSchema.safeParse({ ...sampleMatrix, columns: [] }).success,
    ).toBe(false)
    expect(
      runTabularMatrixResponseSchema.safeParse({
        matrix: sampleMatrix,
        cells: [sampleCell],
        documentsScanned: -1,
      }).success,
    ).toBe(false)
  })

  it('enforces create matrix request column count and trimming rules', () => {
    const valid = createTabularMatrixRequestSchema.parse({
      name: '  NDA Review  ',
      description: '  Standard mutual NDA terms  ',
      columns: [
        {
          label: '  Confidentiality term  ',
          prompt: '  How long do confidentiality obligations survive?  ',
        },
      ],
    })
    expect(valid.name).toBe('NDA Review')
    expect(valid.description).toBe('Standard mutual NDA terms')
    expect(valid.columns[0]?.label).toBe('Confidentiality term')

    expect(
      createTabularMatrixRequestSchema.safeParse({
        name: 'Empty',
        columns: [],
      }).success,
    ).toBe(false)

    const tooManyColumns = Array.from({ length: 13 }, (_, index) => ({
      label: `Column ${index + 1}`,
      prompt: `Prompt ${index + 1}`,
    }))
    expect(
      createTabularMatrixRequestSchema.safeParse({
        name: 'Too wide',
        columns: tooManyColumns,
      }).success,
    ).toBe(false)
  })
})
