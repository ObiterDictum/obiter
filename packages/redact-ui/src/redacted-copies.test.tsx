import '@obiter/test-dom'
import { beforeEach, describe, expect, it, mock } from 'bun:test'
import { fireEvent, render, screen } from '@testing-library/react'
import { vi } from '../../../scripts/test/vitest-compat'
import type { RedactedCopyListItem } from '@obiter/contracts'

const hooks = vi.hoisted(() => ({
  useRedactedCopies: vi.fn(),
  useSaveToMatter: vi.fn(() => ({
    mutate: vi.fn(),
    isPending: false,
    error: null,
    data: undefined,
    reset: vi.fn(),
  })),
}))

const hooksModuleKeys = Object.fromEntries(
  Object.keys(await import('./hooks')).map((key) => [key, undefined]),
)
mock.module('./hooks', () =>
  Object.assign({ ...hooksModuleKeys }, (() => hooks)()),
)

const shell = vi.hoisted(() => ({ useMattersList: vi.fn() }))
const appShellModule = { ...(await import('@obiter/app-shell')) }
const appShellModuleKeys = Object.fromEntries(
  Object.keys(await import('@obiter/app-shell')).map((key) => [key, undefined]),
)
mock.module('@obiter/app-shell', () =>
  Object.assign(
    { ...appShellModuleKeys },
    (() => ({ ...appShellModule, useMattersList: shell.useMattersList }))(),
  ),
)

const { RedactedCopiesCard } = await import('./redacted-copies')

const filed: RedactedCopyListItem = {
  state: 'filed',
  documentId: 'doc_redacted',
  matterId: 'mtr_1',
  matterName: 'Okafor v Lumen Logistics',
  name: 'Redacted document',
  fileType: 'docx',
  disclosureSafe: false,
  createdAt: '2026-12-20T10:00:00.000Z',
}

const notFiled: RedactedCopyListItem = {
  state: 'not_filed',
  runId: 'red_1',
  sourceFilename: 'bundle.pdf',
  matterId: 'mtr_1',
  matterName: 'Okafor v Lumen Logistics',
  canSaveToMatter: true,
  fileType: 'pdf',
  disclosureSafe: true,
  createdAt: '2026-12-21T10:00:00.000Z',
}

const returned: RedactedCopyListItem = {
  state: 'returned',
  runId: 'red_2',
  sourceFilename: 'statement.docx',
  documentId: 'doc_original',
  versionId: 'ver_9',
  matterId: 'mtr_2',
  matterName: 'Ellison v Meridian',
  fileType: 'docx',
  disclosureSafe: false,
  createdAt: '2026-12-22T10:00:00.000Z',
}

function renderList(copies: RedactedCopyListItem[], onOpenRun = vi.fn()) {
  hooks.useRedactedCopies.mockReturnValue({
    isPending: false,
    error: null,
    data: { copies },
    refetch: vi.fn(),
  })
  const onOpenDocument = vi.fn()
  render(
    <RedactedCopiesCard
      onOpenDocument={onOpenDocument}
      onOpenRun={onOpenRun}
    />,
  )
  return onOpenDocument
}

beforeEach(() => {
  vi.clearAllMocks()
  shell.useMattersList.mockReturnValue({
    isPending: false,
    error: null,
    data: [{ id: 'mtr_1', name: 'Okafor v Lumen Logistics' }],
  })
})

describe('the Redacted list', () => {
  it('shows a filed copy with its matter and opens the document', () => {
    const onOpenDocument = renderList([filed])
    expect(screen.getByRole('heading', { name: 'Redacted' })).toBeTruthy()
    expect(screen.getByText('Redacted document')).toBeTruthy()
    expect(
      screen.getByText(/Okafor v Lumen Logistics · Word document/u),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Open' }))
    expect(onOpenDocument).toHaveBeenCalledWith({
      matterId: 'mtr_1',
      documentId: 'doc_redacted',
    })
  })

  it('offers Save to matter on an unfiled copy only when the server allows it', () => {
    renderList([
      notFiled,
      { ...notFiled, runId: 'red_3', canSaveToMatter: false },
    ])
    expect(screen.getAllByText(/Not filed/u)).toHaveLength(2)
    expect(
      screen.getAllByRole('button', { name: 'Save to matter' }),
    ).toHaveLength(1)
  })

  it('opens the finished redaction from an unfiled copy', () => {
    const onOpenRun = vi.fn()
    renderList([notFiled], onOpenRun)
    fireEvent.click(screen.getByRole('button', { name: 'Open' }))
    expect(onOpenRun).toHaveBeenCalledWith('red_1')
  })

  it('asks people to check every page rather than promising it is safe', () => {
    renderList([notFiled])
    expect(screen.getByText('Check every page before you send it')).toBeTruthy()
    expect(screen.queryByText(/Safe to disclose/u)).toBeNull()
  })

  it('never offers Save to matter for a copy returned to its original', () => {
    renderList([returned])
    expect(screen.getByText(/returned to the original/u)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Save to matter' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Open' })).toBeTruthy()
  })

  it('says no copy has been finalised yet when the list is empty', () => {
    renderList([])
    expect(screen.getByText('No redacted copies yet')).toBeTruthy()
  })

  it('reports a list it could not load and offers another try', () => {
    const refetch = vi.fn()
    hooks.useRedactedCopies.mockReturnValue({
      isPending: false,
      error: new Error('The API is unavailable.'),
      data: undefined,
      refetch,
    })
    render(<RedactedCopiesCard />)
    expect(screen.getByText('Redacted copies are unavailable')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(refetch).toHaveBeenCalled()
  })
})
