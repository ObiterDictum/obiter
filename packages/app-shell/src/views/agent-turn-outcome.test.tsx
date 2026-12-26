import '@obiter/test-dom'
import { afterEach, describe, expect, it } from 'bun:test'
import { cleanup, render, screen } from '@testing-library/react'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { agentSessionRunSchema } from '@obiter/contracts'
import {
  completedRun,
  evidence,
  framingClaim,
  quotedClaim,
  runBase,
  searchRecord,
} from '@obiter/contracts/agent-session-test-fixtures'
import { AgentTurn } from './agent-turn'

const generalExplanationLabel =
  'General explanation, not checked against a source'
const insufficientEvidenceNote =
  'We searched but found nothing that supports an answer.'
const scopeCaveat =
  'The searches served in this run did not support an answer within the stated corpus scope.'

function renderRun(run: Record<string, unknown>) {
  const parsed = agentSessionRunSchema.parse(run)
  const root = createRootRoute()
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: '/',
        component: () => <AgentTurn run={parsed} />,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(<RouterProvider router={router} />)
  return parsed
}

function follows(earlier: Element, later: Element) {
  return Boolean(
    earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING,
  )
}

function insufficientRun({
  searches,
  paragraphs = [],
  caveats = [scopeCaveat],
}: {
  searches: Array<Record<string, unknown>>
  paragraphs?: string[]
  caveats?: string[]
}) {
  return completedRun({
    stopReason: 'insufficient_evidence',
    deliverables: [
      ...(caveats.length > 0 ? [{ kind: 'scope_caveats', caveats }] : []),
      { ...searchRecord, searches },
      ...(paragraphs.length > 0
        ? [
            {
              kind: 'prose',
              claims: [
                framingClaim({
                  claimId: 'general_1',
                  text: paragraphs
                    .map(
                      (paragraph) => `${generalExplanationLabel}: ${paragraph}`,
                    )
                    .join('\n\n'),
                }),
              ],
            },
          ]
        : []),
    ],
    evidence: [],
  })
}

afterEach(cleanup)

describe('text without a source', () => {
  it('marks the label on every labelled paragraph and keeps it in the copied text', async () => {
    const text = `${generalExplanationLabel}: Borrowed things are returned.\n\n${generalExplanationLabel}: Ask first.`
    renderRun(
      completedRun({
        deliverables: [{ kind: 'prose', claims: [framingClaim({ text })] }],
        evidence: [],
      }),
    )
    const labels = await screen.findAllByText(generalExplanationLabel)
    expect(labels).toHaveLength(2)
    expect(labels[0]?.closest('p')?.textContent).toBe(text)
  })

  it('keeps the line breaks of a drafted email', async () => {
    const text = 'Hi Sam,\n\nThank you.\n\nKind regards'
    renderRun(
      completedRun({
        deliverables: [{ kind: 'prose', claims: [framingClaim({ text })] }],
        evidence: [],
      }),
    )
    const email = await screen.findByText(/Hi Sam/u)
    expect(email.textContent).toBe(text)
    expect(email.className).toContain('whitespace-pre-line')
  })

  it('keeps the label on a general passage beside sourced claims', async () => {
    const generalText = `${generalExplanationLabel}: Ask first before relying on an unwritten term.`
    renderRun(
      completedRun({
        deliverables: [
          {
            kind: 'prose',
            claims: [
              quotedClaim({ claimId: 'sourced' }),
              framingClaim({ claimId: 'general', text: generalText }),
            ],
          },
        ],
        evidence: [evidence],
      }),
    )
    expect(await screen.findByText('supported finding')).toBeTruthy()
    const labels = screen.getAllByText(generalExplanationLabel)
    expect(labels).toHaveLength(1)
    expect(labels[0]?.closest('p')?.textContent).toBe(generalText)
    expect(screen.queryByText(insufficientEvidenceNote)).toBeNull()
  })
})

describe('successful outcomes', () => {
  it('shows the general explanation answer first with one label and one note before the searches', async () => {
    const first =
      'A notice period should give the recipient enough time to understand and respond to the notice.'
    const second =
      'What is reasonable depends on the circumstances of the arrangement.'
    const run = renderRun(
      insufficientRun({
        searches: [
          {
            ...searchRecord.searches[0],
            query: 'reasonable notice period',
            hitCount: 2,
            failed: false,
          },
        ],
        paragraphs: [first, second],
      }),
    )
    const answer = await screen.findByText(/A notice period should/u)
    const label = screen.getByText(generalExplanationLabel)
    const note = screen.getByText(insufficientEvidenceNote)
    const searched = screen.getByText('Searched')
    expect(screen.getAllByText(generalExplanationLabel)).toHaveLength(1)
    expect(screen.getAllByText(insufficientEvidenceNote)).toHaveLength(1)
    expect(screen.queryByText(scopeCaveat)).toBeNull()
    expect(screen.queryByText('No sources found')).toBeNull()
    expect(answer.textContent).toBe(`${first}\n\n${second}`)
    expect(follows(answer, label)).toBe(true)
    expect(follows(label, note)).toBe(true)
    expect(follows(note, searched)).toBe(true)
    const prose =
      run.status === 'completed'
        ? run.deliverables.find((block) => block.kind === 'prose')
        : undefined
    expect(prose?.kind === 'prose' ? prose.claims[0]?.text : null).toBe(
      `${generalExplanationLabel}: ${first}\n\n${generalExplanationLabel}: ${second}`,
    )
    const article = document.querySelector('article')
    expect(article?.textContent).toContain(generalExplanationLabel)
    expect(article?.textContent?.split(generalExplanationLabel)).toHaveLength(2)
  })

  it('shows only the note and search record when there is no general explanation', async () => {
    renderRun(
      insufficientRun({
        searches: [
          {
            ...searchRecord.searches[0],
            query: 'reasonable notice period',
            hitCount: 0,
            failed: true,
          },
        ],
      }),
    )
    const note = await screen.findByText(insufficientEvidenceNote)
    expect(screen.getAllByText(insufficientEvidenceNote)).toHaveLength(1)
    expect(screen.queryByText(generalExplanationLabel)).toBeNull()
    expect(screen.queryByText(scopeCaveat)).toBeNull()
    expect(note.previousElementSibling?.textContent).toBe('Heilbron')
    expect(note.nextElementSibling?.tagName).toBe('SECTION')
    expect(follows(note, screen.getByText('Searched'))).toBe(true)
    expect(screen.getByText('0 hits')).toBeTruthy()
    expect(screen.getByText('Search failed')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows zero-result searches below the note', async () => {
    renderRun(
      insufficientRun({
        searches: [
          {
            ...searchRecord.searches[0],
            query: 'written notice terms',
            hitCount: 0,
            failed: false,
          },
        ],
        paragraphs: ['A notice period should be clear in the arrangement.'],
      }),
    )
    const note = await screen.findByText(insufficientEvidenceNote)
    expect(screen.getByText('0 hits')).toBeTruthy()
    expect(follows(note, screen.getByText('Searched'))).toBe(true)
  })

  it('keeps the same note when searches returned results that did not help', async () => {
    renderRun(
      insufficientRun({
        searches: [
          {
            ...searchRecord.searches[0],
            query: 'reasonable notice period',
            hitCount: 4,
            failed: false,
          },
        ],
      }),
    )
    expect(await screen.findByText(insufficientEvidenceNote)).toBeTruthy()
    expect(screen.getByText('4 hits')).toBeTruthy()
    expect(screen.queryByText('No sources found')).toBeNull()
    expect(screen.queryByText(/matching primary legal source/u)).toBeNull()
    expect(screen.queryByText(generalExplanationLabel)).toBeNull()
  })

  it('hides the stock scope caveat sentence when it is the only carried note', async () => {
    renderRun(
      insufficientRun({
        searches: [
          {
            ...searchRecord.searches[0],
            query: 'reasonable notice period',
            hitCount: 0,
            failed: false,
          },
        ],
      }),
    )
    const note = await screen.findByText(insufficientEvidenceNote)
    expect(screen.queryByText(scopeCaveat)).toBeNull()
    expect(note.previousElementSibling?.textContent).toBe('Heilbron')
  })

  it('shows another note when the stock sentence and research-stop note arrive as separate blocks', async () => {
    const stopNote =
      'Research stopped early because it reached its limit, so this answer may be incomplete.'
    renderRun(
      completedRun({
        stopReason: 'insufficient_evidence',
        deliverables: [
          { kind: 'scope_caveats', caveats: [scopeCaveat] },
          { kind: 'scope_caveats', caveats: [stopNote] },
          {
            ...searchRecord,
            searches: [
              {
                ...searchRecord.searches[0],
                query: 'reasonable notice period',
                hitCount: 0,
                failed: false,
              },
            ],
          },
        ],
        evidence: [],
      }),
    )
    expect(await screen.findByText(stopNote)).toBeTruthy()
    expect(screen.getAllByText(stopNote)).toHaveLength(1)
    expect(screen.queryByText(scopeCaveat)).toBeNull()
    expect(screen.getAllByText(insufficientEvidenceNote)).toHaveLength(1)
  })

  it('removes only the exact stock sentence when a longer note carries it too', async () => {
    const stopNote =
      'Research stopped early because it reached its limit, so this answer may be incomplete.'
    renderRun(
      insufficientRun({
        searches: [
          {
            ...searchRecord.searches[0],
            query: 'reasonable notice period',
            hitCount: 0,
            failed: false,
          },
        ],
        caveats: [`${scopeCaveat} ${stopNote}`],
      }),
    )
    expect(await screen.findByText(stopNote)).toBeTruthy()
    expect(screen.queryByText(scopeCaveat)).toBeNull()
  })

  it('shows a research-stop note in the same style as an ordinary answer note', async () => {
    const stopNote =
      'Research stopped early because it reached its limit, so this answer may be incomplete.'
    const answerText =
      'The searches did not settle whether the notice period is reasonable.'
    renderRun(
      insufficientRun({
        searches: [
          {
            ...searchRecord.searches[0],
            query: 'reasonable notice period',
            hitCount: 2,
            failed: false,
          },
        ],
        paragraphs: [answerText],
        caveats: [stopNote],
      }),
    )
    const answer = await screen.findByText(answerText)
    const note = screen.getByText(stopNote)
    expect(note.tagName).toBe('P')
    expect(note.className).toContain('text-meta')
    expect(note.className).toContain('text-muted')
    expect(follows(answer, note)).toBe(true)
    expect(follows(note, screen.getByText(generalExplanationLabel))).toBe(true)
  })

  it('shows no carried note when the response has none', async () => {
    renderRun(
      insufficientRun({
        searches: [
          {
            ...searchRecord.searches[0],
            query: 'reasonable notice period',
            hitCount: 0,
            failed: false,
          },
        ],
        caveats: [],
      }),
    )
    const note = await screen.findByText(insufficientEvidenceNote)
    expect(screen.queryByText(scopeCaveat)).toBeNull()
    expect(screen.queryByText(/Research stopped early/u)).toBeNull()
    expect(note.previousElementSibling?.textContent).toBe('Heilbron')
  })

  it('keeps grounded answers and citations unchanged without the no-source notice', async () => {
    renderRun(completedRun())
    expect(await screen.findByText('supported finding')).toBeTruthy()
    expect(
      screen.getByRole('button', {
        name: 'Show evidence 1: A v B [2024] UKSC 1, para 2',
      }),
    ).toBeTruthy()
    expect(screen.queryByText(generalExplanationLabel)).toBeNull()
    expect(screen.queryByText(insufficientEvidenceNote)).toBeNull()
  })

  it('lists claims removed during checking with a reason in words', async () => {
    renderRun(
      completedRun({
        deliverables: [
          { kind: 'prose', claims: [quotedClaim()] },
          {
            kind: 'removed_claims',
            items: [
              { text: 'An unsupported sentence.', reason: 'unsupported' },
              { text: 'A contradicted sentence.', reason: 'contradicted' },
              {
                text: 'A dependent sentence.',
                reason: 'depends_on_removed',
              },
            ],
          },
        ],
        evidence: [evidence],
      }),
    )
    expect(await screen.findByText('Removed during checking (3)')).toBeTruthy()
    expect(screen.getByText('An unsupported sentence.')).toBeTruthy()
    expect(screen.getByText('No source supported it.')).toBeTruthy()
    expect(screen.getByText('A source contradicted it.')).toBeTruthy()
    expect(
      screen.getByText('It depended on a claim that was removed.'),
    ).toBeTruthy()
  })

  it('gives an actionable message when a turn hits its limit', async () => {
    renderRun({
      ...runBase,
      status: 'failed',
      stopReason: 'limit_exceeded',
      message: 'Token cap reached.',
    })
    expect(
      await screen.findByText(
        'This turn reached its limit before it finished. Ask a narrower question, or start a new turn.',
      ),
    ).toBeTruthy()
  })

  it('gives an actionable message when the provider quota is exhausted', async () => {
    renderRun({
      ...runBase,
      status: 'failed',
      stopReason: 'provider_quota_exhausted',
      message: 'Quota exhausted.',
    })
    expect(
      await screen.findByText(
        "The model provider's quota is exhausted. Check the provider account or key in Settings, then try again.",
      ),
    ).toBeTruthy()
  })
})
