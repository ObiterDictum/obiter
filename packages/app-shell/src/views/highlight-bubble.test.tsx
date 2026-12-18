import '@obiter/test-dom'
import { useRef } from 'react'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, mock } from 'bun:test'
import type { MeResponse } from '@obiter/contracts'
import { AgentPanelContext } from '../agent-panel-toggle'
import {
  HighlightBubble,
  type HighlightBubbleProps,
  type HighlightLogDatePayload,
} from './highlight-bubble'

const SAMPLE_CLAUSE =
  'Either party may terminate this Agreement upon thirty (30) days prior written notice.'

function mockSelection(node: Node, text: string, rect?: Partial<DOMRect>) {
  const fullRect: DOMRect = {
    top: rect?.top ?? 220,
    bottom: rect?.bottom ?? 242,
    left: rect?.left ?? 180,
    right: rect?.right ?? 520,
    width: rect?.width ?? 340,
    height: rect?.height ?? 22,
    x: rect?.left ?? 180,
    y: rect?.top ?? 220,
    toJSON: () => ({}),
  }
  const range = {
    commonAncestorContainer: node,
    getBoundingClientRect: () => fullRect,
    getClientRects: () => [fullRect],
  }
  const removeAllRanges = mock(() => undefined)
  const selection = {
    isCollapsed: text.length === 0,
    rangeCount: text.length === 0 ? 0 : 1,
    anchorNode: node,
    focusNode: node,
    toString: () => text,
    getRangeAt: () => range,
    removeAllRanges,
  }
  Object.defineProperty(window, 'getSelection', {
    configurable: true,
    value: () => selection,
  })
  return { removeAllRanges }
}

function clearMockSelection() {
  Object.defineProperty(window, 'getSelection', {
    configurable: true,
    value: () => ({
      isCollapsed: true,
      rangeCount: 0,
      anchorNode: null,
      focusNode: null,
      toString: () => '',
      getRangeAt: () => {
        throw new Error('No range')
      },
      removeAllRanges: () => undefined,
    }),
  })
}

function Harness({
  bubbleProps,
  openWithPrompt,
  me,
}: {
  bubbleProps?: Partial<Omit<HighlightBubbleProps, 'containerRef'>>
  openWithPrompt?: (prompt: string) => void
  me?: MeResponse
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  if (me) client.setQueryData(['current-user'], me)

  const body = (
    <div>
      <p data-testid="outside-text">
        Outside text that should never trigger the highlight toolbar.
      </p>
      <div ref={containerRef} data-testid="doc-container">
        <p data-testid="clause-text">{SAMPLE_CLAUSE}</p>
      </div>
      <HighlightBubble
        containerRef={containerRef}
        matterId="matter-1"
        documentId="doc-42"
        documentName="Master Services Agreement.docx"
        versionId="ver-7"
        {...bubbleProps}
      />
    </div>
  )

  return (
    <QueryClientProvider client={client}>
      {openWithPrompt ? (
        <AgentPanelContext.Provider
          value={{
            open: false,
            toggle: () => undefined,
            openWithPrompt,
          }}
        >
          {body}
        </AgentPanelContext.Provider>
      ) : (
        body
      )}
    </QueryClientProvider>
  )
}

afterEach(() => {
  cleanup()
  clearMockSelection()
})

describe('HighlightBubble', () => {
  it('appears when text is selected inside the document container and hides when cleared or Escape is pressed', () => {
    render(<Harness />)

    expect(
      screen.queryByRole('toolbar', { name: 'Selection actions' }),
    ).toBeNull()

    const clauseNode = screen.getByTestId('clause-text').firstChild
    expect(clauseNode).not.toBeNull()
    mockSelection(clauseNode as Node, SAMPLE_CLAUSE)
    fireEvent.mouseUp(document)

    expect(
      screen.getByRole('toolbar', { name: 'Selection actions' }),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Ask Agent' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Check Playbook' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Log date' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Copy citation' })).toBeTruthy()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(
      screen.queryByRole('toolbar', { name: 'Selection actions' }),
    ).toBeNull()

    mockSelection(clauseNode as Node, SAMPLE_CLAUSE)
    fireEvent(document, new Event('selectionchange'))
    expect(
      screen.getByRole('toolbar', { name: 'Selection actions' }),
    ).toBeTruthy()

    clearMockSelection()
    fireEvent(document, new Event('selectionchange'))
    expect(
      screen.queryByRole('toolbar', { name: 'Selection actions' }),
    ).toBeNull()
  })

  it('ignores selections shorter than 8 characters or outside the document container', () => {
    render(<Harness />)

    const clauseNode = screen.getByTestId('clause-text').firstChild as Node
    mockSelection(clauseNode, 'short')
    fireEvent.mouseUp(document)
    expect(
      screen.queryByRole('toolbar', { name: 'Selection actions' }),
    ).toBeNull()

    const outsideNode = screen.getByTestId('outside-text').firstChild as Node
    mockSelection(
      outsideNode,
      'Outside text that should never trigger the highlight toolbar.',
    )
    fireEvent.mouseUp(document)
    expect(
      screen.queryByRole('toolbar', { name: 'Selection actions' }),
    ).toBeNull()
  })

  it('invokes Ask Agent and Check Playbook handlers with the quoted excerpt and document name', () => {
    const onAskAgent = mock((_prompt: string, _excerpt: string) => undefined)
    const onCheckPlaybook = mock(
      (_prompt: string, _excerpt: string) => undefined,
    )

    render(<Harness bubbleProps={{ onAskAgent, onCheckPlaybook }} />)

    const clauseNode = screen.getByTestId('clause-text').firstChild as Node
    mockSelection(clauseNode, SAMPLE_CLAUSE)
    fireEvent.mouseUp(document)

    fireEvent.click(screen.getByRole('button', { name: 'Ask Agent' }))
    expect(onAskAgent).toHaveBeenCalledTimes(1)
    expect(onAskAgent).toHaveBeenCalledWith(
      `Regarding "${SAMPLE_CLAUSE}" in Master Services Agreement.docx: `,
      SAMPLE_CLAUSE,
    )

    mockSelection(clauseNode, SAMPLE_CLAUSE)
    fireEvent.mouseUp(document)
    fireEvent.click(screen.getByRole('button', { name: 'Check Playbook' }))
    expect(onCheckPlaybook).toHaveBeenCalledTimes(1)
    expect(onCheckPlaybook).toHaveBeenCalledWith(
      `Check this clause from Master Services Agreement.docx against our firm playbook: "${SAMPLE_CLAUSE}"`,
      SAMPLE_CLAUSE,
    )
  })

  it('seeds AgentPanelContext when Ask Agent is clicked without a custom handler', () => {
    const openWithPrompt = mock((_prompt: string) => undefined)
    render(<Harness openWithPrompt={openWithPrompt} />)

    const clauseNode = screen.getByTestId('clause-text').firstChild as Node
    mockSelection(clauseNode, SAMPLE_CLAUSE)
    fireEvent.mouseUp(document)

    fireEvent.click(screen.getByRole('button', { name: 'Ask Agent' }))
    expect(openWithPrompt).toHaveBeenCalledWith(
      `Regarding "${SAMPLE_CLAUSE}" in Master Services Agreement.docx: `,
    )
  })

  it('hides Check Playbook when playbooks entitlement is disabled', () => {
    const me: MeResponse = {
      user: {
        id: 'u1',
        email: 'lawyer@firm.co.uk',
        name: 'Ada Counsel',
        role: 'member',
      },
      organisation: { id: 'org-1', name: 'Firm LLP', plan: 'modular' },
      entitlements: [
        {
          moduleId: 'playbooks',
          enabled: false,
          reason: 'module_not_enabled',
          capabilities: {},
        },
      ],
    }

    render(<Harness me={me} />)

    const clauseNode = screen.getByTestId('clause-text').firstChild as Node
    mockSelection(clauseNode, SAMPLE_CLAUSE)
    fireEvent.mouseUp(document)

    expect(screen.getByRole('button', { name: 'Ask Agent' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Check Playbook' })).toBeNull()
  })

  it('copies the formatted citation to clipboard and shows Copied', () => {
    const writeText = mock(async (_value: string) => undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    render(<Harness />)

    const clauseNode = screen.getByTestId('clause-text').firstChild as Node
    mockSelection(clauseNode, SAMPLE_CLAUSE)
    fireEvent.mouseUp(document)

    fireEvent.click(screen.getByRole('button', { name: 'Copy citation' }))
    expect(writeText).toHaveBeenCalledWith(
      `"${SAMPLE_CLAUSE}" — Master Services Agreement.docx`,
    )
    expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy()
  })

  it('submits the inline Log date form with sourceExcerpt and sourceDocumentId', async () => {
    const submitted: HighlightLogDatePayload[] = []
    const onLogDate = mock(async (payload: HighlightLogDatePayload) => {
      submitted.push(payload)
    })

    render(<Harness bubbleProps={{ onLogDate }} />)

    const clauseNode = screen.getByTestId('clause-text').firstChild as Node
    mockSelection(clauseNode, SAMPLE_CLAUSE)
    fireEvent.mouseUp(document)

    fireEvent.click(screen.getByRole('button', { name: 'Log date' }))

    const dateInput = screen.getByLabelText('Event date')
    const titleInput = screen.getByLabelText('Event title')
    fireEvent.change(dateInput, { target: { value: '2026-05-15' } })
    fireEvent.change(titleInput, {
      target: { value: '30-day termination notice deadline' },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Save event' }))

    await waitFor(() => {
      expect(onLogDate).toHaveBeenCalledTimes(1)
    })
    expect(submitted[0]).toEqual({
      eventDate: '2026-05-15',
      datePrecision: 'exact',
      category: 'event',
      title: '30-day termination notice deadline',
      summary: null,
      uncertain: false,
      uncertaintyNote: null,
      sourceDocumentId: 'doc-42',
      sourceVersionId: 'ver-7',
      sourceDocumentName: 'Master Services Agreement.docx',
      sourceExcerpt: SAMPLE_CLAUSE,
    })
  })
})
