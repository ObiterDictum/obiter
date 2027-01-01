import '@obiter/test-dom'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../scripts/test/vitest-compat'

const hooks = vi.hoisted(() => ({
  useRedactionRuns: vi.fn(),
  useRedactedCopies: vi.fn(),
  useCreateRedactionRun: vi.fn(),
  useCreateUploadedRedactionRun: vi.fn(),
  useDeleteRedactionRun: vi.fn(),
  useSaveToMatter: vi.fn(),
}))

const hooksModuleKeys = Object.fromEntries(
  Object.keys(await import('./hooks')).map((key) => [key, undefined]),
)
mock.module('./hooks', () =>
  Object.assign({ ...hooksModuleKeys }, (() => hooks)()),
)

const ui = vi.hoisted(() => ({ useToast: vi.fn() }))
const obiterUiModule = { ...(await import('@obiter/ui')) }
const obiterUiModuleKeys = Object.fromEntries(
  Object.keys(await import('@obiter/ui')).map((key) => [key, undefined]),
)
mock.module('@obiter/ui', () =>
  Object.assign(
    { ...obiterUiModuleKeys },
    (() => ({ ...obiterUiModule, useToast: ui.useToast }))(),
  ),
)

const shell = vi.hoisted(() => ({
  useCurrentUser: vi.fn(),
  useMattersList: vi.fn(),
}))
const obiterAppShellModule = { ...(await import('@obiter/app-shell')) }
const obiterAppShellModuleKeys = Object.fromEntries(
  Object.keys(await import('@obiter/app-shell')).map((key) => [key, undefined]),
)
mock.module('@obiter/app-shell', () =>
  Object.assign(
    { ...obiterAppShellModuleKeys },
    (() => ({
      ...obiterAppShellModule,
      useCurrentUser: shell.useCurrentUser,
      useMattersList: shell.useMattersList,
    }))(),
  ),
)

const { RedactionRunsView } = await import('./runs')

function run(overrides: Record<string, unknown>) {
  return {
    id: 'red_1',
    sourceFilename: 'statement.pdf',
    matterId: null,
    matterName: null,
    status: 'ready_for_review',
    detectionMode: 'model+supplement',
    replacesRunId: null,
    replacementRunId: null,
    returnedDocumentVersionId: null,
    createdAt: '2026-10-26T14:00:00.000Z',
    summary: { totalSpans: 21, reviewedCount: 18 },
    ...overrides,
  }
}

beforeEach(() => {
  hooks.useRedactionRuns.mockReturnValue({
    isPending: false,
    data: { runs: [] },
  })
  hooks.useRedactedCopies.mockReturnValue({
    isPending: false,
    error: null,
    data: { copies: [] },
  })
  hooks.useCreateRedactionRun.mockReturnValue({ mutate: vi.fn() })
  hooks.useCreateUploadedRedactionRun.mockReturnValue({ mutate: vi.fn() })
  hooks.useDeleteRedactionRun.mockReturnValue({ mutateAsync: vi.fn() })
  hooks.useSaveToMatter.mockReturnValue({
    mutate: vi.fn(),
    isPending: false,
    error: null,
    data: undefined,
    reset: vi.fn(),
  })
  ui.useToast.mockReturnValue({ toast: vi.fn() })
  shell.useMattersList.mockReturnValue({
    isPending: false,
    error: null,
    data: [{ id: 'mtr_1', name: 'Okafor v Lumen Logistics' }],
  })
  shell.useCurrentUser.mockReturnValue({
    data: {
      user: {
        id: 'usr_1',
        email: 'lex@obiter.dev',
        name: 'Lex',
        role: 'owner',
      },
      organisation: { id: 'org_1', name: 'Obiter Legal', plan: 'private_beta' },
    },
  })
})

describe('RedactionRunsView', () => {
  it('leads with the upload and keeps pasted text as an alternative', () => {
    render(<RedactionRunsView onOpenRun={vi.fn()} />)

    const upload = screen.getByLabelText('Upload a document to redact')
    expect(upload).toHaveProperty('accept', expect.stringContaining('.docx'))
    expect(upload).toHaveProperty('accept', expect.stringContaining('.txt'))
    expect(upload).toHaveProperty('accept', expect.stringContaining('.pdf'))
    expect(screen.getByText('Drop the document here')).toBeTruthy()
    expect(screen.getByText(/Up to 25 MB/u)).toBeTruthy()
    expect(screen.getByText(/The original is never changed/u)).toBeTruthy()
    expect(screen.queryByLabelText('Document text')).toBeNull()
    expect(screen.getByText(/For a short extract/u)).toBeTruthy()
    const paste = screen.getByRole('button', { name: 'Paste text instead' })
    expect(paste.className).not.toContain('ghost')
    fireEvent.click(paste)
    expect(screen.getByLabelText('Document text')).toBeTruthy()
  })

  it('explains the module and opens the file picker when there are no runs yet', () => {
    render(<RedactionRunsView onOpenRun={vi.fn()} />)

    expect(screen.getByText('No redaction runs yet')).toBeTruthy()
    expect(
      screen.getByText(/Redact finds the personal details in a document/u),
    ).toBeTruthy()
    const picker = screen.getByLabelText('Upload a document to redact')
    const openPicker = vi.spyOn(picker, 'click')

    fireEvent.click(screen.getByRole('button', { name: 'Choose a document' }))

    expect(openPicker).toHaveBeenCalled()
  })

  it('keeps the Redacted list above the help text, straight after the recent runs', () => {
    hooks.useRedactedCopies.mockReturnValue({
      isPending: false,
      error: null,
      data: {
        copies: [
          {
            state: 'not_filed',
            runId: 'red_1',
            sourceFilename: 'statement.pdf',
            matterId: null,
            matterName: null,
            canSaveToMatter: true,
            fileType: 'pdf',
            disclosureSafe: true,
            createdAt: '2026-12-21T10:00:00.000Z',
          },
        ],
      },
    })
    render(<RedactionRunsView onOpenRun={vi.fn()} />)

    const runs = screen.getByRole('heading', { name: 'Recent runs' })
    const redacted = screen.getByRole('heading', { name: 'Redacted' })
    const help = screen.getByRole('heading', { name: 'Before you start' })
    expect(
      runs.compareDocumentPosition(redacted) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      redacted.compareDocumentPosition(help) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('describes the schedule as a list of decisions that never reproduces the removed words', () => {
    render(<RedactionRunsView onOpenRun={vi.fn()} />)

    const schedule = screen.getByText('Schedule').nextElementSibling
    expect(schedule?.textContent).toContain('not the words removed')
    expect(schedule?.textContent).not.toContain('original redacted text')
  })

  it('keeps delete behind a menu and a confirmation, away from Continue', () => {
    const mutateAsync = vi.fn()
    hooks.useDeleteRedactionRun.mockReturnValue({ mutateAsync })
    hooks.useRedactionRuns.mockReturnValue({
      isPending: false,
      data: { runs: [run({ status: 'reviewing' })] },
    })
    render(<RedactionRunsView onOpenRun={vi.fn()} />)
    expect(
      screen.queryByRole('button', { name: /^Delete run for/u }),
    ).toBeNull()
    fireEvent.click(
      screen.getByRole('button', {
        name: 'More actions for statement.pdf',
      }),
    )
    fireEvent.click(screen.getByRole('menuitem', { name: /Delete run/u }))
    expect(screen.getByText('Delete redaction run')).toBeTruthy()
    expect(screen.getByText(/Removals are soft/u)).toBeTruthy()
    expect(mutateAsync).not.toHaveBeenCalled()
  })

  it('keeps the dialog open and says the run was not deleted when the request fails', async () => {
    hooks.useDeleteRedactionRun.mockReturnValue({
      mutateAsync: vi.fn().mockRejectedValue(new Error('network down')),
      isPending: false,
    })
    hooks.useRedactionRuns.mockReturnValue({
      isPending: false,
      data: { runs: [run({ status: 'reviewing' })] },
    })
    render(<RedactionRunsView onOpenRun={vi.fn()} />)
    fireEvent.click(
      screen.getByRole('button', {
        name: 'More actions for statement.pdf',
      }),
    )
    fireEvent.click(screen.getByRole('menuitem', { name: /Delete run/u }))
    fireEvent.click(await screen.findByRole('button', { name: 'Delete run' }))

    expect(
      await screen.findByText(
        'The redaction run could not be deleted. Try again.',
      ),
    ).toBeTruthy()
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('reports an upload that failed instead of pretending a run started', () => {
    hooks.useCreateUploadedRedactionRun.mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
      error: new Error('Only DOCX, PDF and text files are supported.'),
    })
    render(<RedactionRunsView onOpenRun={vi.fn()} />)
    expect(screen.getByRole('alert').textContent).toContain(
      'The document was not uploaded, so no run was started.',
    )
  })

  it('states what each run is doing, what is undecided and why a run failed', () => {
    hooks.useRedactionRuns.mockReturnValue({
      isPending: false,
      data: {
        runs: [
          run({ id: 'red_reviewing', status: 'reviewing' }),
          run({
            id: 'red_failed',
            sourceFilename: 'scan.pdf',
            status: 'failed',
            summary: {
              totalSpans: 0,
              reviewedCount: 0,
              failureReason: 'No text layer was found in this PDF.',
            },
          }),
          run({
            id: 'red_done',
            sourceFilename: 'bundle.pdf',
            status: 'finalized',
          }),
        ],
      },
    })
    render(<RedactionRunsView onOpenRun={vi.fn()} />)

    expect(screen.getByText('In review')).toBeTruthy()
    expect(screen.getByText('Finalised')).toBeTruthy()
    expect(screen.getByText('Failed')).toBeTruthy()
    expect(screen.getAllByText('18 of 21 decided')).toHaveLength(2)
    expect(
      screen.getByText('No text layer was found in this PDF.'),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy()
    expect(screen.queryByText(/Standalone run/u)).toBeNull()
    expect(screen.getByRole('button', { name: 'View' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Details' })).toBeTruthy()
  })
})
