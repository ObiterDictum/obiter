import { command, commandDisabled, commandReason } from './editor-test-commands'

import '@obiter/test-dom'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../../../scripts/test/vitest-compat'

const documentHook = vi.hoisted(() => ({ useDocument: vi.fn() }))
const runsHook = vi.hoisted(() => ({
  useDocumentVerificationRuns: vi.fn(),
  useCreateVerificationRun: vi.fn(),
  useVerificationFindings: vi.fn(),
  latestVerificationRun: vi.fn(),
}))

const documentsModule = { ...(await import('../../documents')) }
const documentsModuleKeys = Object.fromEntries(
  Object.keys(await import('../../documents')).map((key) => [key, undefined]),
)
mock.module('../../documents', () =>
  Object.assign(
    { ...documentsModuleKeys },
    (() => {
      const actual = documentsModule
      return { ...actual, useDocument: documentHook.useDocument }
    })(),
  ),
)
const verificationRunsModule = { ...(await import('../../verification-runs')) }
const verificationRunsModuleKeys = Object.fromEntries(
  Object.keys(await import('../../verification-runs')).map((key) => [
    key,
    undefined,
  ]),
)
mock.module('../../verification-runs', () =>
  Object.assign(
    { ...verificationRunsModuleKeys },
    (() => {
      const actual = verificationRunsModule
      return {
        ...actual,
        useDocumentVerificationRuns: runsHook.useDocumentVerificationRuns,
        useCreateVerificationRun: runsHook.useCreateVerificationRun,
        useVerificationFindings: runsHook.useVerificationFindings,
        latestVerificationRun: runsHook.latestVerificationRun,
      }
    })(),
  ),
)

const { bodyEditor, mountSaveDocumentWorkspace, saveState, validationFailed } =
  await import('./docx-workspace-save-harness')

function mountGate(options: {
  editAsync?: ReturnType<typeof vi.fn>
  paragraphs?: readonly string[]
}) {
  return mountSaveDocumentWorkspace(options)
}

function checkCitations() {
  return command('Check citations')
}

function saveButton() {
  return command('Save') as HTMLButtonElement
}

function edit(text: string) {
  fireEvent.click(screen.getByText('Hello'))
  fireEvent.change(bodyEditor(), { target: { value: text } })
}

beforeEach(() => {
  documentHook.useDocument.mockReturnValue({
    isPending: false,
    isError: false,
    data: {
      document: {
        currentVersion: { id: 'ver_1', documentStatus: 'ready' },
      },
    },
  })
  runsHook.useDocumentVerificationRuns.mockReturnValue({
    isPending: false,
    isError: false,
    data: { runs: [] },
  })
  runsHook.useCreateVerificationRun.mockReturnValue({
    isPending: false,
    mutate: vi.fn(),
    error: null,
  })
  runsHook.useVerificationFindings.mockReturnValue({
    isPending: false,
    isError: false,
    findings: [],
  })
  runsHook.latestVerificationRun.mockReturnValue(null)
})

describe('V5 verification gate against the E45 save owner', () => {
  it('disables verification while the document has unsaved edits', async () => {
    mountGate({ editAsync: vi.fn() })
    await waitFor(() => expect(commandDisabled(checkCitations())).toBe(false))

    edit('Hello world')

    await waitFor(() => expect(commandDisabled(checkCitations())).toBe(true))
    expect(commandReason(checkCitations())).toContain(
      'Save before verification',
    )
  })

  it('keeps a partial-bold draft coherent when the save is rejected', async () => {
    const editAsync = vi.fn().mockRejectedValue(validationFailed)
    mountGate({ editAsync })
    edit('Hello!')
    const editor = bodyEditor()
    editor.setSelectionRange(0, 2)
    fireEvent.select(editor)
    fireEvent.mouseUp(editor)
    fireEvent.click(command('Bold'))
    await waitFor(() => expect(commandDisabled(checkCitations())).toBe(true))

    fireEvent.click(saveButton())
    await waitFor(() => expect(saveState()).toBe('unsaved'))
    expect(commandDisabled(checkCitations())).toBe(true)
    expect(commandReason(checkCitations())).toContain(
      'Save before verification',
    )
    expect(bodyEditor().value).toBe('Hello!')
    expect(bodyEditor().value).not.toBe('Hello!llo')
  })

  it('keeps verification disabled when text was typed while a save was in flight', async () => {
    let resolveFirst: (value: unknown) => void = () => undefined
    const editAsync = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve
          }),
      )
      .mockResolvedValue({
        documentId: 'doc_1',
        versionId: 'ver_3',
        versionNumber: 3,
      })
    mountGate({ editAsync })
    edit('Hello first')
    await waitFor(() => expect(commandDisabled(checkCitations())).toBe(true))
    fireEvent.click(saveButton())
    await waitFor(() => expect(editAsync).toHaveBeenCalledTimes(1))

    fireEvent.change(bodyEditor(), { target: { value: 'Hello second' } })
    await act(async () => {
      resolveFirst({
        documentId: 'doc_1',
        versionId: 'ver_2',
        versionNumber: 2,
      })
    })

    await waitFor(() => expect(saveState()).toBe('unsaved'))
    expect(commandDisabled(checkCitations())).toBe(true)
    expect(commandReason(checkCitations())).toContain(
      'Save before verification',
    )
  })

  it('opens the dock from the menu entry without starting a second run', async () => {
    mountGate({ editAsync: vi.fn() })
    await waitFor(() => expect(commandDisabled(checkCitations())).toBe(false))

    fireEvent.click(command('Verify citations'))
    expect(
      await screen.findByRole('region', { name: 'Verification' }),
    ).toBeTruthy()
  })
})
