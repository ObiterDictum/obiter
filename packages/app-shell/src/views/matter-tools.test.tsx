import '@obiter/test-dom'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  setClientExportPackEnabled,
  setPassiveTimeTrailEnabled,
} from '../matter-tool-preferences'
import { MatterExportPackSection } from './matter-export-pack'
import { MatterTimeTrailSection } from './matter-time-trail'

const apiFetchValidatedMock = mock()

mock.module('../api', () => ({
  ApiError: class ApiError extends Error {},
  isApiNotFound: () => false,
  apiFetchValidated: apiFetchValidatedMock,
}))

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

beforeEach(() => {
  window.localStorage.clear()
  setPassiveTimeTrailEnabled(false)
  setClientExportPackEnabled(false)
  apiFetchValidatedMock.mockReset()
})

afterEach(() => {
  cleanup()
})

describe('Optional matter tools', () => {
  it('stays completely hidden when disabled in user preferences', () => {
    const { container } = renderWithQuery(
      <>
        <MatterTimeTrailSection matterId="mat_1" />
        <MatterExportPackSection matterId="mat_1" matterName="Acme v Beta" />
      </>,
    )
    expect(container.textContent).toBe('')
    expect(apiFetchValidatedMock).not.toHaveBeenCalled()
  })

  it('renders editable daily narratives when Passive time trail is enabled', async () => {
    setPassiveTimeTrailEnabled(true)
    apiFetchValidatedMock.mockResolvedValue({
      matterId: 'mat_1',
      matterName: 'Acme v Beta',
      days: [
        {
          date: '2026-06-18',
          eventCount: 4,
          firstActivityAt: '2026-06-18T09:00:00Z',
          lastActivityAt: '2026-06-18T16:15:00Z',
          draftNarrative:
            'Drafted and reviewed matter documents (3 updates); updated chronology (1 entry).',
          activities: [
            {
              action: 'document.version_saved',
              label: 'Document updates',
              count: 3,
            },
          ],
        },
      ],
    })

    renderWithQuery(<MatterTimeTrailSection matterId="mat_1" />)

    const field = await screen.findByLabelText('Draft narrative for 2026-06-18')
    expect((field as HTMLTextAreaElement).value).toContain('3 updates')

    fireEvent.change(field, {
      target: { value: 'Reviewed witness statement and updated chronology.' },
    })
    expect((field as HTMLTextAreaElement).value).toBe(
      'Reviewed witness statement and updated chronology.',
    )
  })

  it('generates and displays a signed export pack summary when enabled', async () => {
    setClientExportPackEnabled(true)
    const createObjectURL = mock(() => 'blob:mock-pack')
    const revokeObjectURL = mock()
    Object.assign(URL, { createObjectURL, revokeObjectURL })

    const hash = 'b'.repeat(64)
    apiFetchValidatedMock.mockResolvedValue({
      version: 'matter-export-pack-v1',
      organisationId: 'org_1',
      matterId: 'mat_1',
      matterName: 'Acme v Beta',
      generatedByUserId: 'usr_1',
      generatedAt: '2026-06-18T17:00:00Z',
      internalMetadataStripped: true,
      documents: [
        {
          documentId: 'doc_1',
          versionId: 'ver_1',
          filename: 'Particulars.docx',
          fileType: 'docx',
          versionNumber: 1,
          contentSha256: hash,
          updatedAt: '2026-06-18T10:00:00Z',
        },
      ],
      redactionSchedule: [],
      verificationReport: [],
      aiProvenanceSummary: { totalModelCalls: 2, pseudonymisedCalls: 2 },
      manifestSha256: hash,
      signatureAlgorithm: 'ed25519',
      signatureBase64: 'c2ln',
      keyId: 'ed25519_key1',
    })

    renderWithQuery(
      <MatterExportPackSection matterId="mat_1" matterName="Acme v Beta" />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Export pack' }))

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain(
        'Signed (ed25519_key1)',
      )
    })
    expect(screen.getByRole('status').textContent).toContain('1 document')
  })
})
